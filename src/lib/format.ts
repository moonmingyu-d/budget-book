const nf = new Intl.NumberFormat('ko-KR')

/** 1234567 → '1,234,567' */
export const won = (n: number) => nf.format(Math.round(n))

/** 부호 붙여서: -8,200 / +3,100,000 */
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '') + won(Math.abs(n))

/** 그래프용 짧은 표기: 1234567 → '123만' */
export function short(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e8) return `${(n / 1e8).toFixed(1).replace(/\.0$/, '')}억`
  if (abs >= 1e4) return `${Math.round(n / 1e4)}만`
  return won(n)
}

/** '테스트카드A(긴 이름 (신)테스트 카드)' → '테스트카드A' (괄호 앞까지만) */
export function shortPayment(p: string): string {
  const i = p.indexOf('(')
  return (i > 0 ? p.slice(0, i) : p).trim() || p
}

/**
 * 달력 칸처럼 좁은 곳용: 1만 원 미만은 그대로, 그 이상은 만 원 단위(소수 첫째 자리).
 * 9,800 → '9,800' / 17,480 → '1.7만' / 1,496,600 → '149.7만' / 3,000,000 → '300만' / 123,000,000 → '1.2억'
 */
export function compact(n: number): string {
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs < 1e4) return sign + won(abs)
  if (abs < 1e8) return `${sign}${(Math.round(abs / 1e3) / 10).toString()}만`
  return `${sign}${(Math.round(abs / 1e7) / 10).toString()}억`
}

/**
 * 큰 금액을 억·만 단위로: 312,400,000 → '3억 1,240만' / 24,800,000 → '2,480만' / 9,800 → '9,800'
 * (만 원 아래는 반올림)
 */
export function manwon(n: number): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(n)
  if (abs < 1e4) return sign + won(abs)
  const man = Math.round(abs / 1e4)
  const eok = Math.floor(man / 1e4)
  const rest = man % 1e4
  if (!eok) return `${sign}${won(rest)}만`
  return `${sign}${eok}억${rest ? ` ${won(rest)}만` : ''}`
}
