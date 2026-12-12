import { LEDGER_SHEET, LedgerFormatError, parseLedger, type ParseResult } from './banksalad'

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

/**
 * 엑셀 파일에서 '가계부 내역' 시트만 읽는다.
 * '뱅샐현황' 시트(고객정보·재무·보험·투자·대출)는 읽지 않는다.
 */
export async function readLedger(bytes: Uint8Array, password: string, readSheet: ReadSheet): Promise<ParseResult> {
  if (isEncrypted(bytes)) {
    if (!password) throw new PasswordRequiredError('이 파일은 비밀번호가 걸려 있어요.')
    bytes = await decrypt(bytes, password)
  } else if (!isZip(bytes)) {
    throw new LedgerFormatError('엑셀(.xlsx) 파일이 아니에요.')
  }
  let rows: unknown[][]
  try {
    rows = await readSheet(bytes, LEDGER_SHEET)
  } catch {
    throw new LedgerFormatError(`'${LEDGER_SHEET}' 시트를 찾지 못했어요. 뱅크샐러드에서 내보낸 파일이 맞는지 확인해 주세요.`)
  }
  return parseLedger(rows as Parameters<typeof parseLedger>[0])
}
