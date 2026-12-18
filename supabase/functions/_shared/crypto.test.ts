// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decryptToken, encryptToken, importTokenKey, timingSafeEqual } from './crypto.ts'

const KEY_A = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)))
const KEY_B = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)))

describe('importTokenKey', () => {
  it('fails fast when the key is missing', async () => {
    await expect(importTokenKey(undefined)).rejects.toThrow('TOKEN_ENCRYPTION_KEY is missing')
    await expect(importTokenKey('')).rejects.toThrow('TOKEN_ENCRYPTION_KEY is missing')
  })

  it('fails fast when the key is not base64', async () => {
    await expect(importTokenKey('not base64 !!')).rejects.toThrow('TOKEN_ENCRYPTION_KEY must be base64')
  })

  it('fails fast when the key is not 32 bytes', async () => {
    await expect(importTokenKey(btoa('short'))).rejects.toThrow('TOKEN_ENCRYPTION_KEY must decode to 32 bytes (got 5)')
  })
})

describe('encryptToken / decryptToken', () => {
  it('round-trips a token', async () => {
    const key = await importTokenKey(KEY_A)
    const sealed = await encryptToken(key, 'd842c1fc25f241e5ae440d09756448a9')
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(sealed).not.toContain('d842c1fc')
    await expect(decryptToken(key, sealed)).resolves.toBe('d842c1fc25f241e5ae440d09756448a9')
  })

  it('uses a random IV, so the same token encrypts differently each time', async () => {
    const key = await importTokenKey(KEY_A)
    const a = await encryptToken(key, 'same-token')
    const b = await encryptToken(key, 'same-token')
    expect(a).not.toBe(b)
    expect(a.split('.')[1]).not.toBe(b.split('.')[1])
  })

  it('detects tampering with the ciphertext', async () => {
    const key = await importTokenKey(KEY_A)
    const sealed = await encryptToken(key, 'secret-token')
    const [version, iv, ct] = sealed.split('.') as [string, string, string]
    const flipped = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1)
    await expect(decryptToken(key, `${version}.${iv}.${flipped}`)).rejects.toThrow('token decryption failed')
  })

  it('rejects a payload encrypted with another key', async () => {
    const keyA = await importTokenKey(KEY_A)
    const keyB = await importTokenKey(KEY_B)
    const sealed = await encryptToken(keyA, 'secret-token')
    await expect(decryptToken(keyB, sealed)).rejects.toThrow('token decryption failed')
  })

  it('binds the ciphertext to its associated data', async () => {
    const key = await importTokenKey(KEY_A)
    const sealed = await encryptToken(key, 'secret-token', 'connection_secrets:1')
    await expect(decryptToken(key, sealed, 'connection_secrets:1')).resolves.toBe('secret-token')
    await expect(decryptToken(key, sealed, 'connection_secrets:2')).rejects.toThrow('token decryption failed')
  })

  it('rejects malformed payloads', async () => {
    const key = await importTokenKey(KEY_A)
    await expect(decryptToken(key, 'plain-token')).rejects.toThrow('token payload is malformed')
    await expect(decryptToken(key, 'v2.abc.def')).rejects.toThrow('token payload is malformed')
  })
})

describe('timingSafeEqual', () => {
  it('compares strings without short-circuiting on length', () => {
    expect(timingSafeEqual('ooKeodacie8I', 'ooKeodacie8I')).toBe(true)
    expect(timingSafeEqual('ooKeodacie8I', 'ooKeodacie8J')).toBe(false)
    expect(timingSafeEqual('ooKeodacie8I', 'ooKeodacie8')).toBe(false)
    expect(timingSafeEqual('', '')).toBe(true)
    expect(timingSafeEqual('a', '')).toBe(false)
  })
})
