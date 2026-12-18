// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { authenticate, bearerToken, corsHeaders, edgeWaitUntil, readIntervalsEnv, runInBackground, toSupabaseLike } from './http.ts'
import { FakeDb } from './testing.ts'

const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i)))
const FULL: Record<string, string> = {
  SUPABASE_URL: 'http://127.0.0.1:55321',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  INTERVALS_CLIENT_ID: '123',
  INTERVALS_CLIENT_SECRET: 'shh',
  INTERVALS_REDIRECT_URI: 'https://app.example/connect/intervals',
  TOKEN_ENCRYPTION_KEY: KEY,
  APP_ORIGIN: 'https://trainingtrack.es, http://localhost:5173',
  INTERVALS_WEBHOOK_SECRET: 'hook',
}

describe('readIntervalsEnv', () => {
  it('reads the configuration', async () => {
    const env = await readIntervalsEnv((n) => FULL[n], { webhook: true })
    expect(env.oauth).toEqual({ clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/intervals' })
    expect(env.appOrigins).toEqual(['https://trainingtrack.es', 'http://localhost:5173'])
    expect(env.webhookSecret).toBe('hook')
  })

  it.each(['SUPABASE_URL', 'INTERVALS_CLIENT_SECRET', 'INTERVALS_REDIRECT_URI'])('fails fast without %s', async (name) => {
    await expect(readIntervalsEnv((n) => (n === name ? undefined : FULL[n]))).rejects.toThrow(`${name} is missing`)
  })

  it('fails fast on a malformed TOKEN_ENCRYPTION_KEY', async () => {
    await expect(readIntervalsEnv((n) => (n === 'TOKEN_ENCRYPTION_KEY' ? 'abc' : FULL[n]))).rejects.toThrow('TOKEN_ENCRYPTION_KEY must be base64')
  })

  it('requires the webhook secret only for the webhook', async () => {
    const get = (n: string) => (n === 'INTERVALS_WEBHOOK_SECRET' ? undefined : FULL[n])
    await expect(readIntervalsEnv(get)).resolves.toMatchObject({ webhookSecret: '' })
    await expect(readIntervalsEnv(get, { webhook: true })).rejects.toThrow('INTERVALS_WEBHOOK_SECRET is missing')
  })
})

describe('corsHeaders', () => {
  it('allows only configured origins', () => {
    expect(corsHeaders('https://trainingtrack.es', ['https://trainingtrack.es'])['Access-Control-Allow-Origin']).toBe('https://trainingtrack.es')
    expect(corsHeaders('https://evil.example', ['https://trainingtrack.es'])).not.toHaveProperty('Access-Control-Allow-Origin')
    expect(corsHeaders(null, ['https://trainingtrack.es'])).not.toHaveProperty('Access-Control-Allow-Origin')
  })
})

describe('toSupabaseLike', () => {
  it('passes query builders through and rejects anything else', async () => {
    const db = new FakeDb()
    db.seed('wellness', [{ id: 'w1', athlete_id: 'a' }])
    const wrapped = toSupabaseLike(db)
    await expect(wrapped.from('wellness').select('*').eq('athlete_id', 'a')).resolves.toEqual({ data: [{ id: 'w1', athlete_id: 'a' }], error: null })
    expect(() => toSupabaseLike({ from: () => ({}) }).from('x')).toThrow('supabase client returned no query builder for x')
  })
})

describe('background work', () => {
  it('awaits the work when EdgeRuntime is absent', async () => {
    expect(edgeWaitUntil()).toBeUndefined()
    let done = false
    await runInBackground(Promise.resolve().then(() => { done = true }))
    expect(done).toBe(true)
  })

  it('hands the work to waitUntil when available', async () => {
    const handed: Promise<unknown>[] = []
    Reflect.set(globalThis, 'EdgeRuntime', { waitUntil: (p: Promise<unknown>) => { handed.push(p) } })
    try {
      const waitUntil = edgeWaitUntil()
      expect(waitUntil).toBeTypeOf('function')
      const work = new Promise(() => {})
      await runInBackground(work, waitUntil)
      expect(handed).toHaveLength(1)
      expect(handed[0]).toBe(work)
    } finally {
      Reflect.deleteProperty(globalThis, 'EdgeRuntime')
    }
  })
})

describe('authenticate', () => {
  const getUser = (jwt: string) => Promise.resolve(jwt === 'good'
    ? { data: { user: { id: 'user-1' } }, error: null }
    : { data: { user: null }, error: { message: 'invalid JWT' } })

  it('returns the user id for a valid bearer token', async () => {
    await expect(authenticate('Bearer good', getUser)).resolves.toBe('user-1')
  })

  it('returns null for a missing or invalid token', async () => {
    await expect(authenticate(null, getUser)).resolves.toBeNull()
    await expect(authenticate('Basic abc', getUser)).resolves.toBeNull()
    await expect(authenticate('Bearer bad', getUser)).resolves.toBeNull()
    expect(bearerToken('bearer  xyz')).toBe('xyz')
  })
})
