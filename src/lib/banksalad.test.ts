import { readFileSync } from 'node:fs'
import { readSheet } from 'read-excel-file/node'
import { describe, expect, it } from 'vitest'
import { parseLedger, toDateString, toTimeString } from './banksalad'
import { planImport } from './diff'
import { breakdown, byDay, categoryChoices, expenseByCategory, totals } from './stats'
import { PasswordRequiredError, WrongPasswordError, readLedger } from './xlsxFile'
import { categoryLabel, type Tx } from './types'

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../test/fixtures/${name}`, import.meta.url)))
const read = (b: Uint8Array, sheet: string) => readSheet(Buffer.from(b), sheet) as Promise<unknown[][]>

describe('엑셀 읽기 (가짜 샘플 파일)', () => {
  it('비밀번호 없는 파일에서 가계부 내역만 읽는다', async () => {
    const { txs, skipped } = await readLedger(fixture('sample-banksalad.xlsx'), '', read)
    expect(skipped).toEqual([])
    expect(txs).toHaveLength(11)
    const first = txs[0]
    expect(first).toMatchObject({ date: '2026-12-12', time: '17:43', month: '2026-12', type: '지출', category: '생활', content: '온라인쇼핑몰', amount: -8200, payment: '테스트페이 간편결제' })
    expect(txs.find(t => t.content === '송금')?.bsMemo).toBe('부조금')
    // 뱅샐현황 시트 값은 들어오지 않는다
    expect(JSON.stringify(txs)).not.toContain('읽으면 안 되는 값')
    expect(JSON.stringify(txs)).not.toContain('홍길동')
  })

  it('비밀번호 걸린 파일: 비밀번호 없으면 요청, 틀리면 오류, 맞으면 같은 결과', async () => {
    const locked = fixture('sample-banksalad-locked.xlsx')
    await expect(readLedger(locked, '', read)).rejects.toBeInstanceOf(PasswordRequiredError)
    await expect(readLedger(locked, 'wrong', read)).rejects.toBeInstanceOf(WrongPasswordError)
    const a = await readLedger(locked, '1234', read)
    const b = await readLedger(fixture('sample-banksalad.xlsx'), '', read)
    expect(a.txs).toEqual(b.txs)
  })
})

describe('형식 변환', () => {
  it('날짜: 문자열·Date·일련번호', () => {
    expect(toDateString('2026-12-08')).toBe('2026-12-08')
    expect(toDateString('2026.1.5')).toBe('2026-01-05')
    expect(toDateString(new Date(Date.UTC(2026, 11, 8)))).toBe('2026-12-08')
    expect(toDateString(46364)).toBe('2026-12-08')
  })
  it('시간: 문자열·하루 비율·Date', () => {
    expect(toTimeString('9:46')).toBe('09:46')
    expect(toTimeString('17:43:00')).toBe('17:43')
    expect(toTimeString(0.5)).toBe('12:00')
    expect(toTimeString(new Date(Date.UTC(1899, 11, 30, 6, 2)))).toBe('06:02')
  })
  it('머리글이 없으면 알기 쉬운 오류', () => {
    expect(() => parseLedger([['a', 'b']])).toThrow(/머리글/)
  })
})

const H = ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모']
const row = (d: string, t: string, typ: string, cat: string, content: string, amt: number, pay = '카드A', memo = '', sub = '미분류') => [d, t, typ, cat, sub, content, amt, 'KRW', pay, memo]

describe('같은 내역 판별 (고유 번호)', () => {
  it('같은 시각·금액·결제수단 2건은 서로 다른 번호, 다시 읽어도 같은 번호', () => {
    const rows = [H, row('2026-12-08', '06:02', '지출', '교통', '버스', -1500), row('2026-12-08', '06:02', '지출', '교통', '버스', -1500)]
    const a = parseLedger(rows).txs
    const b = parseLedger([H, ...rows.slice(1).reverse()]).txs
    expect(new Set(a.map(t => t.id)).size).toBe(2)
    expect(a.map(t => t.id).sort()).toEqual(b.map(t => t.id).sort())
  })
  it('카테고리·내용·메모를 고쳐도 같은 번호', () => {
    const a = parseLedger([H, row('2026-12-08', '06:02', '지출', '미분류', '마켓', -1500)]).txs[0]
    const b = parseLedger([H, row('2026-12-08', '06:02', '지출', '생활', '마켓 휴지', -1500, '카드A', '메모')]).txs[0]
    expect(a.id).toBe(b.id)
  })
})

describe('다시 올리기 계획', () => {
  const nov = parseLedger([H,
    row('2026-11-01', '10:00', '지출', '식사', '식당', -10000),
    row('2026-11-02', '10:00', '지출', '미분류', '마켓', -15000),
    row('2026-11-02', '10:00', '지출', '미분류', '마켓', -15000),
    row('2026-11-03', '10:00', '지출', '생활', '마트', -30000),
  ]).txs
  const dec = parseLedger([H,
    row('2026-11-01', '10:00', '지출', '식사', '식당', -10000),
    row('2026-11-02', '10:00', '지출', '생활', '마켓', -15000), // 카테고리 고침 + 중복 1건 지움
    row('2026-11-03', '10:00', '지출', '생활', '마트', -30000),
    row('2026-12-01', '10:00', '지출', '식사', '새 식당', -8000),
  ]).txs

  it('새 내역 / 바뀐 내역 / 지운 내역 / 그대로를 나눈다', () => {
    const plan = planImport(nov, dec)
    expect(plan.range).toEqual({ from: '2026-11-01', to: '2026-12-01' })
    expect(plan.added.map(t => t.content)).toEqual(['새 식당'])
    expect(plan.updated.map(t => t.category)).toEqual(['생활'])
    expect(plan.removed).toHaveLength(1)
    expect(plan.unchanged).toBe(2)
  })

  it('파일 기간 밖의 기존 내역은 지우지 않는다', () => {
    const plan = planImport(nov, dec.filter(t => t.date >= '2026-11-03'))
    expect(plan.removed).toEqual([])
  })

  it('같은 파일을 두 번 올리면 바뀌는 것이 없다', () => {
    const plan = planImport(dec, dec)
    expect([plan.added.length, plan.updated.length, plan.removed.length, plan.unchanged]).toEqual([0, 0, 0, 4])
  })
})

describe('합계', () => {
  const txs: Tx[] = parseLedger([H,
    row('2026-12-05', '09:00', '수입', '급여', '회사', 3000000),
    row('2026-12-05', '10:00', '이체', '이체', '카드대금', -500000),
    row('2026-12-05', '12:00', '지출', '식사', '식당', -9000),
    row('2026-12-06', '12:00', '지출', '식사', '식당', -11000),
    row('2026-12-06', '20:00', '지출', '식사', '환불', 5000),
    row('2026-12-07', '12:00', '지출', '생활', '마트', -20000, '카드A', '', '생필품'),
  ]).txs

  it('이체는 빼고, 환불은 지출에서 차감', () => {
    expect(totals(txs)).toEqual({ income: 3000000, expense: 35000, net: 2965000 })
  })
  it('날짜별', () => {
    const d = byDay(txs)
    expect(d.get('2026-12-05')).toEqual({ income: 3000000, expense: 9000, count: 3 })
    expect(d.get('2026-12-06')?.expense).toBe(6000)
  })
  it('카테고리별, 펼치기: 소분류가 있으면 소분류, 없으면 많이 쓴 곳', () => {
    expect(expenseByCategory(txs).map(g => [g.name, g.amount])).toEqual([['생활', 20000], ['식사', 15000]])
    expect(breakdown(txs, '생활')).toMatchObject({ by: 'subcategory', groups: [{ name: '생필품', amount: 20000 }] })
    expect(breakdown(txs, '식사')).toMatchObject({ by: 'content', groups: [{ name: '식당', amount: 20000, count: 2 }, { name: '환불', amount: -5000 }] })
  })
})

describe('앱에서 바꾼 카테고리', () => {
  const base = parseLedger([H,
    row('2026-12-05', '12:00', '지출', '생활', '마켓', -20000, '카드A', '', '생필품'),
    row('2026-12-06', '12:00', '지출', '식사', '식당', -10000),
    row('2026-12-07', '12:00', '수입', '급여', '회사', 3000000),
  ]).txs
  const edited: Tx[] = base.map(t => (t.content === '마켓' ? { ...t, categoryOverride: '식사' } : t))

  it('합계·카테고리별 집계에 바꾼 카테고리가 쓰인다 (소분류는 미분류로)', () => {
    expect(expenseByCategory(edited).map(g => [g.name, g.amount])).toEqual([['식사', 30000]])
    expect(breakdown(edited, '식사').by).toBe('content')
    expect(categoryLabel(edited.find(t => t.content === '마켓')!)).toBe('식사')
    expect(categoryLabel(base.find(t => t.content === '마켓')!)).toBe('생활 › 생필품')
  })

  it('같은 파일을 다시 올려도 바꾼 카테고리 때문에 "바뀐 내역"으로 잡히지 않는다', () => {
    const plan = planImport(edited, base)
    expect([plan.added.length, plan.updated.length, plan.removed.length, plan.unchanged]).toEqual([0, 0, 0, 3])
  })

  it('뱅크샐러드 쪽 카테고리가 바뀌면 "바뀐 내역"이지만 올라가는 값에는 앱 카테고리가 없다', () => {
    const incoming = parseLedger([H, row('2026-12-05', '12:00', '지출', '쇼핑', '마켓', -20000, '카드A', '', '생필품')]).txs
    const plan = planImport(edited.filter(t => t.content === '마켓'), incoming)
    expect(plan.updated).toHaveLength(1)
    expect(plan.updated[0].categoryOverride).toBeUndefined()
  })

  it('고르기 목록: 같은 타입에서 쓰인 대분류만, 많이 쓴 순', () => {
    expect(categoryChoices(base, '지출')).toEqual(['생활', '식사'])
    expect(categoryChoices(edited, '지출')).toEqual(['식사'])
    expect(categoryChoices(base, '수입')).toEqual(['급여'])
  })
})

describe('달력용 짧은 금액', async () => {
  const { compact } = await import('./format')
  it.each([[9800, '9,800'], [17480, '1.7만'], [53000, '5.3만'], [1496600, '149.7만'], [3000000, '300만'], [123000000, '1.2억'], [-12000, '-1.2만'], [10000, '1만']])('%d → %s', (n, s) => {
    expect(compact(n)).toBe(s)
  })
})

describe('억·만 표기', async () => {
  const { manwon } = await import('./format')
  it('큰 금액을 읽기 쉽게', () => {
    expect(manwon(312400000)).toBe('3억 1,240만')
    expect(manwon(300000000)).toBe('3억')
    expect(manwon(24800000)).toBe('2,480만')
    expect(manwon(9800)).toBe('9,800')
    expect(manwon(-336500000)).toBe('-3억 3,650만')
  })
})

describe('두 사람이 각자 올리기', () => {
  const H = ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모']
  const r = (d: string, t: string, content: string, amount: number, pay: string) => [d, t, '지출', '교통', '미분류', content, amount, 'KRW', pay, '']
  const rows = [H, r('2026-12-08', '08:02', '버스', -1500, '같은카드'), r('2026-12-09', '12:00', '식당', -9000, '카드A')]

  it('올린 사람이 다르면 같은 내역이라도 고유 번호가 다르다', () => {
    const a = parseLedger(rows, 'a@example.com').txs
    const b = parseLedger(rows, 'b@example.com').txs
    expect(a[1].id).not.toBe(b[1].id)
    expect(a[1].legacyId).toBe(b[1].legacyId)
    expect(a[1].legacyId).toBe(parseLedger(rows).txs[1].id) // 예전 방식 번호와 같다
    expect(a.every(t => t.owner === 'a@example.com')).toBe(true)
  })

  it('예전 방식 번호로 저장된 내 내역은 그 번호 그대로 같은 내역으로 본다', () => {
    const legacy = parseLedger(rows).txs // 두 사람 기능 전 저장된 것 (owner 없음)
    const plan = planImport(legacy, parseLedger(rows, 'a@example.com').txs)
    expect(plan.added).toEqual([])
    expect(plan.removed).toEqual([])
    // owner 표시만 새로 붙는다 (메모가 이어지도록 번호는 예전 것 유지)
    expect(plan.updated.map(t => t.id).sort()).toEqual(legacy.map(t => t.id).sort())
    expect(plan.updated.every(t => t.owner === 'a@example.com')).toBe(true)
  })

  it('상대방 내역은 비교 대상이 아니므로 삭제 예정으로 잡히지 않는다', () => {
    const mine = parseLedger(rows, 'a@example.com').txs
    const theirs = parseLedger([H, r('2026-12-08', '09:00', '카페', -4000, '카드B')], 'b@example.com').txs
    const all = [...mine, ...theirs]
    const plan = planImport(all.filter(t => t.owner === 'b@example.com'), theirs)
    expect(plan).toMatchObject({ added: [], updated: [], removed: [], unchanged: 1 })
  })
})
