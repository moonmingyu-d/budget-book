import { onAuthStateChanged, type User } from 'firebase/auth'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TxSheet } from './components/TxSheet'
import { Icon, type IconName } from './components/Icon'
import { getLastImport, getMember, listMembers, signIn, signOut, watchMemos, watchMonth } from './data'
import { OwnersContext, type Owners } from './components/Owners'
import { auth, configured } from './firebase'
import { addMonths, monthLabel, todayString } from './lib/dates'
import { categoryChoices } from './lib/stats'
import type { Member, Memo, Tx } from './lib/types'
import { AssetPage } from './pages/AssetPage'
import { CalendarPage } from './pages/CalendarPage'
import { CategoryPage } from './pages/CategoryPage'
import { ListPage, type ListFilter } from './pages/ListPage'
import { SummaryPage } from './pages/SummaryPage'
import { UploadPage } from './pages/UploadPage'

type Tab = 'calendar' | 'summary' | 'category' | 'list' | 'asset' | 'upload'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'calendar', label: '달력', icon: 'calendar' },
  { id: 'summary', label: '요약', icon: 'summary' },
  { id: 'category', label: '카테고리', icon: 'category' },
  { id: 'list', label: '내역', icon: 'list' },
  { id: 'asset', label: '자산', icon: 'asset' },
  { id: 'upload', label: '업로드', icon: 'upload' },
]

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [member, setMember] = useState<Member | null | undefined>(undefined)

  useEffect(() => onAuthStateChanged(auth, async u => {
    setUser(u)
    setMember(undefined)
    if (u) setMember(await getMember(u))
  }), [])

  if (!configured) return <Center><h2>설정이 필요해요</h2><p>.env.local 파일에 Firebase 설정을 넣어 주세요. (README 참고)</p></Center>
  if (user === undefined || (user && member === undefined)) return <Center>불러오는 중…</Center>
  if (!user) return <Login />
  if (!member) return (
    <Center>
      <h2>등록되지 않은 계정이에요</h2>
      <p>{user.email}<br />이 계정은 아직 가계부 멤버로 등록되지 않았어요.<br />Firebase 콘솔에서 members 에 이 이메일을 추가해 주세요.</p>
      <button className="btn ghost" onClick={signOut}>다른 계정으로 로그인</button>
    </Center>
  )
  return <Main me={member} />
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="center-page">{children}</div>
}

function Login() {
  const [error, setError] = useState('')
  return (
    <Center>
      <div className="logo">₩</div>
      <h2>우리집 가계부</h2>
      <p>등록된 구글 계정으로 로그인해 주세요.</p>
      <button className="btn" onClick={() => signIn().catch(() => setError('로그인하지 못했어요. 다시 시도해 주세요.'))}>Google 계정으로 로그인</button>
      {error && <div className="error">{error}</div>}
    </Center>
  )
}

