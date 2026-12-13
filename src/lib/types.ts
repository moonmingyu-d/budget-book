/** 뱅크샐러드 '가계부 내역' 한 줄을 앱에서 쓰는 형태로 바꾼 것 */
export interface Tx {
  /** 같은 내역이면 매번 같은 값이 나오는 고유 번호 (중복 판별용) */
  id: string
  /** 2026-12-12 */
  date: string
  /** 17:43 */
  time: string
  /** 2026-12 */
  month: string
  /** 수입 / 지출 / 이체 */
  type: string
  category: string
  subcategory: string
  /** 가맹점 등 */
  content: string
  /** 지출은 음수, 수입은 양수 (뱅크샐러드 그대로) */
  amount: number
  currency: string
  payment: string
  /** 뱅크샐러드에서 적은 메모 */
  bsMemo: string
  /** 앱에서 바꾼 대분류. 있으면 뱅크샐러드 분류(category)보다 우선하고, 다시 올려도 유지된다. */
  categoryOverride?: string
  /** 누구의 뱅크샐러드 파일에서 온 내역인지 (올린 사람 이메일). 두 사람 기능 전에 올린 내역은 없을 수 있음 */
  owner?: string
  /**
   * (저장하지 않음) 두 사람 기능 전의 고유 번호. 예전에 저장된 내역과 같은 내역인지 찾을 때만 쓴다.
   */
  legacyId?: string
}

/** 화면·합계에 쓰는 대분류 (앱에서 바꾼 게 있으면 그것) */
export const categoryOf = (t: Tx) => t.categoryOverride || t.category

/** 앱에서 대분류를 바꿨으면 뱅크샐러드 소분류는 맞지 않으므로 '미분류'로 본다 */
export const subcategoryOf = (t: Tx) => (t.categoryOverride ? '미분류' : t.subcategory || '미분류')

/** '식사 › 외식' 처럼 표시용 */
export function categoryLabel(t: Tx): string {
  if (t.type === '이체') return '이체'
  const sub = subcategoryOf(t)
  return `${categoryOf(t)}${sub !== '미분류' ? ` › ${sub}` : ''}`
}

/** 앱에서 두 사람이 남기는 메모 */
export interface Memo {
  id: string
  txId: string
  month: string
  text: string
  authorEmail: string
  authorName: string
  createdAt: number
  /** 고친 적이 있으면 그 시각 */
  editedAt?: number
}

export interface Member {
  email: string
  name: string
}
