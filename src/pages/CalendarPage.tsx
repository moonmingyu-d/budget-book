import { useMemo, useRef } from 'react'
import { TxItem } from '../components/TxItem'
import { dayLabel, daysInMonth, firstWeekday, todayString } from '../lib/dates'
import { compact, signed, won } from '../lib/format'
import { byDay, totals } from '../lib/stats'
import type { Member, Memo, Tx } from '../lib/types'

interface Props {
  month: string
  txs: Tx[]
  /** 아직 불러오는 중이면 달력 칸만 먼저 보여준다 */
  loading: boolean
  memos: Memo[]
  me: Member
  selected: string | null
  onSelect: (date: string) => void
  onOpen: (t: Tx) => void
  /** 달력을 좌우로 밀었을 때: -1 이전 달, +1 다음 달 */
  onSwipe: (n: number) => void
  onUpload: () => void
}

export function CalendarPage({ month, txs, loading, memos, me, selected, onSelect, onOpen, onSwipe, onUpload }: Props) {
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current
    touch.current = null
    if (!start) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    // 옆으로 충분히(60px) 밀었고, 위아래보다 옆으로 더 많이 움직였을 때만
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1)
  }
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
      <div className="cal" key={month} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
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
                {d && d.income > 0 && <div className="i">{compact(d.income)}</div>}
                {d && d.expense > 0 && <div className="o">{compact(d.expense)}</div>}
                {d && d.expense < 0 && <div className="i">+{compact(-d.expense)}</div>}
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
        {loading
          ? <div className="empty">불러오는 중…</div>
          : txs.length === 0
          ? <div className="empty">이달 내역이 없어요.<br /><button className="link" onClick={onUpload}>뱅크샐러드 엑셀 올리기 ›</button></div>
          : dayTxs.length === 0 && <div className="empty">이날은 내역이 없어요.</div>}
        {dayTxs.map(t => <TxItem key={t.id} tx={t} memos={memos.filter(m => m.txId === t.id)} me={me} onOpen={onOpen} />)}
      </div>
    </>
  )
}