function Main({ me }: { me: Member }) {
  const thisMonth = todayString().slice(0, 7)
  const [tab, setTab] = useState<Tab>('calendar')
  const [month, setMonth] = useState(thisMonth)
  /** 달별 내역 (실시간). 한 번 본 달은 계속 지켜봐서 다시 불러오지 않는다. */
  const [live, setLive] = useState<Map<string, Tx[]>>(new Map())
  const subs = useRef(new Map<string, () => void>())
  const [error, setError] = useState('')
  const [memos, setMemos] = useState<Memo[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [openCategory, setOpenCategory] = useState<string | null>(null)
  const [filter, setFilter] = useState<ListFilter>({ q: '', type: '', category: '' })
  const [members, setMembers] = useState<Member[]>([me])
  const [lastBy, setLastBy] = useState<string | null>(null)
  /** 가계부를 누구 것만 볼지 ('' = 둘 다) */
  const [who, setWho] = useState('')

  // 이번 달 내역이 아직 없으면 마지막으로 올린 달부터 보여준다
  useEffect(() => {
    getLastImport().then(l => {
      setLastBy(l?.byName ?? null)
      if (l?.to && l.to.slice(0, 7) < thisMonth) setMonth(l.to.slice(0, 7))
    }).catch(() => {})
  }, [thisMonth])
  useEffect(() => { listMembers().then(setMembers).catch(() => {}) }, [])
  const owners = useMemo<Owners>(() => ({ members, me, legacy: members.find(m => m.name === lastBy)?.email ?? null }), [members, me, lastBy])
  /** owner 가 없는 예전 내역은 마지막으로 올린 사람 것으로 본다 */
  const ownerOf = (t: Tx) => t.owner ?? owners.legacy ?? ''

  // 최근 6개월치를 실시간으로 지켜본다 (요약 화면의 월별 추이용)
  const windowMonths = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)), [month])
  useEffect(() => {
    for (const m of windowMonths) {
      if (subs.current.has(m)) continue
      subs.current.set(m, watchMonth(
        m,
        txs => setLive(prev => new Map(prev).set(m, txs)),
        () => setError('내역을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'),
      ))
    }
  }, [windowMonths])
  useEffect(() => () => { subs.current.forEach(unsub => unsub()); subs.current.clear() }, [])

  // 이번 달 메모도 실시간으로 (상대방이 쓴 메모가 바로 보이게)
  useEffect(() => watchMemos(month, setMemos, () => setError('메모를 불러오지 못했어요.')), [month])

  const loaded = live.has(month)
  const monthTxs = useMemo(() => (live.get(month) ?? []).filter(t => !who || ownerOf(t) === who), [live, month, who, owners])
  const windowTxs = useMemo(() => windowMonths.flatMap(m => live.get(m) ?? []).filter(t => !who || ownerOf(t) === who), [windowMonths, live, who, owners])

  // 열려 있는 내역은 실시간 목록에서 찾는다 → 상대방이 지우면 창이 저절로 닫힌다
  const openTx = useMemo(() => {
    if (!openId) return null
    for (const list of live.values()) {
      const t = list.find(x => x.id === openId)
      if (t) return t
    }
    return null
  }, [openId, live])
  const openMemos = useMemo(() => (openTx ? memos.filter(m => m.txId === openTx.id) : []), [openTx, memos])
  const choices = useMemo(() => (openTx ? categoryChoices(windowTxs, openTx.type) : []), [openTx, windowTxs])

  const goMonth = (m: string) => { setMonth(m); setSelectedDay(null); setOpenCategory(null) }
  const changeMonth = (n: number) => goMonth(addMonths(month, n))
  const onImported = (lastDate: string, go: 'calendar' | 'asset') => { goMonth(lastDate.slice(0, 7)); setTab(go) }
  /** 달을 고르는 화면이 아닌 탭 (자산은 '기준일' 하나만 있음) */
  const noMonth = tab === 'upload' || tab === 'asset'

  const title = TABS.find(t => t.id === tab)!.label
  // 달력은 내역이 없는 달에도 그대로 보여준다 (밀어서 다른 달로 갈 수 있게)
  const empty = loaded && monthTxs.length === 0 && !noMonth && tab !== 'calendar'

  const showWho = owners.members.length > 1 && !noMonth
  return (
    <OwnersContext.Provider value={owners}>
    <div className="app">
      <header className="top">
        <div className="t">
          <span className="title">{tab === 'calendar' ? '우리집 가계부' : tab === 'upload' ? '엑셀 올리기' : title}</span>
          {!noMonth && (
            <span className="month">
              {month !== thisMonth && <button className="today" onClick={() => goMonth(thisMonth)}>이번 달</button>}
              <button className="arrow" aria-label="이전 달" onClick={() => changeMonth(-1)}>‹</button>
              {monthLabel(month)}
              <button className="arrow" aria-label="다음 달" onClick={() => changeMonth(1)}>›</button>
            </span>
          )}
          {tab === 'upload' && <button className="link" onClick={signOut}>로그아웃</button>}
        </div>
      </header>

      <main className="body">
        {error && <div className="error card">{error}</div>}
        {showWho && (
          <div className="chips who-filter" role="group" aria-label="누구 내역">
            {[{ email: '', name: '둘 다' }, ...owners.members].map(m => (
              <button key={m.email || 'all'} className={who === m.email ? 'chip on' : 'chip'} onClick={() => setWho(m.email)}>{m.name}</button>
            ))}
          </div>
        )}
        {!loaded && !noMonth && tab !== 'calendar' && <div className="empty">불러오는 중…</div>}
        {empty && (
          <div className="empty">
            {monthLabel(month)} 내역이 없어요.
            <br /><button className="link" onClick={() => setTab('upload')}>뱅크샐러드 엑셀 올리기 ›</button>
          </div>
        )}
        {tab === 'calendar' && <CalendarPage month={month} txs={monthTxs} loading={!loaded} memos={memos} me={me} selected={selectedDay} onSelect={setSelectedDay} onOpen={t => setOpenId(t.id)} onSwipe={changeMonth} onUpload={() => setTab('upload')} />}
        {!empty && loaded && (
          <>
            {tab === 'summary' && <SummaryPage month={month} windowTxs={windowTxs} onCategory={c => { setOpenCategory(c); setTab('category') }} />}
            {tab === 'category' && <CategoryPage txs={monthTxs} open={openCategory} onToggle={setOpenCategory} onShowList={c => { setFilter({ q: '', type: '지출', category: c }); setTab('list') }} />}
            {tab === 'list' && <ListPage txs={monthTxs} memos={memos} me={me} filter={filter} onFilter={setFilter} onOpen={t => setOpenId(t.id)} />}
          </>
        )}
        {tab === 'asset' && <AssetPage onUpload={() => setTab('upload')} />}
        {tab === 'upload' && <UploadPage me={me} onImported={onImported} />}
      </main>

      <nav className="tabs">
        {TABS.map(t => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} />{t.label}
          </button>
        ))}
      </nav>

      {openTx && <TxSheet tx={openTx} memos={openMemos} me={me} choices={choices} onClose={() => setOpenId(null)} />}
    </div>
    </OwnersContext.Provider>
  )
}
