import { useEffect, useMemo, useState } from 'react'
import { OwnerTag, useOwners } from '../components/Owners'
import { setJoint, watchJoint, watchSnapshots, type Snapshot } from '../data'
import { manwon, short, won } from '../lib/format'
import { householdItems, investRate, jointKey, totalsOf, type JointRule } from '../lib/status'
import type { Member } from '../lib/types'

type View = 'overview' | 'invest' | 'debt'
const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: '한눈에' },
  { id: 'invest', label: '투자' },
  { id: 'debt', label: '대출·보험' },
]

/** 한 사람의 가장 최근 기록 */
interface Part { owner: string; name: string; s: Snapshot }

/**
 * '뱅샐현황' 시트에서 읽은 자산·투자·대출·보험.
 * 두 사람이 각자 올리면 '우리집'은 각자의 가장 최근 기록을 더해서 보여준다.
 */
export function AssetPage({ onUpload }: { onUpload: () => void }) {
  const { members, me, ownerOf, nameOf } = useOwners()
  /** 공동명의 표시 (불러오기 전엔 null → 잠깐 틀린 합계가 보이지 않게 기다림) */
  const [joint, setJointKeys] = useState<Set<string> | null>(null)
  const [list, setList] = useState<Snapshot[] | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>('overview')
  /** '' = 우리집 (둘 다) */
  const [scope, setScope] = useState('')

  useEffect(() => watchSnapshots(setList, () => setError('자산 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')), [])
  useEffect(() => watchJoint(setJointKeys, () => setJointKeys(new Set())), [])

  // 기록이 있는 사람 (등록 순서대로)
  const people = useMemo(() => {
    const has = new Set((list ?? []).map(ownerOf))
    const ordered = members.map(m => m.email).filter(e => has.has(e))
    return [...ordered, ...[...has].filter(e => !ordered.includes(e))]
  }, [list, members, ownerOf])

  if (error) return <div className="error card">{error}</div>
  if (!list || !joint) return <div className="empty">불러오는 중…</div>
  if (list.length === 0) {
    return (
      <div className="empty">
        아직 자산 정보가 없어요.<br />
        뱅크샐러드 엑셀을 올리면 '뱅샐현황' 시트의<br />자산·투자·대출·보험이 여기에 나와요.
        <br /><button className="link" onClick={onUpload}>뱅크샐러드 엑셀 올리기 ›</button>
      </div>
    )
  }

  const selected = scope && people.includes(scope) ? [scope] : people
  const records = list.filter(s => selected.includes(ownerOf(s)))
  // list 는 최신순 → 사람마다 처음 나오는 게 가장 최근 기록
  const parts: Part[] = selected.map(o => {
    const s = records.find(x => ownerOf(x) === o)!
    return { owner: o, name: nameOf(o) || s.byName, s }
  })

  return (
    <>
      {people.length > 1 && (
        <div className="chips who-filter" role="group" aria-label="누구 자산">
          {['', ...people].map(o => (
            <button key={o || 'all'} className={scope === o ? 'chip on' : 'chip'} onClick={() => setScope(o)}>{o ? nameOf(o) || o : '우리집'}</button>
          ))}
        </div>
      )}
      <div className="asof">
        {parts.length === 1
          ? `${parts[0].s.date} 기준 · ${parts[0].s.byName} 업로드`
          : `${parts.map(p => `${p.name} ${p.s.date}`).join(' · ')} 기준`}
      </div>
      <div className="seg" role="tablist">
        {VIEWS.map(v => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>{v.label}</button>
        ))}
      </div>
      {view === 'overview' && <Overview parts={parts} records={records} joint={joint} me={me} />}
      {view === 'invest' && <Invest parts={parts} />}
      {view === 'debt' && <DebtInsurance parts={parts} joint={joint} />}
    </>
  )
}

/** 비율 표시: 0.3% 처럼 작으면 '1% 미만' */
const share = (r: number) => (r > 0 && r < 0.005 ? '1% 미만' : `${Math.round(r * 100)}%`)
const pct = (r: number) => `${r > 0 ? '+' : ''}${r.toFixed(Math.abs(r) < 10 ? 2 : 1)}%`
/** 한국 증권 앱처럼 오르면 빨강, 내리면 파랑 */
const updown = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '')
const sumOf = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0)

