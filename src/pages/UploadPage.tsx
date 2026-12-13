import { useEffect, useRef, useState } from 'react'
import { useOwners } from '../components/Owners'
import { applyImport, applyOwnerMigration, fetchDateRange, findOwnerMigration, getLastImport, memosOf, saveSnapshot, type LastImport, type OwnerMigration } from '../data'
import { LedgerFormatError } from '../lib/banksalad'
import { dayLabel } from '../lib/dates'
import { planImport, type ImportPlan } from '../lib/diff'
import { manwon, signed } from '../lib/format'
import type { StatusResult } from '../lib/status'
import type { Member, Tx } from '../lib/types'
import { PasswordRequiredError, WrongPasswordError, isEncrypted, readWorkbook } from '../lib/xlsxFile'

// 엑셀 읽기 도구는 업로드할 때만 불러온다 (첫 화면을 빠르게)
const read = async (b: Uint8Array, sheet: string) =>
  (await import('read-excel-file/browser')).readSheet(b, sheet) as Promise<unknown[][]>

type Step =
  | { kind: 'idle' }
  | { kind: 'password'; bytes: Uint8Array; name: string; wrong?: boolean }
  | { kind: 'reading'; name: string }
  | { kind: 'preview'; name: string; plan: ImportPlan; skipped: number; removedMemoCount: number; sameAsOther: number; status: StatusResult; txs: Tx[]; existing: Tx[]; mig: OwnerMigration | null; migOwner: string }
  | { kind: 'saving'; done: number; total: number }
  | { kind: 'done'; plan: ImportPlan; assetDate: string | null }
  | { kind: 'error'; message: string }

