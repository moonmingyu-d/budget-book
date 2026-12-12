/**
 * 브라우저용 'crypto' 대체품.
 * 엑셀 비밀번호 해제 라이브러리(officecrypto-tool)가 Node.js의 crypto 모듈을 쓰는데,
 * 브라우저에는 없어서 필요한 기능만 같은 모양으로 만들어 둔다. (vite.config.ts 에서 연결)
 */
import { cbc, ecb } from '@noble/ciphers/aes.js'
import { hmac } from '@noble/hashes/hmac.js'
import { md5, sha1 } from '@noble/hashes/legacy.js'
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js'
import { Buffer } from 'buffer'

const HASHES = { md5, sha1, sha256, sha384, sha512 } as const
type HashName = keyof typeof HASHES

function hashFn(name: string) {
  const fn = HASHES[name.toLowerCase().replace('-', '') as HashName]
  if (!fn) throw new Error(`지원하지 않는 해시: ${name}`)
  return fn
}

const toBytes = (d: Uint8Array | string) => (typeof d === 'string' ? Buffer.from(d, 'utf8') : d)

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export function createHash(name: string) {
  const fn = hashFn(name)
  const parts: Uint8Array[] = []
  const h = {
    update(d: Uint8Array | string) { parts.push(toBytes(d)); return h },
    digest() { return Buffer.from(fn(concat(parts))) },
  }
  return h
}

export function createHmac(name: string, key: Uint8Array) {
  const fn = hashFn(name)
  const parts: Uint8Array[] = []
  const h = {
    update(d: Uint8Array | string) { parts.push(toBytes(d)); return h },
    digest() { return Buffer.from(hmac(fn, key, concat(parts))) },
  }
  return h
}

/** 'aes-256-cbc', 'aes-128-ecb' 만 지원. 패딩 없이(setAutoPadding(false)) 쓰는 경우만. */
function makeCipher(encrypt: boolean, algorithm: string, key: Uint8Array, iv: Uint8Array | string) {
  const m = algorithm.toLowerCase().match(/^aes-(128|192|256)-(cbc|ecb)$/)
  if (!m) throw new Error(`지원하지 않는 암호 방식: ${algorithm}`)
  const opts = { disablePadding: true }
  const c = m[2] === 'cbc' ? cbc(key, toBytes(iv), opts) : ecb(key, opts)
  const parts: Uint8Array[] = []
  const obj = {
    setAutoPadding() { return obj },
    update(d: Uint8Array) { parts.push(d); return Buffer.alloc(0) },
    final() {
      const data = concat(parts)
      return Buffer.from(encrypt ? c.encrypt(data) : c.decrypt(data))
    },
  }
  return obj
}

export const createDecipheriv = (a: string, k: Uint8Array, iv: Uint8Array | string) => makeCipher(false, a, k, iv)
export const createCipheriv = (a: string, k: Uint8Array, iv: Uint8Array | string) => makeCipher(true, a, k, iv)
export const randomBytes = (n: number) => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n)))
export const getHashes = () => Object.keys(HASHES)

export default { createHash, createHmac, createDecipheriv, createCipheriv, randomBytes, getHashes }
