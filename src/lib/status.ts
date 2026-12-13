import { toAmount, toDateString } from './banksalad'

/**
 * 뱅크샐러드 엑셀의 '뱅샐현황' 시트(보고서 모양)에서 자산 정보를 읽는다.
 *
 * 읽는 것: 3.재무현황(자산·부채), 4.보험현황, 5.투자현황, 6.대출현황, 1.고객정보의 '신용점수' 한 칸.
 * 읽지 않는 것: 1.고객정보의 이름·성별·나이·이메일, 2.현금흐름현황 (앱이 가계부 내역으로 직접 계산).
 *
 * 시트 모양: B열부터 '구역 제목 → 설명 한 줄 → 머리글 → 내용 → 총계' 순서이고 합친 칸이 많다.
 * 합친 칸은 맨 위·왼쪽 칸에만 값이 있으므로, 열 위치는 머리글 글자로 찾고 '항목'은 위 값을 이어 쓴다.
 */
export const STATUS_SHEET = '뱅샐현황'

type Cell = string | number | boolean | Date | null | undefined

export interface AssetItem {
  /** 자유입출금 / 투자성 / 부동산 … ('자산' 글자는 뺌) */
  group: string
  name: string
  amount: number
}

export interface Insurance {
  company: string
  name: string
  status: string
  /** 총납입금 */
  paid: number
  start: string
  end: string
}

export interface Investment {
  kind: string
  company: string
  name: string
  principal: number
  value: number
  /** 수익률(%) — 엑셀 값, 없으면 원금·평가금액으로 계산 */
  rate: number | null
  start: string
  end: string
}

export interface Loan {
  kind: string
  company: string
  name: string
  principal: number
  balance: number
  /** 금리(%) */
  rate: number | null
  start: string
  end: string
}

export interface StatusData {
  /** 신용점수(KCB). 없으면 null */
  creditScore: number | null
  assets: AssetItem[]
  debts: AssetItem[]
  totalAssets: number
  totalDebts: number
  netWorth: number
  insurance: Insurance[]
  investments: Investment[]
  loans: Loan[]
}

export interface StatusResult {
  /** 읽은 내용. 시트 모양을 전혀 알아보지 못하면 null */
  data: StatusData | null
  /** 미리보기에 보여줄 주의 사항 */
  warnings: string[]
}

const text = (v: Cell) => (v == null ? '' : v instanceof Date ? toDateString(v) ?? '' : String(v).trim())
const key = (v: Cell) => text(v).replace(/\s+/g, '')

/** 금액. 빈 칸·'-' 등은 0 */
function money(v: Cell): number {
  const n = toAmount(v)
  return Number.isFinite(n) ? n : 0
}

/** '4.13' / 4.13 / '-0.07 %' → 숫자(%). 못 읽으면 null */
function percent(v: Cell): number | null {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[%\s,]/g, ''))
  return Number.isFinite(n) ? n : null
}

const date = (v: Cell) => toDateString(v) ?? ''

/** '자유입출금 자산' → '자유입출금' */
const groupLabel = (s: string) => s.replace(/\s*자산$/, '').trim() || s

/** '테스트페이 머니 - test****' → '테스트페이 머니' (가려진 아이디·전화번호는 빼고 저장) */
const itemName = (s: string) => s.replace(/\s+-\s+\S*\*\S*$/, '').trim()

const SECTION_NAMES: Record<number, string> = {
  1: '고객정보', 2: '현금흐름현황', 3: '재무현황', 4: '보험현황', 5: '투자현황', 6: '대출현황',
}

/** 구역 제목('3.재무현황' 등)으로 시트를 나눈다. 줄의 첫 글자 칸만 본다. */
function splitSections(rows: Cell[][]): Map<number, Cell[][]> {
  const starts: { n: number; i: number }[] = []
  rows.forEach((r, i) => {
    const first = (r ?? []).map(text).find(s => s !== '')
    const m = first?.replace(/\s+/g, '').match(/^([1-6])\.(.+)$/)
    if (m && m[2].startsWith(SECTION_NAMES[+m[1]].slice(0, 2))) starts.push({ n: +m[1], i })
  })
  const out = new Map<number, Cell[][]>()
  starts.forEach((s, k) => {
    if (!out.has(s.n)) out.set(s.n, rows.slice(s.i + 1, k + 1 < starts.length ? starts[k + 1].i : rows.length))
  })
  return out
}

/** 머리글 줄에서 이름이 같은 칸의 위치 (from 이후 첫 번째) */
function colOf(header: string[], names: string[], from = 0): number {
  for (let i = from; i < header.length; i++) if (names.some(n => header[i] === n || header[i].startsWith(n))) return i
  return -1
}

const isTotalRow = (r: Cell[]) => (r ?? []).some(c => key(c) === '총계')
const isEmptyRow = (r: Cell[]) => !r || r.every(c => text(c) === '')