export function UploadPage({ me, onImported }: { me: Member; onImported: (lastDate: string, go: 'calendar' | 'asset') => void }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [password, setPassword] = useState('')
  const [last, setLast] = useState<LastImport | null>(null)
  const [showRemoved, setShowRemoved] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const { members } = useOwners()

  useEffect(() => { getLastImport().then(setLast).catch(() => {}) }, [step.kind === 'done'])

  function reset() {
    setStep({ kind: 'idle' })
    setPassword('')
    setShowRemoved(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function onFile(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isEncrypted(bytes)) setStep({ kind: 'password', bytes, name: file.name })
    else await parse(bytes, '', file.name)
  }

  async function parse(bytes: Uint8Array, pw: string, name: string) {
    setStep({ kind: 'reading', name })
    try {
      const { ledger: { txs, skipped }, status } = await readWorkbook(bytes, pw, read, me.email)
      if (txs.length === 0) throw new LedgerFormatError('가계부 내역이 비어 있어요.')
      const dates = txs.map(t => t.date).sort()
      const [existing, mig] = await Promise.all([fetchDateRange(dates[0], dates[dates.length - 1]), findOwnerMigration(members)])
      const migOwner = mig?.guess ?? me.email
      const { plan, removedMemoCount, sameAsOther } = await makePlan(existing, txs, mig ? migOwner : null)
      setStep({ kind: 'preview', name, plan, skipped: skipped.length, removedMemoCount, sameAsOther, status, txs, existing, mig, migOwner })
    } catch (e) {
      if (e instanceof WrongPasswordError || e instanceof PasswordRequiredError) setStep({ kind: 'password', bytes, name, wrong: e instanceof WrongPasswordError })
      else if (e instanceof LedgerFormatError) setStep({ kind: 'error', message: e.message })
      else setStep({ kind: 'error', message: '파일을 처리하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' })
    } finally {
      setPassword('')
    }
  }

  /**
   * 내 내역끼리만 비교한다 (상대방 내역은 '삭제 예정'에 들어가지 않게).
   * legacyOwner: 아직 '누구 것' 표시가 없는 예전 내역의 주인
   */
  async function makePlan(existing: Tx[], txs: Tx[], legacyOwner: string | null) {
    const mine = existing.filter(t => (t.owner ?? legacyOwner) === me.email)
    const plan = planImport(mine, txs)
    const removedMemoCount = plan.removed.length ? (await memosOf(plan.removed.map(t => t.id))).length : 0
    // 상대방 파일을 잘못 올렸는지: 날짜·시간·금액·결제수단이 상대방 내역과 똑같은 게 많으면 알려준다
    const key = (t: Tx) => `${t.date}|${t.time}|${t.amount}|${t.payment}`
    const others = new Set(existing.filter(t => (t.owner ?? legacyOwner) !== me.email).map(key))
    const same = txs.filter(t => others.has(key(t))).length
    return { plan, removedMemoCount, sameAsOther: same >= 3 && same * 2 >= txs.length ? same : 0 }
  }

  async function changeMigOwner(owner: string) {
    if (step.kind !== 'preview') return
    const next = await makePlan(step.existing, step.txs, owner)
    setStep({ ...step, ...next, migOwner: owner })
  }

  async function save(plan: ImportPlan, status: StatusResult, mig: OwnerMigration | null, migOwner: string) {
    setStep({ kind: 'saving', done: 0, total: 1 })
    try {
      if (mig) await applyOwnerMigration(mig, migOwner)
      if (changes(plan) > 0) await applyImport(plan, me, (done, total) => setStep({ kind: 'saving', done, total }))
      const assetDate = status.data ? await saveSnapshot(status.data, me) : null
      setStep({ kind: 'done', plan, assetDate })
    } catch {
      setStep({ kind: 'error', message: '저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요. (같은 파일을 다시 올려도 중복되지 않아요)' })
    }
  }

  const changes = (p: ImportPlan) => p.added.length + p.updated.length + p.removed.length

  return (
    <>
      {(step.kind === 'idle' || step.kind === 'error') && (
        <label className="drop">
          📄<b>뱅크샐러드 엑셀 선택</b>메일로 받은 .xlsx 파일
          <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden
            onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      )}
      {step.kind === 'error' && <div className="error card">{step.message}</div>}

      {step.kind === 'password' && (
        <form className="card" onSubmit={e => { e.preventDefault(); parse(step.bytes, password, step.name) }}>
          <div className="file">📄 {step.name}</div>
          <h3 style={{ marginTop: 12 }}>엑셀 비밀번호</h3>
          <input className="input" type="password" autoFocus placeholder="뱅크샐러드에서 정한 비밀번호" value={password} onChange={e => setPassword(e.target.value)} />
          {step.wrong && <div className="error">비밀번호가 맞지 않아요.</div>}
          <button className="btn" disabled={!password}>열기</button>
          <button type="button" className="btn ghost" onClick={reset}>취소</button>
        </form>
      )}

      {step.kind === 'reading' && <div className="card center">📄 {step.name}<br />읽는 중…</div>}

      {step.kind === 'preview' && (
        <>
          <div className="file">📄 {step.name}</div>
          <div className="card" style={{ marginTop: 10 }}>
            <h3>미리보기 · {step.plan.range.from} ~ {step.plan.range.to}</h3>
            {step.sameAsOther > 0 && <div className="error">⚠️ 상대방 내역과 똑같은 내역이 {step.sameAsOther}건이에요. 혹시 상대방의 엑셀을 올린 건 아닌지 확인해 주세요. 내 파일이 아니면 '취소'를 눌러 주세요.</div>}
            {members.length > 1 && <div className="note" style={{ marginTop: -4 }}><b>{me.name}</b> 님의 뱅크샐러드 파일로 저장해요. 바뀐 내역·삭제 예정은 {me.name} 님 내역끼리만 비교해요.</div>}
            <div className="stat"><span>새 내역</span><b className="acc">{step.plan.added.length}건</b></div>
            <div className="stat"><span>바뀐 내역 (카테고리·내용·뱅샐 메모)</span><b>{step.plan.updated.length}건</b></div>
            <div className="stat">
              <span>삭제 예정 (뱅크샐러드에서 지운 내역)</span>
              <b className={step.plan.removed.length ? 'out' : ''}>{step.plan.removed.length}건</b>
            </div>
            <div className="stat"><span>이미 있는 내역 (그대로)</span><b>{step.plan.unchanged}건</b></div>
            {step.plan.removed.length > 0 && (
              <>
                <button className="link" onClick={() => setShowRemoved(!showRemoved)}>{showRemoved ? '삭제 예정 접기' : '삭제 예정 내역 보기'}</button>
                {showRemoved && step.plan.removed.map((t: Tx) => (
                  <div key={t.id} className="sub-row"><span className="ellipsis">{dayLabel(t.date)} {t.content}</span><span className="a">{signed(t.amount)}</span></div>
                ))}
                {step.removedMemoCount > 0 && <div className="error">삭제 예정 내역에 앱 메모 {step.removedMemoCount}개가 달려 있어요. 함께 지워집니다.</div>}
              </>
            )}
            {step.skipped > 0 && <div className="note">읽지 못한 줄 {step.skipped}개는 건너뛰었어요.</div>}
          </div>
          <AssetPreview status={step.status} who={members.length > 1 ? me.name : ''} />
          {step.mig && (step.mig.txs.length > 0 || step.mig.snapshots.length > 0) && (
            <div className="card">
              <h3>처음 한 번만: 예전 기록 주인 표시</h3>
              <div className="note" style={{ margin: 0 }}>
                두 사람이 각자 올리기 전에 저장된 가계부 내역 {step.mig.txs.length}건과 자산 기록 {step.mig.snapshots.length}건을 아래 사람 것으로 표시해요.
              </div>
              <select className="input" value={step.migOwner} onChange={e => changeMigOwner(e.target.value)} aria-label="예전 기록 주인">
                {members.map(m => <option key={m.email} value={m.email}>{m.name}</option>)}
              </select>
              {!step.mig.guess && <div className="error">누가 올렸던 기록인지 알 수 없어요. 맞는 사람을 골라 주세요.</div>}
            </div>
          )}
          {changes(step.plan) > 0 || step.status.data
            ? <button className="btn" onClick={() => save(step.plan, step.status, step.mig, step.migOwner)}>
                {[step.plan.added.length && `${step.plan.added.length}건 추가`, step.plan.updated.length && `${step.plan.updated.length}건 수정`, step.plan.removed.length && `${step.plan.removed.length}건 삭제`, step.status.data && (changes(step.plan) ? '자산 저장' : '자산 현황 저장')].filter(Boolean).join(' · ')}
              </button>
            : <div className="card center">바뀐 내용이 없어요. 이미 최신 상태예요.</div>}
          {changes(step.plan) === 0 && step.status.data && <div className="note center">가계부 내역은 바뀐 내용이 없어요. 자산 현황만 저장해요.</div>}
          <button className="btn ghost" onClick={reset}>취소</button>
        </>
      )}

      {step.kind === 'saving' && <div className="card center">저장 중… {Math.round((step.done / step.total) * 100)}%</div>}

      {step.kind === 'done' && (
        <div className="card center">
          ✅ 저장했어요<br />
          <small>가계부 추가 {step.plan.added.length} · 수정 {step.plan.updated.length} · 삭제 {step.plan.removed.length}</small>
          {step.assetDate && <><br /><small>자산 현황: {step.assetDate} 기준으로 기록</small></>}
          <button className="btn" onClick={() => { onImported(step.plan.range.to, 'calendar'); reset() }}>달력에서 보기</button>
          {step.assetDate && <button className="btn ghost" onClick={() => { onImported(step.plan.range.to, 'asset'); reset() }}>자산 보기</button>}
        </div>
      )}

      <div className="note">
        파일은 이 폰 안에서만 열어요. '가계부 내역'의 거래 내역과 '뱅샐현황'의 재무·보험·투자·대출 현황, 신용점수만 저장해요. 이름·이메일 같은 고객정보와 현금흐름표, 비밀번호·원본 파일은 저장하지 않아요.
        {last && <><br />마지막 업로드: {new Date(last.at).toLocaleDateString('ko-KR')} · {last.byName} · {last.from} ~ {last.to}</>}
      </div>
    </>
  )
}

/** '뱅샐현황'에서 읽은 내용. 처음 올릴 때 엑셀과 숫자가 같은지 확인하는 용도. */
function AssetPreview({ status, who }: { status: StatusResult; who: string }) {
  const d = status.data
  return (
    <div className="card asset-preview">
      <h3>{who ? `${who} 님 ` : ''}자산 현황 ('뱅샐현황' 시트)</h3>
      {d && (
        <>
          <div className="stat"><span>순자산</span><b>{manwon(d.netWorth)}원</b></div>
          <div className="stat"><span>총자산 · 항목 {d.assets.length}개</span><b>{manwon(d.totalAssets)}</b></div>
          <div className="stat"><span>총부채 · 항목 {d.debts.length}개</span><b>{manwon(d.totalDebts)}</b></div>
          <div className="stat"><span>투자 {d.investments.length}개 · 평가금액</span><b>{manwon(d.investments.reduce((t, x) => t + x.value, 0))}</b></div>
          <div className="stat"><span>대출 {d.loans.length}개 · 남은 금액</span><b>{manwon(d.loans.reduce((t, x) => t + x.balance, 0))}</b></div>
          <div className="stat"><span>보험</span><b>{d.insurance.length}개</b></div>
          <div className="stat"><span>신용점수</span><b>{d.creditScore ?? '없음'}</b></div>
        </>
      )}
      {status.warnings.map(w => <div key={w} className="error">{w}</div>)}
      {d && <div className="note">엑셀의 '뱅샐현황'과 숫자가 같은지 한 번 확인해 주세요. 오늘 날짜 기준으로 기록되고, 같은 날 다시 올리면 덮어써요.</div>}
    </div>
  )
}