interface Row { group: string; name: string; amount: number; owner: string; kind: JointRule['kind'] }

function Overview({ parts, records, joint, me }: { parts: Part[]; records: Snapshot[]; joint: Set<string>; me: Member }) {
  const { ownerOf, nameOf } = useOwners()
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const many = parts.length > 1
  const isJoint = (r: Row) => joint.has(jointKey(r))
  /** 우리집(두 사람)일 때만 공동명의 항목을 뺀다. 한 사람 보기에서는 그대로 센다. */
  const totals = (s: Snapshot, owner: string) => (many ? householdItems(s, owner, joint) : totalsOf(s))

  const now = {
    totalAssets: sumOf(parts, p => totals(p.s, p.owner).totalAssets),
    totalDebts: sumOf(parts, p => totals(p.s, p.owner).totalDebts),
    netWorth: sumOf(parts, p => totals(p.s, p.owner).netWorth),
  }

  // 순자산 추이: 기록이 있는 달마다, 사람별로 그 달까지의 가장 최근 기록을 더한다 (최근 6개월)
  const trend = useMemo(() => {
    const months = [...new Set(records.map(r => r.date.slice(0, 7)))].sort().slice(-6)
    return months.map(m => ({
      m,
      net: sumOf(parts, p => {
        const r = records.find(x => ownerOf(x) === p.owner && x.date.slice(0, 7) <= m)
        return r ? totals(r, p.owner).netWorth : 0
      }),
    }))
  }, [records, parts, ownerOf, joint])
  const prev = trend.length > 1 ? trend[trend.length - 2] : null
  const delta = prev ? now.netWorth - prev.net : 0
  const max = Math.max(1, ...trend.map(t => Math.abs(t.net)))

  const allAssets: Row[] = parts.flatMap(p => p.s.assets.map(a => ({ ...a, owner: p.owner, kind: 'asset' as const })))
  const allDebts: Row[] = parts.flatMap(p => p.s.debts.map(d => ({ ...d, owner: p.owner, kind: 'debt' as const })))
  const counted = (r: Row) => !(many && isJoint(r))
  const items = allAssets.filter(counted)
  const debts = allDebts.filter(counted)
  const excluded = many ? [...allAssets, ...allDebts].filter(isJoint) : []

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const a of items) m.set(a.group, [...(m.get(a.group) ?? []), a])
    return [...m].map(([name, list]) => ({ name, items: list, amount: sumOf(list, a => a.amount) }))
      .filter(g => g.amount > 0)
      .sort((a, b) => b.amount - a.amount)
  }, [items])
  const positive = sumOf(groups, g => g.amount) || 1

  // 두 사람 모두에게 있는 부동산·동산, 또는 이름이 같은 부채 → 공동명의일 수 있다고 알려준다
  const hints = useMemo(() => {
    if (!many) return []
    const out: string[] = []
    for (const g of ['부동산', '동산']) {
      const owners = new Set(items.filter(a => a.group === g && a.amount > 0).map(a => a.owner))
      if (owners.size > 1) out.push(g)
    }
    const names = new Map<string, Set<string>>()
    for (const d of debts) names.set(d.name, (names.get(d.name) ?? new Set()).add(d.owner))
    if ([...names.values()].some(o => o.size > 1)) out.push('부채(같은 이름)')
    return out
  }, [many, items, debts])

  async function toggle(r: Row, on: boolean) {
    const who = nameOf(r.owner)
    const msg = on
      ? `'${r.name}' (${who})을(를) 공동명의로 표시할까요?\n\n두 분 모두에게 잡혀 있는 같은 자산·부채라면, 우리집 합계에서는 한 번만 세요. ${who} 님 보기에서는 그대로 보여요.\n다음 업로드에도 같은 이름이면 계속 적용돼요.`
      : `'${r.name}' (${who})의 공동명의 표시를 풀까요?\n다시 우리집 합계에 더해져요.`
    if (!confirm(msg)) return
    setBusy(true)
    try {
      await setJoint({ owner: r.owner, kind: r.kind, group: r.group, name: r.name }, on, me)
    } catch {
      alert('저장하지 못했어요. 인터넷 연결을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  const JointButton = ({ r }: { r: Row }) => (many
    ? <button className="link joint-btn" disabled={busy} onClick={() => toggle(r, true)}>공동명의</button>
    : isJoint(r) ? <span className="joint-tag">공동명의</span> : null)

  return (
    <>
      <div className="card">
        <div className="k-label">{many ? '우리집 순자산 (두 사람 합계)' : '순자산 (자산 − 부채)'}</div>
        <div className="net">{manwon(now.netWorth)}원</div>
        <div className="kv"><span>총자산</span><b>{manwon(now.totalAssets)}</b></div>
        <div className="kv"><span>총부채</span><b className="out">{manwon(now.totalDebts)}</b></div>
        {many && parts.map(p => {
          const cut = excluded.some(r => r.owner === p.owner)
          return <div key={p.owner} className="kv"><span>└ {p.name} 순자산{cut && ' (공동명의 제외)'}</span><span>{manwon(totals(p.s, p.owner).netWorth)}</span></div>
        })}
        {prev && (
          <div className="delta">
            지난 기록({Number(prev.m.slice(5))}월)보다 {delta === 0 ? '같음' : <b className={delta > 0 ? 'in' : 'out'}>{delta > 0 ? '▲' : '▼'} {manwon(Math.abs(delta))}</b>}
          </div>
        )}
      </div>

      {hints.length > 0 && (
        <div className="card hint">
          💡 두 분 모두에게 있는 항목이 있어요: <b>{hints.join(' · ')}</b><br />공동명의라면 아래에서 <b>한 쪽 항목</b>의 <b>'공동명의'</b>를 눌러 주세요. 우리집 합계에서 한 번만 세요.
        </div>
      )}

      <div className="card">
        <h3>순자산 추이 (업로드할 때마다 기록)</h3>
        {trend.length < 2
          ? <div className="empty-small">다음 달에 엑셀을 올리면 추이가 그려져요.</div>
          : (
            <div className="chart">
              {trend.map((t, i) => (
                <div key={t.m} className="col-bar" title={`${t.m} · ${won(t.net)}원`}>
                  <span className="val">{short(t.net)}</span>
                  <div className={`b${i === trend.length - 1 ? ' cur' : ''}${t.net < 0 ? ' neg' : ''}`} style={{ height: `${(Math.abs(t.net) / max) * 100}%` }} />
                  <span className="lbl">{Number(t.m.slice(5))}월</span>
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
                    <div key={i} className="sub-row">
                      <span className="ellipsis">{many && <OwnerTag owner={a.owner} />}{a.name}</span>
                      <JointButton r={a} />
                      <span className="a">{won(a.amount)}</span>
                    </div>
                  ))}
                  {zero > 0 && <div className="sub-hd">0원 항목 {zero}개는 숨겼어요</div>}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {debts.length > 0 && (
        <div className="card">
          <h3>부채</h3>
          {debts.map((d, i) => (
            <div key={i} className="item-row">
              <span className="ellipsis">{d.name}<small>{many && <OwnerTag owner={d.owner} />}{d.group}</small></span>
              <JointButton r={d} />
              <b className="out">{manwon(d.amount)}</b>
            </div>
          ))}
        </div>
      )}

      {excluded.length > 0 && (
        <div className="card">
          <h3>공동명의 (우리집 합계에서 한 번만 셈)</h3>
          {excluded.map((r, i) => (
            <div key={i} className="item-row">
              <span className="ellipsis">{r.name}<small><OwnerTag owner={r.owner} />{r.kind === 'asset' ? '자산' : '부채'} · {r.group} · 합계에서 뺌</small></span>
              <button className="link" disabled={busy} onClick={() => toggle(r, false)}>해제</button>
              <span className="muted">{manwon(r.amount)}</span>
            </div>
          ))}
          <div className="note" style={{ marginBottom: 0 }}>두 분 뱅샐에 똑같이 잡혀 있는 항목이에요. 상대방 쪽 같은 항목으로 이미 셌기 때문에 여기서는 빼요.</div>
        </div>
      )}
    </>
  )
}

/** 투자는 종목이 섞이지 않게 사람별로 따로 보여준다 */
function Invest({ parts }: { parts: Part[] }) {
  const many = parts.length > 1
  if (parts.every(p => p.s.investments.length === 0)) return <div className="empty">뱅크샐러드에 연결된 투자 상품이 없어요.</div>
  return (
    <>
      {parts.map(p => {
        const items = p.s.investments.map(x => ({ ...x, rate: investRate(x) })).sort((a, b) => b.value - a.value)
        const value = sumOf(items, x => x.value)
        const principal = sumOf(items, x => x.principal)
        const gain = value - principal
        return (
          <section key={p.owner}>
            {many && <div className="person">{p.name} 투자</div>}
            {items.length === 0
              ? <div className="card empty-small">연결된 투자 상품이 없어요.</div>
              : (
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
                </>
              )}
          </section>
        )
      })}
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

function DebtInsurance({ parts, joint }: { parts: Part[]; joint: Set<string> }) {
  const many = parts.length > 1
  const scores = parts.filter(p => p.s.creditScore != null)
  const loans = parts.flatMap(p => p.s.loans.map(l => ({ ...l, owner: p.owner, date: p.s.date })))
  /** 재무현황의 부채를 공동명의로 표시했으면, 이름이 같은 대출에도 표시 */
  const jointLoan = (l: { owner: string; name: string }) => [...joint].some(k => k.startsWith(`${l.owner}|debt|`) && k.endsWith(`|${l.name}`))
  const insurance = parts.flatMap(p => p.s.insurance.map(x => ({ ...x, owner: p.owner })))
  return (
    <>
      {scores.length > 0 && (
        <div className="card">
          {scores.map(p => (
            <div key={p.owner} className="kv-card"><span>{many ? `${p.name} 신용점수 (KCB)` : '신용점수 (KCB)'}</span><b>{p.s.creditScore}점</b></div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>대출</h3>
        {loans.length === 0 && <div className="empty-small">대출이 없어요.</div>}
        {loans.map((l, i) => {
          const paid = Math.max(0, l.principal - l.balance)
          const ratio = l.principal > 0 ? paid / l.principal : 0
          return (
            <div key={i} className="loan">
              <div className="loan-name">{l.name}</div>
              <div className="l2">{many && <OwnerTag owner={l.owner} />}{[l.company, l.kind].filter(Boolean).join(' · ')}{jointLoan(l) && <span className="joint-tag">공동명의{many ? ' · 합계에서 한 번만' : ''}</span>}</div>
              <div className="kv"><span>남은 금액</span><b className="out">{won(l.balance)}원</b></div>
              {l.principal > 0 && (
                <>
                  <div className="prog" role="img" aria-label={`상환 ${Math.round(ratio * 100)}%`}><i style={{ width: `${Math.max(1, ratio * 100)}%` }} /></div>
                  <div className="kv"><span>갚은 금액</span><span>{won(paid)}원 · {(ratio * 100).toFixed(1)}%</span></div>
                  <div className="kv"><span>대출 원금</span><span>{won(l.principal)}원</span></div>
                </>
              )}
              {l.rate != null && <div className="kv"><span>금리</span><span>연 {l.rate}%</span></div>}
              {l.end && <div className="kv"><span>만기</span><span>{l.end} · {remaining(l.date, l.end)}</span></div>}
            </div>
          )
        })}
      </div>

      <div className="card">
        <h3>보험</h3>
        {insurance.length === 0 && <div className="empty-small">보험이 없어요.</div>}
        {insurance.map((x, i) => (
          <div key={i} className="item-row">
            <span className="ellipsis">
              {x.name}
              <small>{many && <OwnerTag owner={x.owner} />}{[x.company, x.status, x.start && x.end ? `${x.start} ~ ${x.end}` : ''].filter(Boolean).join(' · ')}</small>
            </span>
            <span className="right"><b>{won(x.paid)}</b><small>총 납입</small></span>
          </div>
        ))}
        {insurance.length > 0 && (
          <div className="kv total"><span>총 납입금</span><b>{won(sumOf(insurance, x => x.paid))}원</b></div>
        )}
      </div>
    </>
  )
}
