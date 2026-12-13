import { useState } from 'react'
import { addMemo, deleteMemo, deleteTx, setCategoryOverride, updateMemo } from '../data'
import { dayLabel } from '../lib/dates'
import { signed } from '../lib/format'
import { categoryOf, subcategoryOf, type Member, type Memo, type Tx } from '../lib/types'
import { OwnerTag, useOwners } from './Owners'
import { amountClass } from './TxItem'

interface Props {
  tx: Tx
  memos: Memo[]
  me: Member
  /** 카테고리 고르기 목록 (같은 타입에서 쓰인 대분류) */
  choices: string[]
  onClose: () => void
}

/** 내역을 누르면 아래에서 올라오는 상세 창: 메모 · 카테고리 변경 · 삭제 */
export function TxSheet({ tx, memos, me, choices, onClose }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picking, setPicking] = useState(false)
  const [custom, setCustom] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)

  const current = categoryOf(tx)
  const sub = subcategoryOf(tx)
  const canChangeCategory = tx.type !== '이체'
  const { ownerOf } = useOwners()

  async function run(task: () => Promise<void>, fail: string) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch {
      setError(fail)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const value = text
    if (!value.trim()) return
    setText('')
    await run(async () => {
      try {
        await addMemo(tx, value, me)
      } catch (e) {
        setText(value)
        throw e
      }
    }, '저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
  }

  async function removeMemo(m: Memo) {
    if (!confirm('이 메모를 지울까요?')) return
    await run(() => deleteMemo(m.id), '지우지 못했어요.')
  }

  async function saveEdit() {
    if (!editing || !editing.text.trim()) return
    const { id, text: value } = editing
    await run(async () => {
      await updateMemo(id, value)
      setEditing(null)
    }, '메모를 고치지 못했어요. 인터넷 연결을 확인해 주세요.')
  }

  async function changeCategory(next: string | null) {
    const name = next?.trim() || null
    // 뱅크샐러드 분류와 같은 걸 고르면 '되돌리기'와 같다
    const override = name && name !== tx.category ? name : null
    await run(async () => {
      // 저장하면 실시간 목록이 바뀌면서 이 창의 tx 도 저절로 새 값이 된다
      await setCategoryOverride(tx, override)
      setPicking(false)
      setCustom('')
    }, '카테고리를 바꾸지 못했어요. 인터넷 연결을 확인해 주세요.')
  }

  async function removeTx() {
    const memoNote = memos.length ? `\n이 내역에 달린 메모 ${memos.length}개도 함께 지워져요.` : ''
    if (!confirm(`이 내역을 삭제할까요?${memoNote}\n\n같은 기간의 엑셀을 다시 올리면 다시 생겨요.`)) return
    await run(async () => {
      await deleteTx(tx)
      onClose()
    }, '삭제하지 못했어요. 인터넷 연결을 확인해 주세요.')
  }

  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="내역 상세">
        <div className="grab" />
        <div className="sheet-title">
          <span className="ellipsis">{tx.content || '(내용 없음)'}</span>
          <span className={amountClass(tx)}>{signed(tx.amount)}원</span>
        </div>
        <div className="l2">{dayLabel(tx.date)} {tx.time} · {tx.type}</div>
        <div className="l2"><OwnerTag owner={ownerOf(tx)} />{tx.payment || '결제수단 없음'}</div>

        {canChangeCategory && (
          <div className="cat-box">
            <div className="cat-row">
              <span className="k">카테고리</span>
              <b>{current}{sub !== '미분류' && ` › ${sub}`}</b>
              {!picking && <button className="link" disabled={busy} onClick={() => setPicking(true)}>변경</button>}
            </div>
            {tx.categoryOverride && !picking && (
              <div className="cat-row sub-note">
                <span>뱅크샐러드 분류: {tx.category}</span>
                <button className="link" disabled={busy} onClick={() => changeCategory(null)}>되돌리기</button>
              </div>
            )}
            {picking && (
              <>
                <div className="chips" style={{ marginTop: 8 }}>
                  {choices.map(c => (
                    <button key={c} className={c === current ? 'chip on' : 'chip'} disabled={busy} onClick={() => changeCategory(c)}>{c}</button>
                  ))}
                </div>
                <form className="cat-custom" onSubmit={e => { e.preventDefault(); if (custom.trim()) changeCategory(custom) }}>
                  <input className="input" maxLength={30} placeholder="새 카테고리 직접 입력" value={custom} onChange={e => setCustom(e.target.value)} />
                  <button className="btn small" disabled={busy || !custom.trim()}>적용</button>
                </form>
                <button className="link" onClick={() => { setPicking(false); setCustom('') }}>취소</button>
                <div className="note" style={{ margin: '4px 0 0' }}>앱에서 바꾼 카테고리는 다음 달 엑셀을 올려도 유지돼요.</div>
              </>
            )}
          </div>
        )}

        <div className="memo-list">
          {tx.bsMemo && <div className="memo-row"><b className="who-bs">뱅샐 메모</b><span>{tx.bsMemo}</span></div>}
          {memos.map(m => {
            const mine = m.authorEmail === me.email
            if (editing?.id === m.id) {
              return (
                <div className="memo-edit" key={m.id}>
                  <textarea className="input" rows={2} maxLength={500} autoFocus value={editing.text}
                    onChange={e => setEditing({ id: m.id, text: e.target.value })} />
                  <div className="memo-edit-actions">
                    <button className="link" onClick={() => setEditing(null)}>취소</button>
                    <button className="btn small" disabled={busy || !editing.text.trim() || editing.text.trim() === m.text} onClick={saveEdit}>고치기</button>
                  </div>
                </div>
              )
            }
            return (
              <div className="memo-row" key={m.id}>
                <b className={mine ? 'who-me' : 'who-other'}>{mine ? '나' : m.authorName}</b>
                <span>{m.text}{m.editedAt && <small className="edited"> (수정됨)</small>}</span>
                {mine && (
                  <span className="memo-actions">
                    <button className="link" onClick={() => setEditing({ id: m.id, text: m.text })}>수정</button>
                    <button className="link" onClick={() => removeMemo(m)}>지우기</button>
                  </span>
                )}
              </div>
            )
          })}
          {!tx.bsMemo && memos.length === 0 && <div className="empty-small">아직 메모가 없어요.</div>}
        </div>

        <textarea
          className="input" rows={2} maxLength={500} placeholder="메모 남기기 (예: 회사 동료 축의금)"
          value={text} onChange={e => setText(e.target.value)}
        />
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy || !text.trim()} onClick={save}>{`메모 저장 · '${me.name}'(으)로 표시돼요`}</button>
        <button className="btn ghost" onClick={onClose}>닫기</button>
        <button className="btn danger" disabled={busy} onClick={removeTx}>이 내역 삭제</button>
      </div>
    </div>
  )
}
