import { createContext, useContext } from 'react'
import type { Member } from '../lib/types'

/** 두 사람 정보: 내역·자산이 '누구 것'인지 이름으로 보여줄 때 쓴다 */
export interface Owners {
  members: Member[]
  me: Member
  /** 두 사람 기능 전에 올린 기록(owner 없음)의 주인 = 마지막으로 올린 사람 */
  legacy: string | null
}

export const OwnersContext = createContext<Owners>({ members: [], me: { email: '', name: '' }, legacy: null })

export function useOwners() {
  const o = useContext(OwnersContext)
  const nameOf = (email: string) => o.members.find(m => m.email === email)?.name ?? ''
  /** owner 가 없는 예전 기록은 기록에 남은 이름(byName)이나 마지막으로 올린 사람으로 본다 */
  const ownerOf = (x: { owner?: string; byName?: string }) =>
    x.owner ?? (x.byName && o.members.find(m => m.name === x.byName)?.email) ?? o.legacy ?? ''
  return { ...o, nameOf, ownerOf, multi: o.members.length > 1 }
}

/** 내역 옆에 붙이는 '남편'/'아내' 표시 */
export function OwnerTag({ owner }: { owner: string }) {
  const { me, nameOf, multi } = useOwners()
  if (!multi || !owner) return null
  return <span className={`owner-tag ${owner === me.email ? 'who-me' : 'who-other'}`}>{nameOf(owner)}</span>
}
