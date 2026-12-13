import { shortPayment, signed } from '../lib/format'
import { categoryLabel, type Member, type Memo, type Tx } from '../lib/types'
import { OwnerTag, useOwners } from './Owners'

export function MemoLines({ tx, memos, me }: { tx: Tx; memos: Memo[]; me: Member }) {
  if (!tx.bsMemo && memos.length === 0) return null
  return (
    <div className="memo">
      {tx.bsMemo && <div><b className="who-bs">뱅샐 메모</b> {tx.bsMemo}</div>}
      {memos.map(m => (
        <div key={m.id}>
          <b className={m.authorEmail === me.email ? 'who-me' : 'who-other'}>{m.authorEmail === me.email ? '나' : m.authorName}</b> {m.text}
        </div>
      ))}
    </div>
  )
}

export function amountClass(t: Tx) {
  return t.type === '수입' ? 'in' : t.type === '지출' ? (t.amount > 0 ? 'refund' : 'out') : 'transfer'
}

export function TxItem({ tx, memos, me, onOpen }: { tx: Tx; memos: Memo[]; me: Member; onOpen: (t: Tx) => void }) {
  const { ownerOf } = useOwners()
  return (
    <button className="tx" onClick={() => onOpen(tx)}>
      <div className="l1">
        <span className="ellipsis">{tx.content || '(내용 없음)'}</span>
        <span className={amountClass(tx)}>{signed(tx.amount)}</span>
      </div>
      <div className="l2 ellipsis">
        <OwnerTag owner={ownerOf(tx)} />{categoryLabel(tx)}{tx.categoryOverride && <span title="앱에서 바꾼 카테고리"> ✎</span>}
        {' · '}{shortPayment(tx.payment) || '결제수단 없음'} · {tx.time}
      </div>
      <MemoLines tx={tx} memos={memos} me={me} />
    </button>
  )
}
