import { useEffect, useMemo, useState } from 'react'
import { watchSnapshots, type Snapshot } from '../data'
import { manwon, short, won } from '../lib/format'
import { investRate, totalsOf, type AssetItem } from '../lib/status'

type View = 'overview' | 'invest' | 'debt'
const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: '한눈에' },
  { id: 'invest', label: '투자' },
  { id: 'debt', label: '대출·보험' },
]

/** '뱅샐현황' 시트에서 읽은 자산·투자·대출·보험. 가장 최근 업로드 기준. */
export function AssetPage({ onUpload }: { onUpload: () => void }) {
  const [list, setList] = useState<Snapshot[] | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>('overview')

  useEffect(() => watchSnapshots(setList, () => setError('자산 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')), [])

  if (error) return <div className="error card">{error}</div>
  if (!list) return <div className="empty">불러오는 중…</div>
  const s = list[0]
  if (!s) {
    return (
      <div className="empty">
        아직 자산 정보가 없어요.<br />
        뱅크샐러드 엑셀을 올리면 '뱅샐현황' 시트의<br />자산·투자·대출·보험이 여기에 나와요.
        <br /><button className="link" onClick={onUpload}>뱅크샐러드 엑셀 올리기 ›</button>
      </div>
    )
  }

  return (
    <>
      <div className="asof">{s.date} 기준 · {s.byName} 업로드</div>
      <div className="seg" role="tablist">
        {VIEWS.map(v => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>
        ))}
      </div>
      {view === 'overview' && <Overview s={s} list={list} />}
      {view === 'invest' && <Invest s={s} />}
      {view === 'debt' && <DebtInsurance s={s} />}
    </>
  )
}

/** 비율 표시: 0.3% 처럼 작으면 '1% 미만' */
const share = (r: number) => (r > 0 && r < 0.005 ? '1% 미만' : `${Math.round(r * 100)}%`)
const pct = (r: number) => `${r > 0 ? '+' : ''}${r.toFixed(Math.abs(r) < 10 ? 2 : 1)}%`
/** 한국 증권 앱처럼 오르면 빨강, 내리면 파랑 */
const updown = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '')