/** 보험·투자·대출처럼 '머리글 + 여러 줄 + 총계' 모양의 표 */
function readTable<K extends string>(
  sec: Cell[][] | undefined,
  cols: Record<K, string[]>,
  required: NoInfer<K>[],
): Record<K, Cell>[] | null {
  if (!sec) return null
  const hi = sec.findIndex(r => r && required.every(k => colOf(r.map(key), cols[k]) >= 0))
  if (hi < 0) return null
  const header = sec[hi].map(key)
  const idx = Object.fromEntries(Object.entries(cols).map(([k, names]) => [k, colOf(header, names as string[])])) as Record<K, number>
  const out: Record<K, Cell>[] = []
  for (const r of sec.slice(hi + 1)) {
    if (isTotalRow(r)) break
    if (isEmptyRow(r)) continue
    const row = Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, (i as number) >= 0 ? r[i as number] : null])) as Record<K, Cell>
    if (required.some(k => text(row[k]) === '')) continue
    out.push(row)
  }
  return out
}

/** 줄에서 label 칸 오른쪽의 첫 숫자 */
function numberAfter(r: Cell[], label: string): number | null {
  const i = r.findIndex(c => key(c) === label)
  if (i < 0) return null
  for (const c of r.slice(i + 1)) {
    if (text(c) === '') continue
    const n = toAmount(c)
    if (Number.isFinite(n)) return n
  }
  return null
}

const firstNumber = (r: Cell[] | undefined) => {
  for (const c of r ?? []) {
    if (text(c) === '') continue
    const n = toAmount(c)
    if (Number.isFinite(n)) return n
  }
  return null
}

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0)

interface Finance { assets: AssetItem[]; debts: AssetItem[]; fileAssets: number | null; fileDebts: number | null; fileNet: number | null }

/**
 * 수익률(%). 엑셀 '수익률' 칸도 수식이라 0으로 저장돼 있을 수 있어서, 원금이 있으면 원금·평가금액으로 직접 계산한다.
 */
export function investRate(x: { principal: number; value: number; rate: number | null }): number | null {
  if (x.principal > 0) return Math.round(((x.value - x.principal) / x.principal) * 10000) / 100
  return x.rate
}

/** 화면용 합계: 항목이 있으면 항목을 더한 값 (예전에 0으로 저장된 기록도 바르게 보이게) */
export function totalsOf(d: StatusData): { totalAssets: number; totalDebts: number; netWorth: number } {
  const a = d.assets.length ? sum(d.assets) : d.totalAssets
  const b = d.debts.length ? sum(d.debts) : d.totalDebts
  return { totalAssets: a, totalDebts: b, netWorth: d.assets.length || d.debts.length ? a - b : d.netWorth }
}

/** 3.재무현황: 왼쪽 자산 표, 오른쪽 부채 표. 아래에 총자산·총부채·순자산 */
function readFinance(sec: Cell[][] | undefined): Finance | null {
  if (!sec) return null
  const hi = sec.findIndex(r => {
    const h = (r ?? []).map(key)
    return h.includes('항목') && h.includes('상품명') && h.includes('금액')
  })
  if (hi < 0) return null
  const header = sec[hi].map(key)
  const side = (from: number) => {
    const g = colOf(header, ['항목'], from)
    const n = g < 0 ? -1 : colOf(header, ['상품명'], g + 1)
    const a = n < 0 ? -1 : colOf(header, ['금액'], n + 1)
    return a < 0 ? null : { g, n, a }
  }
  const left = side(0)
  const right = left ? side(left.a + 1) : null
  const res: Finance = { assets: [], debts: [], fileAssets: null, fileDebts: null, fileNet: null }
  const groups = ['', '']

  for (let k = hi + 1; k < sec.length; k++) {
    const r = sec[k] ?? []
    const keys = r.map(key)
    if (keys.some(x => x === '총자산' || x === '총부채' || x === '순자산')) {
      res.fileAssets ??= numberAfter(r, '총자산')
      res.fileDebts ??= numberAfter(r, '총부채')
      if (keys.includes('순자산')) res.fileNet = numberAfter(r, '순자산') ?? firstNumber(sec[k + 1])
      continue
    }
    if (res.fileAssets != null || res.fileNet != null) break // 총계 아래는 읽지 않음
    ;[left, right].forEach((s, j) => {
      if (!s) return
      const g = text(r[s.g])
      if (g) groups[j] = g
      const name = itemName(text(r[s.n]))
      const amountCell = text(r[s.a])
      if (!name && !amountCell) return // 상품이 없는 항목(예: 신탁 자산)
      const item = { group: groupLabel(groups[j] || (j ? '부채' : '기타')), name: name || groupLabel(groups[j]), amount: money(r[s.a]) }
      ;(j ? res.debts : res.assets).push(item)
    })
  }
  return res
}

/** 1.고객정보에서 신용점수 한 칸만 읽는다 */
function readCreditScore(sec: Cell[][] | undefined): number | null {
  if (!sec) return null
  for (let k = 0; k < sec.length - 1; k++) {
    const c = colOf((sec[k] ?? []).map(key), ['신용점수'])
    if (c < 0) continue
    const n = toAmount(sec[k + 1]?.[c])
    return Number.isFinite(n) && n > 0 && n <= 1000 ? Math.round(n) : null
  }
  return null
}

