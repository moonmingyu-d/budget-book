import { readFileSync } from 'node:fs'
import { readSheet } from 'read-excel-file/node'
import { describe, expect, it } from 'vitest'
import { investRate, parseStatus, totalsOf } from './status'
import { readWorkbook } from './xlsxFile'

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../test/fixtures/${name}`, import.meta.url)))
const read = (b: Uint8Array, sheet: string) => readSheet(Buffer.from(b), sheet) as Promise<unknown[][]>

describe("'뱅샐현황' 시트 읽기 (가짜 샘플 파일)", () => {
  it('재무현황: 합친 칸의 항목 이름을 이어 쓰고, 빈 항목은 건너뛴다', async () => {
    const { status } = await readWorkbook(fixture('sample-banksalad.xlsx'), '', read)
    expect(status.warnings).toEqual([])
    const d = status.data!
    expect(d.assets).toHaveLength(12)
    expect(d.assets.filter(a => a.group === '자유입출금').map(a => a.name)).toEqual(['테스트은행 입출금통장', '테스트페이 머니', 'e-테스트예금'])
    expect(d.assets.filter(a => a.group === '투자성')).toHaveLength(3)
    expect(d.assets.find(a => a.group === '부동산')).toEqual({ group: '부동산', name: '테스트 아파트', amount: 520000000 })
    expect(d.assets.some(a => a.group === '신탁' || a.group === '기타 실물')).toBe(false)
    expect(d.debts).toEqual([{ group: '장기대출', name: '테스트은행 주택담보대출', amount: 336500000 }])
    expect(d.totalAssets).toBe(583235394)
    expect(d.totalDebts).toBe(336500000)
    expect(d.netWorth).toBe(246735394)
  })

  it('보험·투자·대출: 총계 줄 앞까지만 읽는다', async () => {
    const { status } = await readWorkbook(fixture('sample-banksalad.xlsx'), '', read)
    const d = status.data!
    expect(d.insurance).toEqual([
      { company: '테스트손해보험', name: '테스트 건강보험', status: '정상', paid: 0, start: '2024-11-22', end: '2098-11-22' },
      { company: '테스트화재', name: '테스트 자동차보험', status: '정상', paid: 1000000, start: '2026-04-07', end: '2027-04-07' },
    ])
    expect(d.investments).toEqual([
      { kind: '주식', company: '테스트증권', name: '미국 ETF B', principal: 11540000, value: 11300000, rate: -2.08, start: '', end: '' },
      { kind: '주식', company: '다른증권', name: '국내주식 A', principal: 4810000, value: 5200000, rate: 8.11, start: '', end: '' },
    ])
    expect(d.loans).toEqual([
      { kind: '은행 대출', company: '테스트은행', name: '테스트은행 주택담보대출', principal: 340000000, balance: 336500000, rate: 4.1, start: '2026-08-28', end: '2056-08-28' },
    ])
  })

  it('고객정보는 신용점수만, 현금흐름현황은 읽지 않는다', async () => {
    const { status } = await readWorkbook(fixture('sample-banksalad.xlsx'), '', read)
    expect(status.data!.creditScore).toBe(850)
    const json = JSON.stringify(status)
    for (const secret of ['홍길동', 'sample@example.com', '777777777', 'test****', '연령']) expect(json).not.toContain(secret)
  })

  it('비밀번호 걸린 파일도 같은 결과', async () => {
    const a = await readWorkbook(fixture('sample-banksalad-locked.xlsx'), '1234', read)
    const b = await readWorkbook(fixture('sample-banksalad.xlsx'), '', read)
    expect(a.status).toEqual(b.status)
    expect(a.ledger.txs).toEqual(b.ledger.txs)
  })

  it('시트 모양을 못 알아보면 data 는 null, 일부 구역이 없으면 경고', () => {
    expect(parseStatus([[null, '아무 내용']]).data).toBeNull()
    const partial = parseStatus([
      [null, '6.대출현황'],
      [null, '설명'],
      [null, '대출종류', '금융사', '상품명', '대출원금', '대출잔액', '대출금리'],
      [null, '신용 대출', '테스트은행', '마이너스통장', '10,000,000', '2,500,000원', '5.2%'],
      [null, '총계'],
    ])
    expect(partial.data!.loans).toEqual([
      { kind: '신용 대출', company: '테스트은행', name: '마이너스통장', principal: 10000000, balance: 2500000, rate: 5.2, start: '', end: '' },
    ])
    expect(partial.data!.assets).toEqual([])
    expect(partial.warnings).toContain("'3.재무현황'을 찾지 못했어요.")
  })

  it('총자산·순자산·수익률 칸이 수식이라 0으로 저장돼 있어도 항목으로 계산한다', () => {
    const r = parseStatus([
      [null, '3.재무현황'],
      [null, '자산', null, null, '부채'],
      [null, '항목', '상품명', '금액', '항목', '상품명', '금액'],
      [null, '현금 자산', '현금', 1000, '장기대출', '대출', 300],
      [null, '부동산', '집', 9000, null, null, null],
      [null, '총자산', null, 0, '총부채', null, 0],
      [null, '순자산'],
      [null, 0],
      [null, '5.투자현황'],
      [null, '투자상품종류', '금융사', '상품명', '투자원금', '평가금액', '수익률'],
      [null, '주식', '테스트증권', 'A', 1000, 1100, 0],
      [null, '총계'],
    ])
    expect(r.data).toMatchObject({ totalAssets: 10000, totalDebts: 300, netWorth: 9700 })
    expect(r.data!.investments[0].rate).toBe(10)
    expect(r.warnings.filter(w => w.includes('달라요'))).toEqual([])
  })

  it('예전에 합계 0으로 저장된 기록도 화면에서는 항목으로 계산', () => {
    const old = { creditScore: null, assets: [{ group: '부동산', name: '집', amount: 9000 }], debts: [{ group: '대출', name: '대출', amount: 300 }], totalAssets: 0, totalDebts: 0, netWorth: 0, insurance: [], investments: [], loans: [] }
    expect(totalsOf(old)).toEqual({ totalAssets: 9000, totalDebts: 300, netWorth: 8700 })
    expect(investRate({ principal: 2000000, value: 1899000, rate: 0 })).toBe(-5.05)
  })

  it('항목 합계가 엑셀의 총자산과 다르면 알려준다', () => {
    const r = parseStatus([
      [null, '3.재무현황'],
      [null, '자산', null, null, '부채'],
      [null, '항목', '상품명', '금액', '항목', '상품명', '금액'],
      [null, '현금 자산', '현금', 1000, null, null, null],
      [null, '총자산', null, 5000, '총부채', null, 0],
      [null, '순자산'],
      [null, 5000],
    ])
    expect(r.data!.totalAssets).toBe(1000)
    expect(r.data!.netWorth).toBe(1000)
    expect(r.warnings.some(w => w.includes('총자산'))).toBe(true)
  })
})

describe('공동명의 표시', async () => {
  const { householdItems, jointKey } = await import('./status')
  const d = {
    creditScore: null, insurance: [], investments: [], loans: [], totalAssets: 0, totalDebts: 0, netWorth: 0,
    assets: [{ group: '부동산', name: '테스트 아파트', amount: 500 }, { group: '현금', name: '통장', amount: 10 }],
    debts: [{ group: '장기대출', name: '테스트 담보대출', amount: 300 }],
  }
  it('표시한 항목만 우리집 합계에서 빠진다', () => {
    const joint = new Set([jointKey({ owner: 'b@example.com', kind: 'asset', group: '부동산', name: '테스트 아파트' })])
    expect(householdItems(d, 'b@example.com', joint)).toMatchObject({ totalAssets: 10, totalDebts: 300, netWorth: -290 })
    // 다른 사람 것으로 표시된 규칙은 영향 없음
    expect(householdItems(d, 'a@example.com', joint)).toMatchObject({ totalAssets: 510, netWorth: 210 })
  })
  it('부채도 표시할 수 있다', () => {
    const joint = new Set([jointKey({ owner: 'b@example.com', kind: 'debt', group: '장기대출', name: '테스트 담보대출' })])
    expect(householdItems(d, 'b@example.com', joint)).toMatchObject({ totalAssets: 510, totalDebts: 0, netWorth: 510 })
  })
})