function Overview({ s, list }: { s: Snapshot; list: Snapshot[] }) {
  const [open, setOpen] = useState<string | null>(null)

  // 달마다 가장 늦은 기록 하나씩, 최근 6개월
  const trend = useMemo(() => {
    const seen = new Set<string>()
    const out: Snapshot[] = []
    for (const x of list) {
      const m = x.date.slice(0, 7)
      if (seen.has(m)) continue
      seen.add(m)
      out.push(x)
    }
    return out.slice(0, 6).reverse()
  }, [list])
  const prev = list.find(x => x.date.slice(0, 7) < s.date.slice(0, 7))
  const now = totalsOf(s)
  const net = (x: Snapshot) => totalsOf(x).netWorth
  const delta = prev ? now.netWorth - net(prev) : 0
  const max = Math.max(1, ...trend.map(t => Math.abs(net(t))))

  const groups = useMemo(() => {
    const m = new Map<string, AssetItem[]>()
    for (const a of s.assets) m.set(a.group, [...(m.get(a.group) ?? []), a])
    return [...m].map(([name, items]) => ({ name, items, amount: items.reduce((t, a) => t + a.amount, 0) }))
      .filter(g => g.amount > 0)
      .sort((a, b) => b.amount - a.amount)
  }, [s])
  const positive = groups.reduce((t, g) => t + g.amount, 0) || 1

  return (
    <>
      <div className="card">
        <div className="k-label">순자산 (자산 − 부채)</div>
        <div className="net">{manwon(now.netWorth)}원</div>
        <div className="kv"><span>총자산</span><b>{manwon(now.totalAssets)}</b></div>
        <div className="kv"><span>총부채</span><b className="out">{manwon(now.totalDebts)}</b></div>
        {prev && (
          <div className="delta">
            지난 기록({Number(prev.date.slice(5, 7))}월)보다 {delta === 0 ? '같음' : <b className={delta > 0 ? 'in' : 'out'}>{delta > 0 ? '▲' : '▼'} {manwon(Math.abs(delta))}</b>}
          </div>
        )}
      </div>

      <div className="card">
        <h3>순자산 추이 (업로드할 때마다 기록)</h3>
        {trend.length < 2
          ? <div className="empty-small">다음 달에 엑셀을 올리면 추이가 그려져요.</div>
          : (
            <div className="chart">
              {trend.map(t => (
                <div key={t.date} className="col-bar" title={`${t.date} · ${won(net(t))}원`}>
                  <span className="val">{short(net(t))}</span>
                  <div className={`b${t.date === s.date ? ' cur' : ''}${net(t) < 0 ? ' neg' : ''}`} style={{ height: `${(Math.abs(net(t)) / max) * 100}%` }} />
                  <span className="lbl">{Number(t.date.slice(5, 7))}월</span>
                </div>
              ))}
            </div>
          )}
      </div>

      <div className="card asset-bars">
        <h3>자산 구성 (누르면 상세)</h3>
        {groups.length === 0 && <div className="empty-small">자산 항목이 없어요.</div>}
        {groups.map(g => {
          const shown = g.items.filter(a => a.amount !== 0).sort((a, b) => b.amount - a.amount)
          const zero = g.items.length - shown.length
          return (
            <div key={g.name}>
              <button className="bar" aria-expanded={open === g.name} onClick={() => setOpen(open === g.name ? null : g.name)}>
                <span className="n">{open === g.name ? '▾' : '▸'} {g.name}</span>
                <span className="tr"><i style={{ width: `${Math.max(2, (g.amount / groups[0].amount) * 100)}%` }} /></span>
                <span className="a">{manwon(g.amount)} <small>{share(g.amount / positive)}</small></span>
              </button>
              {open === g.name && (
                <div className="sub">
                  {shown.map((a, i) => (
                    <div key={i} className="sub-row"><span className="ellipsis">{a.name}</span><span className="a">{won(a.amount)}</span></div>
                  ))}
                  {zero > 0 && <div className="sub-hd">0원 항목 {zero}개는 숨겼어요</div>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {s.debts.length > 0 && (
        <div className="card">
          <h3>부채</h3>
          {s.debts.map((d, i) => (
            <div key={i} className="item-row">
              <span className="ellipsis">{d.name}<small>{d.group}</small></span>
              <b className="out">{manwon(d.amount)}</b>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Invest({ s }: { s: Snapshot }) {
  const items = s.investments.map(x => ({ ...x, rate: investRate(x) })).sort((a, b) => b.value - a.value)
  if (items.length === 0) return <div className="empty">뱅크샐러드에 연결된 투자 상품이 없어요.</div>
  const value = items.reduce((t, x) => t + x.value, 0)
  const principal = items.reduce((t, x) => t + x.principal, 0)
  const gain = value - principal
  return (
    <>
      <div className="card">
        <div className="kpi">
          <div><div className="k">평가금액</div><div className="v">{manwon(value)}</div></div>
          <div><div className="k">투자원금</div><div className="v muted">{manwon(principal)}</div></div>
          <div className="big">
            <div className="k">총 수익</div>
            <div className={`v ${updown(gain)}`}>{gain > 0 ? '+' : ''}{manwon(gain)}{principal > 0 && ` (${pct((gain / principal) * 100)})`}</div>
          </div>
        </div>
      </div>
      <div className="card">
        <h3>종목 (평가금액 큰 순)</h3>
        {items.map((x, i) => (
          <div key={i} className="item-row">
            <span className="ellipsis">{x.name}<small>{[x.company, `원금 ${manwon(x.principal)}`].filter(Boolean).join(' · ')}</small></span>
            <span className="right"><b>{manwon(x.value)}</b>{x.rate != null && <small className={updown(x.rate)}>{pct(x.rate)}</small>}</span>
          </div>
        ))}
      </div>
      <div className="note">· 오르면 빨강, 내리면 파랑으로 표시해요 (증권 앱과 같아요).<br />· 뱅크샐러드에 연결된 계좌 기준이에요.</div>
    </>
  )
}

/** 'YYYY-MM-DD' 두 날짜 사이의 개월 수 */
function monthsBetween(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number)
  const [y2, m2] = to.split('-').map(Number)
  return (y2 - y1) * 12 + (m2 - m1)
}

function remaining(from: string, to: string): string {
  if (!to) return ''
  const n = monthsBetween(from, to)
  if (n <= 0) return '만기 지남'
  const y = Math.floor(n / 12)
  const m = n % 12
  return `${y ? `${y}년 ` : ''}${m ? `${m}개월 ` : ''}남음`
}

function DebtInsurance({ s }: { s: Snapshot }) {
  return (
    <>
      {s.creditScore != null && (
        <div className="card kv-card">
          <span>신용점수 (KCB)</span><b>{s.creditScore}점</b>
        </div>
      )}

      <div className="card">
        <h3>대출</h3>
        {s.loans.length === 0 && <div className="empty-small">대출이 없어요.</div>}
        {s.loans.map((l, i) => {
          const paid = Math.max(0, l.principal - l.balance)
          const ratio = l.principal > 0 ? paid / l.principal : 0
          return (
            <div key={i} className="loan">
              <div className="loan-name">{l.name}</div>
              <div className="l2">{[l.company, l.kind].filter(Boolean).join(' · ')}</div>
              <div className="kv"><span>남은 금액</span><b className="out">{won(l.balance)}원</b></div>
              {l.principal > 0 && (
                <>
                  <div className="prog" role="img" aria-label={`상환 ${Math.round(ratio * 100)}%`}><i style={{ width: `${Math.max(1, ratio * 100)}%` }} /></div>
                  <div className="kv"><span>갚은 금액</span><span>{won(paid)}원 · {(ratio * 100).toFixed(1)}%</span></div>
                  <div className="kv"><span>대출 원금</span><span>{won(l.principal)}원</span></div>
                </>
              )}
              {l.rate != null && <div className="kv"><span>금리</span><span>연 {l.rate}%</span></div>}
              {l.end && <div className="kv"><span>만기</span><span>{l.end} · {remaining(s.date, l.end)}</span></div>}
            </div>
          )
        })}
      </div>

      <div className="card">
        <h3>보험</h3>
        {s.insurance.length === 0 && <div className="empty-small">보험이 없어요.</div>}
        {s.insurance.map((x, i) => (
          <div key={i} className="item-row">
            <span className="ellipsis">
              {x.name}
              <small>{[x.company, x.status, x.start && x.end ? `${x.start} ~ ${x.end}` : ''].filter(Boolean).join(' · ')}</small>
            </span>
            <span className="right"><b>{won(x.paid)}</b><small>총 납입</small></span>
          </div>
        ))}
        {s.insurance.length > 0 && (
          <div className="kv total"><span>총 납입금</span><b>{won(s.insurance.reduce((t, x) => t + x.paid, 0))}원</b></div>
        )}
      </div>
    </>
  )
}
