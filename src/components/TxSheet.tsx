import { useState } from 'react'
import { addMemo, deleteMemo } from '../data'
import { dayLabel } from '../lib/dates'
import { signed } from '../lib/format'
import type { Member, Memo, Tx } from '../lib/types'
import { amountClass } from './TxItem'

/** 내역을 누르면 아래에서 올라오는 상세 + 메모 창 */
export function TxSheet({ tx, memos, me, onClose }: { tx: Tx; memos: Memo[]; me: Member; onClose: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    const value = text
    if (!value.trim()) return
    setBusy(true)
    setError('')
    setText('')
    try {
      await addMemo(tx, value, me)
    } catch {
      setText(value)
      setError('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(m: Memo) {
    if (!confirm('이 메모를 지울까요?')) return
    try {
      await deleteMemo(m.id)
    } catch {
      setError('지우지 못했어요.')
    }
  }

  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()} role="dialog" aria-label="내역 상세">
        <div className="grab" />
        <div className="sheet-title">
          <span className="ellipsis">{tx.content || '(내용 없음)'}</span>
          <span className={amountClass(tx)}>{signed(tx.amount)}원</span>
        </div>
        <div className="l2">{dayLabel(tx.date)} {tx.time} · {tx.type}{tx.type !== '이체' && ` · ${tx.category}${tx.subcategory !== '미분류' ? ` › ${tx.subcategory}` : ''}`}</div>
        <div className="l2">{tx.payment || '결제수단 없음'}</div>

        <div className="memo-list">
          {tx.bsMemo && <div className="memo-row"><b className="who-bs">뱅샐 메모</b><span>{tx.bsMemo}</span></div>}
          {memos.map(m => (
            <div className="memo-row" key={m.id}>
              <b className={m.authorEmail === me.email ? 'who-me' : 'who-other'}>{m.authorEmail === me.email ? '나' : m.authorName}</b>
              <span>{m.text}</span>
              {m.authorEmail === me.email && <button className="link" onClick={() => remove(m)}>지우기</button>}
            </div>
          ))}
          {!tx.bsMemo && memos.length === 0 && <div className="empty-small">아직 메모가 없어요.</div>}
        </div>

        <textarea
          className="input" rows={2} maxLength={500} placeholder="메모 남기기 (예: 회사 동료 축의금)"
          value={text} onChange={e => setText(e.target.value)}
        />
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy || !text.trim()} onClick={save}>{busy ? '저장 중…' : `저장 · '${me.name}'(으)로 표시돼요`}</button>
        <button className="btn ghost" onClick={onClose}>닫기</button>
        <div className="note">카테고리는 뱅크샐러드에서 고치고 다시 올리면 반영돼요. 여기서 쓴 메모는 다시 올려도 그대로 남아요.</div>
      </div>
    </div>
  )
}
