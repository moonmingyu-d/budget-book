import { onAuthStateChanged, type User } from 'firebase/auth'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { TxSheet } from './components/TxSheet'
import { fetchMonths, getLastImport, getMember, signIn, signOut, watchMemos } from './data'
import { auth, configured } from './firebase'
import { addMonths, monthLabel, todayString } from './lib/dates'
import { categoryChoices } from './lib/stats'
import type { Member, Memo, Tx } from './lib/types'
import { CalendarPage } from './pages/CalendarPage'
import { CategoryPage } from './pages/CategoryPage'
import { ListPage, type ListFilter } from './pages/ListPage'
import { SummaryPage } from './pages/SummaryPage'
import { UploadPage } from './pages/UploadPage'

type Tab = 'calendar' | 'summary' | 'category' | 'list' | 'upload'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'calendar', label: '달력', icon: '▦' },
  { id: 'summary', label: '요약', icon: '◎' },
  { id: 'category', label: '카테고리', icon: '▤' },
  { id: 'list', label: '내역', icon: '≡' },
  { id: 'upload', label: '업로드', icon: '⇪' },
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
  const [tab, setTab] = useState<Tab>('calendar')
  const [month, setMonth] = useState(todayString().slice(0, 7))
  const [cache, setCache] = useState<Map<string, Tx[]>>(new Map())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [memos, setMemos] = useState<Memo[]>([])
  const [openTx, setOpenTx] = useState<Tx | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [openCategory, setOpenCategory] = useState<string | null>(null)
  const [filter, setFilter] = useState<ListFilter>({ q: '', type: '', category: '' })
  const [reload, setReload] = useState(0)

  // 이번 달 내역이 아직 없으면 마지막으로 올린 달부터 보여준다
  useEffect(() => {
    getLastImport().then(l => {
      if (l?.to && l.to.slice(0, 7) < todayString().slice(0, 7)) setMonth(l.to.slice(0, 7))
    }).catch(() => {})
  }, [])

  // 최근 6개월치를 불러온다 (이미 불러온 달은 다시 안 부름)
  const windowMonths = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)), [month])
  useEffect(() => {
    const missing = windowMonths.filter(m => !cache.has(m))
    if (!missing.length) return
    let alive = true
    setLoading(true)
    setError('')
    fetchMonths(missing[0], missing[missing.length - 1])
      .then(txs => {
        if (!alive) return
        setCache(prev => {
          const next = new Map(prev)
          for (const m of missing) next.set(m, [])
          for (const t of txs) next.get(t.month)?.push(t)
          return next
        })
      })
      .catch(() => alive && setError('내역을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [windowMonths, cache, reload])

  // 이번 달 메모는 실시간으로 (상대방이 쓴 메모가 바로 보이게)
  useEffect(() => watchMemos(month, setMemos, () => setError('메모를 불러오지 못했어요.')), [month])

  const monthTxs = cache.get(month) ?? []
  const windowTxs = useMemo(() => windowMonths.flatMap(m => cache.get(m) ?? []), [windowMonths, cache])
  const openMemos = useMemo(() => (openTx ? memos.filter(m => m.txId === openTx.id) : []), [openTx, memos])
  const choices = useMemo(() => (openTx ? categoryChoices(windowTxs, openTx.type) : []), [openTx, windowTxs])

  // 카테고리 변경·삭제 후 화면에 바로 반영 (다시 불러오지 않고 들고 있는 목록만 고침)
  const replaceTx = useCallback((tx: Tx) => {
    setCache(prev => {
      const next = new Map(prev)
      const list = next.get(tx.month)
      if (list) next.set(tx.month, list.map(t => (t.id === tx.id ? tx : t)))
      return next
    })
    setOpenTx(tx)
  }, [])
  const removeTx = useCallback((id: string) => {
    setCache(prev => {
      const next = new Map(prev)
      for (const [m, list] of next) if (list.some(t => t.id === id)) next.set(m, list.filter(t => t.id !== id))
      return next
    })
    setOpenTx(null)
  }, [])

  const changeMonth = (n: number) => { setMonth(m => addMonths(m, n)); setSelectedDay(null); setOpenCategory(null) }
  const onImported = useCallback((lastDate: string) => {
    setCache(new Map())
    setReload(r => r + 1)
    setMonth(lastDate.slice(0, 7))
    setSelectedDay(null)
    setTab('calendar')
  }, [])

  const title = TABS.find(t => t.id === tab)!.label
  const empty = !loading && cache.has(month) && monthTxs.length === 0 && tab !== 'upload'

  return (
    <div className="app">
      <header className="top">
        <div className="t">
          <span>{tab === 'calendar' ? '우리집 가계부' : tab === 'upload' ? '엑셀 올리기' : title}</span>
          {tab !== 'upload' && (
            <span className="month">
              <button aria-label="이전 달" onClick={() => changeMonth(-1)}>‹</button>
              {monthLabel(month)}
              <button aria-label="다음 달" onClick={() => changeMonth(1)}>›</button>
            </span>
          )}
          {tab === 'upload' && <button className="link" onClick={signOut}>로그아웃</button>}
        </div>
      </header>

      <main className="body">
        {error && <div className="error card">{error}</div>}
        {loading && !cache.has(month) && <div className="empty">불러오는 중…</div>}
        {empty && (
          <div className="empty">
            {monthLabel(month)} 내역이 없어요.
            <br /><button className="link" onClick={() => setTab('upload')}>뱅크샐러드 엑셀 올리기 ›</button>
          </div>
        )}
        {!empty && cache.has(month) && (
          <>
            {tab === 'calendar' && <CalendarPage month={month} txs={monthTxs} memos={memos} me={me} selected={selectedDay} onSelect={setSelectedDay} onOpen={setOpenTx} />}
            {tab === 'summary' && <SummaryPage month={month} windowTxs={windowTxs} onCategory={c => { setOpenCategory(c); setTab('category') }} />}
            {tab === 'category' && <CategoryPage txs={monthTxs} open={openCategory} onToggle={setOpenCategory} onShowList={c => { setFilter({ q: '', type: '지출', category: c }); setTab('list') }} />}
            {tab === 'list' && <ListPage txs={monthTxs} memos={memos} me={me} filter={filter} onFilter={setFilter} onOpen={setOpenTx} />}
          </>
        )}
        {tab === 'upload' && <UploadPage me={me} onImported={onImported} />}
      </main>

      <nav className="tabs">
        {TABS.map(t => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <i>{t.icon}</i>{t.label}
          </button>
        ))}
      </nav>

      {openTx && <TxSheet tx={openTx} memos={openMemos} me={me} choices={choices} onClose={() => setOpenTx(null)} onChanged={replaceTx} onDeleted={removeTx} />}
    </div>
  )
}
