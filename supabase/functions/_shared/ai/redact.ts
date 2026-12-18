// PII and secret redaction for logs. Logs carry metadata only (ids, counts, status, timings);
// this is the safety net for anything that slips through: error messages, provider bodies.

export const REDACTED = '[redacted]'

/** Keys whose values are always removed, whatever they contain (compared case-insensitively,
 * ignoring `_` and `-`). */
const SENSITIVE_KEYS = new Set(
  [
    'authorization',
    'apikey',
    'api_key',
    'nan_api_key',
    'token',
    'access_token',
    'refresh_token',
    'id_token',
    'secret',
    'client_secret',
    'password',
    'cookie',
    'set_cookie',
    'email',
    'first_name',
    'last_name',
    'full_name',
    'display_name',
    'name',
    'phone',
    'birth_date',
    'push_subscription',
    'content', // chat/model text is never logged
    'messages',
    'input',
    'prompt',
  ].map(normalizeKey),
)

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, '')
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(normalizeKey(key))
}

const PATTERNS: readonly RegExp[] = [
  // Authorization headers and bearer tokens.
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  // JWTs (Supabase access tokens, service role keys).
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g,
  // OpenAI-style secret keys (NaN keys are `sk-...`).
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
  // key=value secrets in URLs or messages.
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password)=[^\s&"']+/gi,
  // Email addresses.
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
]

export interface RedactOptions {
  /** Known personal names (e.g. the athlete's first/last name) to mask wherever they appear. */
  names?: readonly (string | null | undefined)[]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function redactText(text: string, options: RedactOptions = {}): string {
  let out = text
  for (const pattern of PATTERNS) out = out.replace(pattern, REDACTED)
  for (const name of options.names ?? []) {
    const trimmed = name?.trim()
    if (!trimmed || trimmed.length < 2) continue
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'giu'), REDACTED)
  }
  return out
}

/** Deep-redacts a value for logging: sensitive keys are dropped, strings are scrubbed. */
export function redactValue(value: unknown, options: RedactOptions = {}, depth = 0): unknown {
  if (depth > 6) return '[depth]'
  if (typeof value === 'string') return redactText(value, options)
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Error) {
    return { name: value.name, message: redactText(value.message, options) }
  }
  if (Array.isArray(value)) return value.map((item) => redactValue(item, options, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? REDACTED : redactValue(inner, options, depth + 1)
  }
  return out
}
