import { useMemo } from 'react'
import { TxItem } from '../components/TxItem'
import { dayLabel, daysInMonth, firstWeekday, todayString } from '../lib/dates'
import { signed, won } from '../lib/format'
import { byDay, totals } from '../lib/stats'
import type { Member, Memo, Tx } from '../lib/types'

interface Props {
  month: string
  txs: Tx[]
  memos: Memo[]
  me: Member
  selected: string | null
  onSelect: (date: string) => void
  onOpen: (t: Tx) => void
}

export function CalendarPage({ month, txs, memos, me, selected, onSelect, onOpen }: Props) {
  const days = useMemo(() => byDay(txs), [txs])
  const sum = useMemo(() => totals(txs), [txs])
  const memoTx = useMemo(() => new Set([...memos.map(m => m.txId)]), [memos])
  const memoDays = useMemo(() => new Set(txs.filter(t => t.bsMemo || memoTx.has(t.id)).map(t => t.date)), [txs, memoTx])

  const today = todayString()
  const n = daysInMonth(month)
  // 선택한 날이 없으면: 이번 달이면 오늘, 아니면 내역이 있는 마지막 날
  const lastWithData = [...days.keys()].sort().pop()
  const sel = selected?.startsWith(month) ? selected : today.startsWith(month) ? today : lastWithData ?? `${month}-01`
  const dayTxs = txs.filter(t => t.date === sel).sort((a, b) => b.time.localeCompare(a.time))
  const selSum = days.get(sel)

  const cells: (string | null)[] = [
    ...Array(firstWeekday(month)).fill(null),
    ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ]
  while (cells.length % 7) cells.push(null)

  return (
    <>
      <div className="cal-sum">
        <span>수입 <b className="in">{won(sum.income)}</b></span>
        <span>지출 <b className="out">{won(sum.expense)}</b></span>
      </div>
      <div className="cal">
        <div className="wk">{['일', '월', '화', '수', '목', '금', '토'].map(d => <div key={d}>{d}</div>)}</div>
        <div className="gr">
          {cells.map((date, i) => {
            if (!date) return <div key={i} className="d" />
            const d = days.get(date)
            const wd = i % 7
            const cls = ['d', 'day', wd === 0 && 'sun', wd === 6 && 'sat', date === sel && 'selected', date === today && 'today', memoDays.has(date) && 'hasmemo']
              .filter(Boolean).join(' ')
            return (
              <button key={date} className={cls} onClick={() => onSelect(date)} aria-label={dayLabel(date)}>
                <div className="n">{Number(date.slice(8))}</div>
                {d && d.income > 0 && <div className="i">{won(d.income)}</div>}
                {d && d.expense > 0 && <div className="o">{won(d.expense)}</div>}
                {d && d.expense < 0 && <div className="i">+{won(-d.expense)}</div>}
              </button>
            )
          })}
        </div>
      </div>

      <div className="daylist">
        <div className="hd">
          <span>{dayLabel(sel)} · {dayTxs.length}건</span>
          {selSum && selSum.expense !== 0 && <b className={selSum.expense > 0 ? 'out' : 'in'}>{signed(-selSum.expense)}</b>}
        </div>
        {dayTxs.length === 0 && <div className="empty">이날은 내역이 없어요.</div>}
        {dayTxs.map(t => <TxItem key={t.id} tx={t} memos={memos.filter(m => m.txId === t.id)} me={me} onOpen={onOpen} />)}
      </div>
    </>
  )
}
