import {
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut as fbSignOut, type User,
} from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, where, writeBatch,
  type DocumentReference,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import type { ImportPlan } from './lib/diff'
import type { Member, Memo, Tx } from './lib/types'

// ── 로그인 ───────────────────────────────────────────────
const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export async function signIn() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  // 홈 화면에 추가한 앱 모드에서는 팝업이 막히는 경우가 많아 페이지 이동 방식 사용
  if (isStandalone()) return signInWithRedirect(auth, provider)
  try {
    await signInWithPopup(auth, provider)
  } catch (e) {
    const code = (e as { code?: string }).code
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
    } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      throw e
    }
  }
}

export const signOut = () => fbSignOut(auth)

/** members/{이메일} 문서가 있는 사람만 쓸 수 있다 (Firebase 콘솔에서 직접 등록) */
export async function getMember(user: User): Promise<Member | null> {
  if (!user.email) return null
  try {
    const snap = await getDoc(doc(db, 'members', user.email))
    if (!snap.exists()) return null
    return { email: user.email, name: String(snap.data().name || user.displayName || user.email) }
  } catch {
    return null // 보안 규칙에 막히면 등록되지 않은 사람
  }
}

// ── 거래 내역 ────────────────────────────────────────────
const txCol = collection(db, 'transactions')

export async function fetchMonths(from: string, to: string): Promise<Tx[]> {
  const snap = await getDocs(query(txCol, where('month', '>=', from), where('month', '<=', to)))
  return snap.docs.map(d => ({ ...(d.data() as Omit<Tx, 'id'>), id: d.id }))
}

export async function fetchDateRange(from: string, to: string): Promise<Tx[]> {
  const snap = await getDocs(query(txCol, where('date', '>=', from), where('date', '<=', to)))
  return snap.docs.map(d => ({ ...(d.data() as Omit<Tx, 'id'>), id: d.id }))
}

export interface LastImport {
  at: number
  byName: string
  from: string
  to: string
  added: number
  updated: number
  removed: number
}

export async function getLastImport(): Promise<LastImport | null> {
  const snap = await getDoc(doc(db, 'meta', 'lastImport'))
  return snap.exists() ? (snap.data() as LastImport) : null
}

/** 지울 내역에 달린 앱 메모 */
export async function memosOf(txIds: string[]): Promise<Memo[]> {
  const out: Memo[] = []
  for (let i = 0; i < txIds.length; i += 30) {
    const snap = await getDocs(query(collection(db, 'memos'), where('txId', 'in', txIds.slice(i, i + 30))))
    snap.forEach(d => out.push({ ...(d.data() as Omit<Memo, 'id'>), id: d.id }))
  }
  return out
}

/** 업로드 계획을 실제로 저장. Firestore는 한 번에 500건까지라 나눠서 쓴다. */
export async function applyImport(plan: ImportPlan, member: Member, onProgress?: (done: number, total: number) => void) {
  type Op = { kind: 'set'; ref: DocumentReference; data: object } | { kind: 'delete'; ref: DocumentReference }
  const ops: Op[] = []
  for (const t of [...plan.added, ...plan.updated]) {
    const { id, ...data } = t
    ops.push({ kind: 'set', ref: doc(txCol, id), data })
  }
  if (plan.removed.length) {
    for (const t of plan.removed) ops.push({ kind: 'delete', ref: doc(txCol, t.id) })
    for (const m of await memosOf(plan.removed.map(t => t.id))) ops.push({ kind: 'delete', ref: doc(db, 'memos', m.id) })
  }
  const last: LastImport = {
    at: Date.now(), byName: member.name, from: plan.range.from, to: plan.range.to,
    added: plan.added.length, updated: plan.updated.length, removed: plan.removed.length,
  }
  ops.push({ kind: 'set', ref: doc(db, 'meta', 'lastImport'), data: last })

  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db)
    for (const op of ops.slice(i, i + 450)) {
      if (op.kind === 'set') batch.set(op.ref, op.data)
      else batch.delete(op.ref)
    }
    await batch.commit()
    onProgress?.(Math.min(i + 450, ops.length), ops.length)
  }
}

// ── 메모 ────────────────────────────────────────────────
export function watchMemos(month: string, cb: (memos: Memo[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'memos'), where('month', '==', month)),
    snap => cb(snap.docs.map(d => ({ ...(d.data() as Omit<Memo, 'id'>), id: d.id })).sort((a, b) => a.createdAt - b.createdAt)),
    onError,
  )
}

export async function addMemo(tx: Tx, text: string, member: Member) {
  await addDoc(collection(db, 'memos'), {
    txId: tx.id, month: tx.month, text: text.trim(),
    authorEmail: member.email, authorName: member.name, createdAt: Date.now(),
  })
}

export const deleteMemo = (id: string) => deleteDoc(doc(db, 'memos', id))

