import { useMemo } from 'react'
import { addMonths } from '../lib/dates'
import { short, won } from '../lib/format'
import { expenseByCategory, totals } from '../lib/stats'
import type { Tx } from '../lib/types'

interface Props {
  month: string
  /** 최근 6개월치 (이번 달 포함) */
  windowTxs: Tx[]
  onCategory: (name: string) => void
}

export function SummaryPage({ month, windowTxs, onCategory }: Props) {
  const txs = useMemo(() => windowTxs.filter(t => t.month === month), [windowTxs, month])
  const sum = useMemo(() => totals(txs), [txs])
  const prevMonth = addMonths(month, -1)
  const prev = useMemo(() => totals(windowTxs.filter(t => t.month === prevMonth)), [windowTxs, prevMonth])
  const top = useMemo(() => expenseByCategory(txs).slice(0, 3), [txs])
  const trend = useMemo(
    () => Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map(m => ({ m, ...totals(windowTxs.filter(t => t.month === m)) })),
    [windowTxs, month],
  )
  const max = Math.max(1, ...trend.map(t => t.expense))
  const delta = sum.expense - prev.expense
  const hasPrev = windowTxs.some(t => t.month === prevMonth)

  return (
    <>
      <div className="card">
        <div className="kpi">
          <div><div className="k">수입</div><div className="v in">{won(sum.income)}</div></div>
          <div><div className="k">지출</div><div className="v out">{won(sum.expense)}</div></div>
          <div className="big">
            <div className="k">남은 돈</div>
            <div className="v">{won(sum.net)}원</div>
            {hasPrev && (
              <div className="delta">
                지난달보다 지출 {delta === 0 ? '같음' : <b className={delta > 0 ? 'out' : 'in'}>{delta > 0 ? '▲' : '▼'} {won(Math.abs(delta))}원{prev.expense > 0 && ` (${Math.round((Math.abs(delta) / prev.expense) * 100)}%)`}</b>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>지출 많은 카테고리</h3>
        {top.length === 0 && <div className="empty-small">이달 지출 내역이 없어요.</div>}
        {top.map(g => (
          <button key={g.name} className="bar" onClick={() => onCategory(g.name)}>
            <span className="n">{g.name}</span>
            <span className="tr"><i style={{ width: `${Math.max(2, (g.amount / top[0].amount) * 100)}%` }} /></span>
            <span className="a">{won(g.amount)}</span>
          </button>
        ))}
      </div>

      <div className="card">
        <h3>월별 추이 (최근 6개월 지출)</h3>
        <div className="chart">
          {trend.map(t => (
            <div key={t.m} className="col-bar">
              <span className="val">{t.expense ? short(t.expense) : ''}</span>
              <div className={t.m === month ? 'b cur' : 'b'} style={{ height: `${(Math.max(0, t.expense) / max) * 100}%` }} />
              <span className="lbl">{Number(t.m.slice(5))}월</span>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
