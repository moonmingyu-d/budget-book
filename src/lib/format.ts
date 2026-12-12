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
