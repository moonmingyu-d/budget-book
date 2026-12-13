import {
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut as fbSignOut, type User,
} from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, deleteField, doc, getDoc, updateDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, where, writeBatch,
  type DocumentReference,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { todayString } from './lib/dates'
import type { ImportPlan } from './lib/diff'
import type { StatusData } from './lib/status'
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

/**
 * 한 달치 내역을 실시간으로 받는다.
 * 상대방이 카테고리를 바꾸거나 지우거나 엑셀을 올리면 내 화면에도 바로 반영된다.
 */
export function watchMonth(month: string, cb: (txs: Tx[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(txCol, where('month', '==', month)),
    snap => cb(snap.docs.map(d => ({ ...(d.data() as Omit<Tx, 'id'>), id: d.id }))),
    onError,
  )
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
  type Op = { kind: 'set'; ref: DocumentReference; data: object; merge?: boolean } | { kind: 'delete'; ref: DocumentReference }
  const ops: Op[] = []
  for (const t of plan.added) {
    const { id, categoryOverride: _ignored, ...data } = t
    ops.push({ kind: 'set', ref: doc(txCol, id), data })
  }
  for (const t of plan.updated) {
    // 뱅크샐러드 항목만 덮어쓰고, 앱에서 바꾼 카테고리(categoryOverride)는 그대로 둔다
    const { id, categoryOverride: _ignored, ...data } = t
    ops.push({ kind: 'set', ref: doc(txCol, id), data, merge: true })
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
      if (op.kind === 'set') batch.set(op.ref, op.data, { merge: op.merge ?? false })
      else batch.delete(op.ref)
    }
    await batch.commit()
    onProgress?.(Math.min(i + 450, ops.length), ops.length)
  }
}

/** 앱에서 카테고리 바꾸기. null 이면 뱅크샐러드 분류로 되돌린다. */
export async function setCategoryOverride(tx: Tx, category: string | null) {
  await updateDoc(doc(txCol, tx.id), { categoryOverride: category ? category.trim() : deleteField() })
}

/** 내역 완전 삭제 (달린 앱 메모도 함께). 같은 기간 엑셀을 다시 올리면 다시 생긴다. */
export async function deleteTx(tx: Tx) {
  const batch = writeBatch(db)
  batch.delete(doc(txCol, tx.id))
  for (const m of await memosOf([tx.id])) batch.delete(doc(db, 'memos', m.id))
  await batch.commit()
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

/** 내 메모 고치기 (보안 규칙상 본인 메모의 글자만 바꿀 수 있음) */
export const updateMemo = (id: string, text: string) =>
  updateDoc(doc(db, 'memos', id), { text: text.trim(), editedAt: Date.now() })


// ── 자산 ('뱅샐현황' 시트) ───────────────────────────────
/** 업로드한 날 하루에 하나. 같은 날 다시 올리면 덮어쓴다. 쌓인 기록으로 순자산 추이를 그린다. */
export interface Snapshot extends StatusData {
  /** 업로드한 날 (기준일) 2026-12-13 */
  date: string
  at: number
  byName: string
}

export async function saveSnapshot(data: StatusData, member: Member): Promise<string> {
  const date = todayString()
  const snap: Snapshot = { ...data, date, at: Date.now(), byName: member.name }
  await setDoc(doc(db, 'snapshots', date), snap)
  return date
}

/** 최근 기록(최신순)을 실시간으로 받는다 */
export function watchSnapshots(cb: (list: Snapshot[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'snapshots'), orderBy('date', 'desc'), limit(40)),
    snap => cb(snap.docs.map(d => d.data() as Snapshot)),
    onError,
  )
}
