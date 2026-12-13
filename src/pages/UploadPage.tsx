import { useEffect, useRef, useState } from 'react'
import { applyImport, fetchDateRange, getLastImport, memosOf, saveSnapshot, type LastImport } from '../data'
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
  | { kind: 'preview'; name: string; plan: ImportPlan; skipped: number; removedMemoCount: number; status: StatusResult }
  | { kind: 'saving'; done: number; total: number }
  | { kind: 'done'; plan: ImportPlan; assetDate: string | null }
  | { kind: 'error'; message: string }

export function UploadPage({ me, onImported }: { me: Member; onImported: (lastDate: string, go: 'calendar' | 'asset') => void }) {
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [password, setPassword] = useState('')
  const [last, setLast] = useState<LastImport | null>(null)
  const [showRemoved, setShowRemoved] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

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
      const { ledger: { txs, skipped }, status } = await readWorkbook(bytes, pw, read)
      if (txs.length === 0) throw new LedgerFormatError('가계부 내역이 비어 있어요.')
      const dates = txs.map(t => t.date).sort()
      const existing = await fetchDateRange(dates[0], dates[dates.length - 1])
      const plan = planImport(existing, txs)
      const removedMemoCount = plan.removed.length ? (await memosOf(plan.removed.map(t => t.id))).length : 0
      setStep({ kind: 'preview', name, plan, skipped: skipped.length, removedMemoCount, status })
    } catch (e) {
      if (e instanceof WrongPasswordError || e instanceof PasswordRequiredError) setStep({ kind: 'password', bytes, name, wrong: e instanceof WrongPasswordError })
      else if (e instanceof LedgerFormatError) setStep({ kind: 'error', message: e.message })
      else setStep({ kind: 'error', message: '파일을 처리하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.' })
    } finally {
      setPassword('')
    }
  }

  async function save(plan: ImportPlan, status: StatusResult) {
    setStep({ kind: 'saving', done: 0, total: 1 })
    try {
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
          <AssetPreview status={step.status} />
          {changes(step.plan) > 0 || step.status.data
            ? <button className="btn" onClick={() => save(step.plan, step.status)}>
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
function AssetPreview({ status }: { status: StatusResult }) {
  const d = status.data
  return (
    <div className="card asset-preview">
      <h3>자산 현황 ('뱅샐현황' 시트)</h3>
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
