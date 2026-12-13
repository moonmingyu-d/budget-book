import type { Tx } from './types'

/** 다시 올렸을 때 바뀌면 덮어쓰는 항목 (앱에서 쓴 메모는 따로 저장되므로 영향 없음) */
const UPDATABLE: (keyof Tx)[] = ['type', 'category', 'subcategory', 'content', 'currency', 'bsMemo', 'owner']

export interface ImportPlan {
  range: { from: string; to: string }
  added: Tx[]
  updated: Tx[]
  unchanged: number
  /** 파일 기간 안인데 파일에 없는 내역 (뱅크샐러드에서 지운 것) */
  removed: Tx[]
}

/**
 * existing: 앱에 저장된 내역 중 파일 기간(from~to)에 해당하는 것 중 '올린 사람 본인' 것만
 *           (상대방 내역은 넘기지 않는다 → 상대방 내역이 '삭제 예정'으로 잡히지 않음)
 * incoming: 이번에 올린 파일의 내역
 *
 * 예전 방식 번호(legacyId)로 저장된 내역은 그 번호 그대로 같은 내역으로 본다 (메모가 이어지도록).
 */
export function planImport(existing: Tx[], incoming: Tx[]): ImportPlan {
  if (incoming.length === 0) return { range: { from: '', to: '' }, added: [], updated: [], unchanged: 0, removed: [] }
  const dates = incoming.map(t => t.date).sort()
  const range = { from: dates[0], to: dates[dates.length - 1] }
  const inRange = existing.filter(t => t.date >= range.from && t.date <= range.to)
  const old = new Map(inRange.map(t => [t.id, t]))
  const seen = new Set<string>()
  const added: Tx[] = []
  const updated: Tx[] = []
  let unchanged = 0
  for (const raw of incoming) {
    const prev = old.get(raw.id) ?? (raw.legacyId ? old.get(raw.legacyId) : undefined)
    const t = prev ? { ...raw, id: prev.id } : raw
    seen.add(t.id)
    if (!prev) added.push(t)
    else if (UPDATABLE.some(k => (prev[k] ?? '') !== (t[k] ?? ''))) updated.push(t)
    else unchanged++
  }
  const removed = inRange.filter(t => !seen.has(t.id))
  return { range, added, updated, unchanged, removed }
}
