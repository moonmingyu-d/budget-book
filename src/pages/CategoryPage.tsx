import { useMemo, useState } from 'react'
import { won } from '../lib/format'
import { breakdown, expenseByCategory, totals } from '../lib/stats'
import type { Tx } from '../lib/types'

interface Props {
  txs: Tx[]
  open: string | null
  onToggle: (name: string | null) => void
  onShowList: (category: string) => void
}

export function CategoryPage({ txs, open, onToggle, onShowList }: Props) {
  const groups = useMemo(() => expenseByCategory(txs), [txs])
  const total = useMemo(() => totals(txs).expense, [txs])
  const max = Math.max(1, ...groups.map(g => g.amount))
  const [showAll, setShowAll] = useState(false)

  return (
    <>
      <div className="card">
        <h3>총 지출 {won(total)}원 · 뱅크샐러드 분류 그대로</h3>
        {groups.length === 0 && <div className="empty-small">이달 지출 내역이 없어요.</div>}
        {groups.map(g => {
          const isOpen = open === g.name
          const detail = isOpen ? breakdown(txs, g.name) : null
          const list = detail ? (showAll ? detail.groups : detail.groups.slice(0, 5)) : []
          return (
            <div key={g.name}>
              <button className="bar" onClick={() => { onToggle(isOpen ? null : g.name); setShowAll(false) }} aria-expanded={isOpen}>
                <span className="n">{isOpen ? '▾' : '▸'} {g.name}</span>
                <span className="tr"><i style={{ width: `${Math.max(2, (g.amount / max) * 100)}%` }} /></span>
                <span className="a">{won(g.amount)} {g.amount > 0 && total > 0 && <small>{Math.round((g.amount / total) * 100)}%</small>}</span>
              </button>
              {detail && (
                <div className="sub">
                  <div className="sub-hd">{detail.by === 'subcategory' ? '소분류별' : '많이 쓴 곳'}</div>
                  {list.map(s => (
                    <div className="sub-row" key={s.name}>
                      <span className="ellipsis">{s.name}</span>
                      <span className="cnt">{s.count}건</span>
                      <span className="a">{won(s.amount)}</span>
                    </div>
                  ))}
                  <div className="sub-actions">
                    {detail.groups.length > 5 && <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? '접기' : `${detail.groups.length - 5}곳 더 보기`}</button>}
                    <button className="link" onClick={() => onShowList(g.name)}>{g.name} 내역 보기 ›</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="note">· 카드대금 납부, 내 계좌끼리 이동 같은 '이체'는 지출에서 빠집니다.<br />· 취소·환불은 그 카테고리 지출에서 빠집니다.</div>
    </>
  )
}
