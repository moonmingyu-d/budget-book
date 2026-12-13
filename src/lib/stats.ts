import { categoryOf, subcategoryOf, type Tx } from './types'

/** 이체(카드대금 납부, 내 계좌끼리 이동)는 수입·지출 합계에서 뺀다. */
export const isExpense = (t: Tx) => t.type === '지출'
export const isIncome = (t: Tx) => t.type === '수입'

/** 지출 금액(양수). 취소·환불로 +금액이 들어간 지출은 음수가 되어 합계에서 빠진다. */
export const spent = (t: Tx) => -t.amount

export interface Totals {
  income: number
  expense: number
  net: number
}

export function totals(txs: Tx[]): Totals {
  let income = 0
  let expense = 0
  for (const t of txs) {
    if (isIncome(t)) income += t.amount
    else if (isExpense(t)) expense += spent(t)
  }
  return { income, expense, net: income - expense }
}

export interface DaySum {
  income: number
  expense: number
  count: number
}

export function byDay(txs: Tx[]): Map<string, DaySum> {
  const map = new Map<string, DaySum>()
  for (const t of txs) {
    const d = map.get(t.date) ?? { income: 0, expense: 0, count: 0 }
    if (isIncome(t)) d.income += t.amount
    else if (isExpense(t)) d.expense += spent(t)
    d.count++
    map.set(t.date, d)
  }
  return map
}

export interface Group {
  name: string
  amount: number
  count: number
}

function groupBy(txs: Tx[], key: (t: Tx) => string): Group[] {
  const map = new Map<string, Group>()
  for (const t of txs) {
    const k = key(t)
    const g = map.get(k) ?? { name: k, amount: 0, count: 0 }
    g.amount += spent(t)
    g.count++
    map.set(k, g)
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount)
}

export const expenseByCategory = (txs: Tx[]) => groupBy(txs.filter(isExpense), categoryOf)

/**
 * 카테고리를 펼쳤을 때 보여줄 목록.
 * 소분류가 하나라도 채워져 있으면 소분류별, 전부 '미분류'면 많이 쓴 곳(내용)별.
 */
export function breakdown(txs: Tx[], category: string): { by: 'subcategory' | 'content'; groups: Group[] } {
  const list = txs.filter(t => isExpense(t) && categoryOf(t) === category)
  const hasSub = list.some(t => subcategoryOf(t) !== '미분류')
  return hasSub
    ? { by: 'subcategory', groups: groupBy(list, subcategoryOf) }
    : { by: 'content', groups: groupBy(list, t => t.content || '(내용 없음)') }
}

/**
 * 카테고리를 바꿀 때 고를 수 있는 목록: 같은 타입(지출/수입) 내역에서 쓰인 대분류, 많이 쓴 순.
 */
export function categoryChoices(txs: Tx[], type: string): string[] {
  const count = new Map<string, number>()
  for (const t of txs) if (t.type === type) count.set(categoryOf(t), (count.get(categoryOf(t)) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)
}