const won = (n: number) => new Intl.NumberFormat('ko-KR').format(Math.round(n))

export function parseStatus(rows: Cell[][]): StatusResult {
  const warnings: string[] = []
  const secs = splitSections(rows)
  const finance = readFinance(secs.get(3))

  const insRows = readTable(secs.get(4), {
    company: ['금융사'], name: ['보험명'], status: ['계약상태'], paid: ['총납입금'], start: ['계약일자'], end: ['만기일자'],
  }, ['name'])
  const invRows = readTable(secs.get(5), {
    kind: ['투자상품종류'], company: ['금융사'], name: ['상품명'], principal: ['투자원금'], value: ['평가금액'], rate: ['수익률'], start: ['가입일자'], end: ['만기일자'],
  }, ['name'])
  const loanRows = readTable(secs.get(6), {
    kind: ['대출종류'], company: ['금융사'], name: ['상품명'], principal: ['대출원금'], balance: ['대출잔액'], rate: ['대출금리', '금리'], start: ['대출신규일'], end: ['대출만기일'],
  }, ['name'])

  if (!finance && !insRows && !invRows && !loanRows) {
    return { data: null, warnings: [`'${STATUS_SHEET}' 시트의 모양을 알아보지 못했어요. 자산 정보는 저장하지 않아요.`] }
  }
  if (!finance) warnings.push("'3.재무현황'을 찾지 못했어요.")
  if (!insRows) warnings.push("'4.보험현황'을 찾지 못했어요.")
  if (!invRows) warnings.push("'5.투자현황'을 찾지 못했어요.")
  if (!loanRows) warnings.push("'6.대출현황'을 찾지 못했어요.")

  const assets = finance?.assets ?? []
  const debts = finance?.debts ?? []
  // 엑셀의 총자산·총부채·순자산 칸은 '수식'이라, 파일에 저장된 값이 0인 경우가 있다
  // (엑셀은 열 때 다시 계산해서 제대로 보여줌). 그래서 합계는 항목을 직접 더한다.
  // 엑셀 값은 0이 아닌데 합과 다를 때만 알려준다.
  const totalAssets = sum(assets)
  const totalDebts = sum(debts)
  if (finance?.fileAssets && Math.abs(finance.fileAssets - totalAssets) >= 1) {
    warnings.push(`엑셀의 총자산(${won(finance.fileAssets)})과 읽은 항목의 합(${won(totalAssets)})이 달라요.`)
  }
  if (finance?.fileDebts && Math.abs(finance.fileDebts - totalDebts) >= 1) {
    warnings.push(`엑셀의 총부채(${won(finance.fileDebts)})와 읽은 항목의 합(${won(totalDebts)})이 달라요.`)
  }

  return {
    warnings,
    data: {
      creditScore: readCreditScore(secs.get(1)),
      assets,
      debts,
      totalAssets,
      totalDebts,
      netWorth: totalAssets - totalDebts,
      insurance: (insRows ?? []).map(r => ({
        company: text(r.company), name: text(r.name), status: text(r.status), paid: money(r.paid), start: date(r.start), end: date(r.end),
      })),
      investments: (invRows ?? []).map(r => {
        const principal = money(r.principal)
        const value = money(r.value)
        const rate = investRate({ principal, value, rate: percent(r.rate) })
        return { kind: text(r.kind), company: text(r.company), name: text(r.name), principal, value, rate, start: date(r.start), end: date(r.end) }
      }),
      loans: (loanRows ?? []).map(r => ({
        kind: text(r.kind), company: text(r.company), name: text(r.name), principal: money(r.principal), balance: money(r.balance),
        rate: percent(r.rate), start: date(r.start), end: date(r.end),
      })),
    },
  }
}

/**
 * 공동명의 표시: 두 사람 뱅샐에 똑같이 잡힌 자산·부채(예: 공동명의 집)를 한쪽 항목에 표시해 두면
 * '우리집' 합계에서는 그 항목을 빼서 한 번만 센다. 각자 보기에서는 그대로 보인다.
 * 사람·종류·분류·이름이 같으면 다음 업로드의 같은 항목에도 계속 적용된다.
 */
export interface JointRule {
  owner: string
  kind: 'asset' | 'debt'
  group: string
  name: string
}

export const jointKey = (r: JointRule) => `${r.owner}|${r.kind}|${r.group}|${r.name}`

/** 우리집 합계용: 공동명의로 표시된 항목을 뺀 자산·부채 */
export function householdItems(d: StatusData, owner: string, joint: Set<string>) {
  const keep = (kind: JointRule['kind']) => (a: AssetItem) => !joint.has(jointKey({ owner, kind, group: a.group, name: a.name }))
  const assets = d.assets.filter(keep('asset'))
  const debts = d.debts.filter(keep('debt'))
  const t = totalsOf(d)
  // 항목이 없는 아주 예전 기록은 저장된 합계를 그대로 쓴다
  const totalAssets = d.assets.length ? sum(assets) : t.totalAssets
  const totalDebts = d.debts.length ? sum(debts) : t.totalDebts
  return { assets, debts, totalAssets, totalDebts, netWorth: totalAssets - totalDebts }
}
