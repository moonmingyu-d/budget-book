import { LEDGER_SHEET, LedgerFormatError, parseLedger, type ParseResult } from './banksalad'
import { STATUS_SHEET, parseStatus, type StatusResult } from './status'

export class PasswordRequiredError extends Error {}
export class WrongPasswordError extends Error {}

type ReadSheet = (input: Uint8Array, sheet: string) => Promise<unknown[][]>

/** 일반 xlsx(zip)는 'PK'로 시작, 비밀번호가 걸린 파일은 OLE(D0 CF 11 E0)로 시작한다. */
export function isEncrypted(bytes: Uint8Array): boolean {
  return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
}

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b

async function decrypt(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  // 비밀번호가 걸린 파일일 때만 불러온다 (용량이 커서)
  const { Buffer } = await import('buffer')
  const g = globalThis as { Buffer?: unknown }
  if (!g.Buffer) g.Buffer = Buffer
  const officeCrypto = (await import('officecrypto-tool')).default
  try {
    const out: Uint8Array = await officeCrypto.decrypt(Buffer.from(bytes), { password })
    if (!isZip(out)) throw new Error('not zip')
    return new Uint8Array(out)
  } catch (e) {
    console.warn('decrypt failed:', (e as Error)?.message)
    throw new WrongPasswordError('비밀번호가 맞지 않아요.')
  }
}

/** 비밀번호가 걸려 있으면 풀고, xlsx 가 맞는지 확인한다 */
async function open(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (isEncrypted(bytes)) {
    if (!password) throw new PasswordRequiredError('이 파일은 비밀번호가 걸려 있어요.')
    return decrypt(bytes, password)
  }
  if (!isZip(bytes)) throw new LedgerFormatError('엑셀(.xlsx) 파일이 아니에요.')
  return bytes
}

async function ledgerOf(bytes: Uint8Array, readSheet: ReadSheet, owner?: string): Promise<ParseResult> {
  let rows: unknown[][]
  try {
    rows = await readSheet(bytes, LEDGER_SHEET)
  } catch {
    throw new LedgerFormatError(`'${LEDGER_SHEET}' 시트를 찾지 못했어요. 뱅크샐러드에서 내보낸 파일이 맞는지 확인해 주세요.`)
  }
  return parseLedger(rows as Parameters<typeof parseLedger>[0], owner)
}

/** 엑셀 파일에서 '가계부 내역' 시트만 읽는다. */
export async function readLedger(bytes: Uint8Array, password: string, readSheet: ReadSheet): Promise<ParseResult> {
  return ledgerOf(await open(bytes, password), readSheet)
}

export interface WorkbookResult {
  ledger: ParseResult
  /** '뱅샐현황' 시트. 시트가 없거나 모양을 못 알아보면 data 가 null (가계부 내역은 그대로 저장 가능) */
  status: StatusResult
}

/**
 * '가계부 내역'과 '뱅샐현황'을 함께 읽는다. owner = 올린 사람 이메일 (내역 고유 번호에 섞음)
 * '뱅샐현황'에서는 재무·보험·투자·대출과 신용점수만 꺼낸다 (이름·이메일·현금흐름표는 읽지 않음).
 */
export async function readWorkbook(bytes: Uint8Array, password: string, readSheet: ReadSheet, owner?: string): Promise<WorkbookResult> {
  const plain = await open(bytes, password)
  const ledger = await ledgerOf(plain, readSheet, owner)
  let rows: unknown[][]
  try {
    rows = await readSheet(plain, STATUS_SHEET)
  } catch {
    return { ledger, status: { data: null, warnings: [`'${STATUS_SHEET}' 시트가 없어서 자산 정보는 저장하지 않아요.`] } }
  }
  return { ledger, status: parseStatus(rows as Parameters<typeof parseStatus>[0]) }
}
