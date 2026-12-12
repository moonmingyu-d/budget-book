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
}

export interface Member {
  email: string
  name: string
}
