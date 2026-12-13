import type { Tx } from './types'

/** 뱅크샐러드 엑셀의 거래 내역 시트. ('뱅샐현황' 시트는 status.ts 에서 따로 읽는다) */
export const LEDGER_SHEET = '가계부 내역'

export const COLUMNS = ['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'] as const

type Cell = string | number | boolean | Date | null | undefined

export class LedgerFormatError extends Error {}

const pad = (n: number) => String(n).padStart(2, '0')

/** 엑셀 날짜 일련번호(1900 기준) → Date(UTC) */
function serialToDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400 * 1000))
}

export function toDateString(v: Cell): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === 'number') return v > 59 ? toDateString(serialToDate(v)) : null
  const m = String(v).trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  return m ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null
}

export function toTimeString(v: Cell): string {
  if (v == null || v === '') return '00:00'
  if (v instanceof Date) return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`
  if (typeof v === 'number') {
    // 0.5 = 12:00 (하루 중 비율). 날짜가 붙은 값이면 소수 부분만 쓴다.
    const totalMinutes = Math.round((v % 1) * 24 * 60) % (24 * 60)
    return `${pad(Math.floor(totalMinutes / 60))}:${pad(totalMinutes % 60)}`
  }
  const m = String(v).trim().match(/^(\d{1,2}):(\d{2})/)
  return m ? `${pad(+m[1])}:${m[2]}` : '00:00'
}

export function toAmount(v: Cell): number {
  if (typeof v === 'number') return v
  if (v == null) return NaN
  const s = String(v).replace(/[,\s원₩]/g, '')
  return s === '' ? NaN : Number(s)
}

const text = (v: Cell) => (v == null ? '' : v instanceof Date ? toDateString(v) ?? '' : String(v).trim())

/** FNV-1a 32bit. 같은 글자면 항상 같은 값. */
export function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export interface ParseResult {
  txs: Tx[]
  /** 읽지 못하고 건너뛴 줄 (엑셀 행 번호와 이유) */
  skipped: { row: number; reason: string }[]
}

/**
 * '가계부 내역' 시트의 2차원 배열을 Tx 목록으로 바꾼다.
 * 첫 줄(또는 '날짜'·'금액'이 있는 첫 줄)을 머리글로 본다.
 */
export function parseLedger(rows: Cell[][], owner?: string): ParseResult {
  const headerIdx = rows.findIndex(r => r && r.some(c => text(c) === '날짜') && r.some(c => text(c) === '금액'))
  if (headerIdx < 0) throw new LedgerFormatError(`'${LEDGER_SHEET}' 시트에서 '날짜', '금액' 머리글을 찾지 못했어요.`)
  const header = rows[headerIdx].map(text)
  const col = Object.fromEntries(COLUMNS.map(name => [name, header.indexOf(name)])) as Record<(typeof COLUMNS)[number], number>
  const missing = (['날짜', '타입', '대분류', '내용', '금액'] as const).filter(n => col[n] < 0)
  if (missing.length) throw new LedgerFormatError(`엑셀에 ${missing.join(', ')} 열이 없어요. 뱅크샐러드 내보내기 형식이 바뀌었을 수 있어요.`)

  const get = (r: Cell[], name: (typeof COLUMNS)[number]): Cell => (col[name] >= 0 ? r[col[name]] : null)

  const txs: Omit<Tx, 'id'>[] = []
  const skipped: ParseResult['skipped'] = []
  rows.slice(headerIdx + 1).forEach((r, i) => {
    const rowNo = headerIdx + 2 + i
    if (!r || r.every(c => c == null || c === '')) return
    const date = toDateString(get(r, '날짜'))
    const amount = toAmount(get(r, '금액'))
    if (!date) return skipped.push({ row: rowNo, reason: '날짜를 읽을 수 없음' })
    if (!Number.isFinite(amount)) return skipped.push({ row: rowNo, reason: '금액을 읽을 수 없음' })
    txs.push({
      date,
      time: toTimeString(get(r, '시간')),
      month: date.slice(0, 7),
      type: text(get(r, '타입')),
      category: text(get(r, '대분류')) || '미분류',
      subcategory: text(get(r, '소분류')) || '미분류',
      content: text(get(r, '내용')),
      amount,
      currency: text(get(r, '화폐')) || 'KRW',
      payment: text(get(r, '결제수단')),
      bsMemo: text(get(r, '메모')),
    })
  })
  return { txs: assignIds(txs, owner), skipped }
}

/**
 * 날짜·시간·금액·결제수단이 같으면 같은 내역으로 본다.
 * (뱅크샐러드에서 카테고리·내용·메모를 고쳐도 같은 내역으로 인식되게 하려고 이 네 가지만 쓴다)
 * 한 파일 안에 네 가지가 모두 같은 내역이 여러 건이면 순번(#0, #1…)으로 구분한다.
 *
 * owner(올린 사람 이메일)를 주면 고유 번호에 섞어서, 두 사람의 내역이 우연히 같아도 겹치지 않게 한다.
 * 이때 예전 방식 번호도 legacyId 로 같이 붙여 둔다 (두 사람 기능 전에 저장된 내역 찾기용).
 */
export function assignIds(txs: Omit<Tx, 'id'>[], owner?: string): Tx[] {
  const groups = new Map<string, Omit<Tx, 'id'>[]>()
  for (const t of txs) {
    const base = `${t.date}|${t.time}|${t.amount}|${t.payment}`
    const g = groups.get(base)
    if (g) g.push(t)
    else groups.set(base, [t])
  }
  const out: Tx[] = []
  for (const [base, g] of groups) {
    // 파일마다 순서가 달라도 같은 번호가 붙도록 정렬
    g.sort((a, b) => (a.content + a.type).localeCompare(b.content + b.type))
    g.forEach((t, n) => {
      const prefix = `${t.date.replace(/-/g, '')}-${t.time.replace(':', '')}-`
      const legacy = prefix + hash(`${base}#${n}`)
      out.push(owner
        ? { ...t, owner, id: prefix + hash(`${base}#${n}|${owner}`), legacyId: legacy }
        : { ...t, id: legacy })
    })
  }
  return out.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
}
