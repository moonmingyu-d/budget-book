import * as node from 'node:crypto'
import { describe, expect, it } from 'vitest'
import * as shim from './nodeCryptoShim'

describe('브라우저용 crypto 대체품이 Node.js와 같은 결과를 내는지', () => {
  const data = Buffer.from('우리집 가계부 test 1234')
  it.each(['md5', 'sha1', 'sha256', 'sha384', 'sha512'])('해시 %s', alg => {
    expect(shim.createHash(alg).update(data).update('x').digest().toString('hex'))
      .toBe(node.createHash(alg).update(data).update('x').digest().toString('hex'))
  })
  it.each([['aes-256-cbc', 32, 16], ['aes-128-cbc', 16, 16], ['aes-128-ecb', 16, 0]])('복호화 %s', (alg, kl, ivl) => {
    const key = node.randomBytes(kl as number)
    const iv = ivl ? node.randomBytes(ivl as number) : Buffer.alloc(0)
    const plain = node.randomBytes(64)
    const enc = node.createCipheriv(alg as string, key, ivl ? iv : null).setAutoPadding(false)
    const cipherText = Buffer.concat([enc.update(plain), enc.final()])
    const dec = shim.createDecipheriv(alg as string, key, iv).setAutoPadding()
    const out = Buffer.concat([dec.update(cipherText), dec.final()])
    expect(Buffer.from(out).equals(plain)).toBe(true)
  })
})
