// Shared helpers for the intervals-* edge functions: env, CORS for the app origin, JSON responses, auth.
import { importTokenKey } from '../crypto.ts'
import type { OAuthConfig } from './oauth.ts'
import type { DbTable, SupabaseLike } from './types.ts'

export interface IntervalsEnv {
  supabaseUrl: string
  serviceRoleKey: string
  oauth: OAuthConfig
  key: CryptoKey
  appOrigins: string[]
  webhookSecret: string
}

export type EnvGetter = (name: string) => string | undefined

function required(get: EnvGetter, name: string): string {
  const value = get(name)?.trim()
  if (!value) throw new Error(`${name} is missing`)
  return value
}

/** Reads and validates the env once per worker. Throws a message naming the missing variable. */
export async function readIntervalsEnv(get: EnvGetter, needs: { webhook?: boolean } = {}): Promise<IntervalsEnv> {
  return {
    supabaseUrl: required(get, 'SUPABASE_URL'),
    serviceRoleKey: required(get, 'SUPABASE_SERVICE_ROLE_KEY'),
    oauth: {
      clientId: required(get, 'INTERVALS_CLIENT_ID'),
      clientSecret: required(get, 'INTERVALS_CLIENT_SECRET'),
      redirectUri: required(get, 'INTERVALS_REDIRECT_URI'),
    },
    key: await importTokenKey(get('TOKEN_ENCRYPTION_KEY')),
    appOrigins: (get('APP_ORIGIN') ?? '').split(',').map((o) => o.trim()).filter(Boolean),
    webhookSecret: needs.webhook ? required(get, 'INTERVALS_WEBHOOK_SECRET') : get('INTERVALS_WEBHOOK_SECRET') ?? '',
  }
}

/** CORS headers that echo the request origin only when it is one of the configured app origins. */
export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

export function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } })
}

export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

/** Verifies the caller's Supabase JWT and returns the user id, or null. */
export async function authenticate(
  authorization: string | null,
  getUser: (jwt: string) => Promise<{ data: { user: { id: string } | null }; error: unknown }>,
): Promise<string | null> {
  const jwt = bearerToken(authorization)
  if (!jwt) return null
  const { data, error } = await getUser(jwt)
  return error || !data.user ? null : data.user.id
}

function isDbTable(value: unknown): value is DbTable {
  if (typeof value !== 'object' || value === null) return false
  return ['select', 'insert', 'upsert', 'update', 'delete'].every((method) => typeof Reflect.get(value, method) === 'function')
}

/**
 * Narrows a supabase-js client to the SupabaseLike surface the intervals modules use. Checking the
 * returned query builder at runtime avoids a structural comparison against supabase-js' deeply generic
 * builder types (TS2589 under `deno check`).
 */
export function toSupabaseLike(client: { from(table: string): unknown }): SupabaseLike {
  return {
    from(table) {
      const builder = client.from(table)
      if (!isDbTable(builder)) throw new Error(`supabase client returned no query builder for ${table}`)
      return builder
    },
  }
}

/** EdgeRuntime.waitUntil of the Supabase edge runtime, when present (absent under plain Deno or tests). */
export function edgeWaitUntil(): ((promise: Promise<unknown>) => void) | undefined {
  const runtime: unknown = Reflect.get(globalThis, 'EdgeRuntime')
  if (typeof runtime !== 'object' || runtime === null || !('waitUntil' in runtime)) return undefined
  const waitUntil = runtime.waitUntil
  if (typeof waitUntil !== 'function') return undefined
  return (promise) => { waitUntil.call(runtime, promise) }
}

/** Runs work after the response when the edge runtime supports it, otherwise awaits it. */
export async function runInBackground(work: Promise<unknown>, waitUntil?: (promise: Promise<unknown>) => void): Promise<void> {
  if (waitUntil) {
    waitUntil(work)
    return
  }
  await work
}
