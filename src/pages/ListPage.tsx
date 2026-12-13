import { useMemo } from 'react'
import { TxItem } from '../components/TxItem'
import { dayLabel } from '../lib/dates'
import { categoryOf, subcategoryOf, type Member, type Memo, type Tx } from '../lib/types'

export interface ListFilter {
  q: string
  type: '' | '지출' | '수입' | '이체'
  category: string
}

interface Props {
  txs: Tx[]
  memos: Memo[]
  me: Member
  filter: ListFilter
  onFilter: (f: ListFilter) => void
  onOpen: (t: Tx) => void
}

export function ListPage({ txs, memos, me, filter, onFilter, onOpen }: Props) {
  const memoMap = useMemo(() => {
    const m = new Map<string, Memo[]>()
    for (const x of memos) m.set(x.txId, [...(m.get(x.txId) ?? []), x])
    return m
  }, [memos])

  const shown = useMemo(() => {
    const q = filter.q.trim().toLowerCase()
    return txs
      .filter(t => !filter.type || t.type === filter.type)
      .filter(t => !filter.category || categoryOf(t) === filter.category)
      .filter(t => {
        if (!q) return true
        const hay = [t.content, categoryOf(t), subcategoryOf(t), t.payment, t.bsMemo, ...(memoMap.get(t.id) ?? []).map(m => m.text)].join(' ').toLowerCase()
        return hay.includes(q)
      })
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  }, [txs, filter, memoMap])

  const byDate: [string, Tx[]][] = []
  for (const t of shown) {
    const last = byDate[byDate.length - 1]
    if (last && last[0] === t.date) last[1].push(t)
    else byDate.push([t.date, [t]])
  }

  return (
    <>
      <input className="search" type="search" placeholder="🔍 가맹점·메모·카테고리 검색" value={filter.q} onChange={e => onFilter({ ...filter, q: e.target.value })} />
      <div className="chips">
        {(['', '지출', '수입', '이체'] as const).map(t => (
          <button key={t || 'all'} className={filter.type === t ? 'chip on' : 'chip'} onClick={() => onFilter({ ...filter, type: t })}>{t || '전체'}</button>
        ))}
        {filter.category && <button className="chip on" onClick={() => onFilter({ ...filter, category: '' })}>{filter.category} ✕</button>}
      </div>
      <div className="count">{shown.length}건</div>
      {byDate.length === 0 && <div className="empty">조건에 맞는 내역이 없어요.</div>}
      {byDate.map(([date, list]) => (
        <div key={date}>
          <div className="day">{dayLabel(date)}</div>
          {list.map(t => <TxItem key={t.id} tx={t} memos={memoMap.get(t.id) ?? []} me={me} onOpen={onOpen} />)}
        </div>
      ))}
    </>
  )
}
