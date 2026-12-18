// AES-256-GCM encryption for OAuth tokens at rest (connection_secrets) and opaque OAuth state.
// Key: TOKEN_ENCRYPTION_KEY, base64 of exactly 32 random bytes (e.g. `openssl rand -base64 32`).
// Payload format: "v1.<base64url iv (12 bytes)>.<base64url ciphertext+tag>". A fresh random IV is used
// for every encryption. Optional associated data binds a ciphertext to its context (e.g. the
// connection id), so a value copied to another row fails to decrypt.

const PAYLOAD_VERSION = 'v1'
const IV_BYTES = 12
const KEY_BYTES = 32

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('invalid base64url')
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  return base64ToBytes(padded)
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Imports TOKEN_ENCRYPTION_KEY. Throws when it is missing, not base64, or not 32 bytes. */
export async function importTokenKey(base64Key: string | undefined): Promise<CryptoKey> {
  if (!base64Key) throw new Error('TOKEN_ENCRYPTION_KEY is missing')
  const trimmed = base64Key.trim()
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) || trimmed.length % 4 !== 0) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be base64')
  }
  const raw = base64ToBytes(trimmed)
  if (raw.length !== KEY_BYTES) {
    throw new Error(`TOKEN_ENCRYPTION_KEY must decode to ${KEY_BYTES} bytes (got ${raw.length})`)
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

function gcmParams(iv: Uint8Array<ArrayBuffer>, associatedData?: string): AesGcmParams {
  return associatedData === undefined
    ? { name: 'AES-GCM', iv }
    : { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(associatedData) }
}

/** Encrypts `plaintext` with a random IV. */
export async function encryptToken(key: CryptoKey, plaintext: string, associatedData?: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ciphertext = await crypto.subtle.encrypt(gcmParams(iv, associatedData), key, new TextEncoder().encode(plaintext))
  return `${PAYLOAD_VERSION}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`
}

/** Decrypts a payload from encryptToken. Throws on tampering, wrong key or wrong associated data. */
export async function decryptToken(key: CryptoKey, payload: string, associatedData?: string): Promise<string> {
  const parts = payload.split('.')
  if (parts.length !== 3 || parts[0] !== PAYLOAD_VERSION) throw new Error('token payload is malformed')
  let iv: Uint8Array<ArrayBuffer>
  let ciphertext: Uint8Array<ArrayBuffer>
  try {
    iv = base64UrlToBytes(parts[1] ?? '')
    ciphertext = base64UrlToBytes(parts[2] ?? '')
  } catch {
    throw new Error('token payload is malformed')
  }
  if (iv.length !== IV_BYTES) throw new Error('token payload is malformed')
  try {
    const plaintext = await crypto.subtle.decrypt(gcmParams(iv, associatedData), key, ciphertext)
    return new TextDecoder().decode(plaintext)
  } catch {
    throw new Error('token decryption failed')
  }
}

/** Constant-time string comparison (time depends only on the longer length). */
export function timingSafeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  const length = Math.max(left.length, right.length)
  let diff = left.length ^ right.length
  for (let i = 0; i < length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}
