// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createLogger } from './logger.ts'
import { REDACTED, redactText, redactValue } from './redact.ts'

describe('redactText', () => {
  it('masks emails, bearer tokens, API keys, JWTs and key=value secrets', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJlLXZhbHVl'
    const text = `user ana.garcia+run@example.es sent Authorization: Bearer abc.def-123 with sk-live-ABCDEF123456 and ${jwt} ?access_token=xyz&x=1`
    const out = redactText(text)
    for (const secret of ['ana.garcia+run@example.es', 'abc.def-123', 'sk-live-ABCDEF123456', jwt, 'xyz']) {
      expect(out).not.toContain(secret)
    }
    expect(out).toContain('&x=1')
  })

  it('masks known names as whole words, case-insensitively', () => {
    const out = redactText('Ana García corrió; Anabel no es Ana. GARCÍA', { names: ['Ana', 'García', null, ' '] })
    expect(out).toBe(`${REDACTED} ${REDACTED} corrió; Anabel no es ${REDACTED}. ${REDACTED}`)
  })
})

describe('redactValue', () => {
  it('drops sensitive keys deeply and scrubs strings', () => {
    const out = redactValue({
      athlete_id: 'a1',
      email: 'x@y.com',
      first_name: 'Ana',
      headers: { Authorization: 'Bearer t', 'x-request-id': 'r1' },
      messages: [{ role: 'user', content: 'texto privado' }],
      note: 'contact me at x@y.com',
      error: new Error('failed for x@y.com'),
    })
    expect(out).toEqual({
      athlete_id: 'a1',
      email: REDACTED,
      first_name: REDACTED,
      headers: { Authorization: REDACTED, 'x-request-id': 'r1' },
      messages: REDACTED,
      note: `contact me at ${REDACTED}`,
      error: { name: 'Error', message: `failed for ${REDACTED}` },
    })
  })
})

describe('logger', () => {
  it('writes one redacted JSON line per event', () => {
    const lines: Array<[string, string]> = []
    const logger = createLogger({
      sink: (level, line) => lines.push([level, line]),
      now: () => new Date('2026-12-18T00:00:00Z'),
      base: { module: 'ai' },
      names: ['Ana'],
    }).child({ request_id: 'r1' })
    logger.warn('ai.retry', { status: 429, api_key: 'sk-secret-123456789', detail: 'Ana hit the limit' })
    expect(lines).toHaveLength(1)
    const [level, line] = lines[0] ?? ['', '']
    expect(level).toBe('warn')
    expect(JSON.parse(line)).toEqual({
      ts: '2026-12-18T00:00:00.000Z',
      level: 'warn',
      event: 'ai.retry',
      module: 'ai',
      request_id: 'r1',
      status: 429,
      api_key: REDACTED,
      detail: `${REDACTED} hit the limit`,
    })
  })
})
