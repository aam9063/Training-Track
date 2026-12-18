// Env and adapters for the strava-* edge functions. Response, CORS and auth helpers are shared with the
// intervals-* functions.
import { importTokenKey } from '../crypto.ts'
import type { EnvGetter } from '../intervals/http.ts'
import type { DbResponse, StravaDb, StravaOAuthConfig, SupabaseLike } from './types.ts'
import { STRAVA_DEFAULT_SCOPE } from './oauth.ts'

export { authenticate, corsHeaders, edgeWaitUntil, jsonResponse, runInBackground, toSupabaseLike } from '../intervals/http.ts'

export interface StravaEnv {
  supabaseUrl: string
  serviceRoleKey: string
  oauth: StravaOAuthConfig
  key: CryptoKey
  appOrigins: string[]
  /** Webhook only: secret echoed by Strava as hub.verify_token during the subscription handshake. */
  webhookVerifySecret: string
  /** Webhook only: id returned when the push subscription was created; empty until it exists. */
  webhookSubscriptionId: string
}

function required(get: EnvGetter, name: string): string {
  const value = get(name)?.trim()
  if (!value) throw new Error(`${name} is missing`)
  return value
}

/** Reads and validates the env once per worker. Throws a message naming the missing variable. */
export async function readStravaEnv(get: EnvGetter, needs: { webhook?: boolean } = {}): Promise<StravaEnv> {
  const verifySecret = (get('STRAVA_WEBHOOK_VERIFY_SECRET') ?? get('STRAVA_WEBHOOK_SUBSCRIPTION_SECRET') ?? '').trim()
  if (needs.webhook && !verifySecret) throw new Error('STRAVA_WEBHOOK_VERIFY_SECRET is missing')
  return {
    supabaseUrl: required(get, 'SUPABASE_URL'),
    serviceRoleKey: required(get, 'SUPABASE_SERVICE_ROLE_KEY'),
    oauth: {
      clientId: required(get, 'STRAVA_CLIENT_ID'),
      clientSecret: required(get, 'STRAVA_CLIENT_SECRET'),
      redirectUri: required(get, 'STRAVA_REDIRECT_URI'),
      scope: get('STRAVA_SCOPE')?.trim() || STRAVA_DEFAULT_SCOPE,
    },
    key: await importTokenKey(get('TOKEN_ENCRYPTION_KEY')),
    appOrigins: (get('APP_ORIGIN') ?? '').split(',').map((o) => o.trim()).filter(Boolean),
    webhookVerifySecret: verifySecret,
    webhookSubscriptionId: (get('STRAVA_WEBHOOK_SUBSCRIPTION_ID') ?? '').trim(),
  }
}

function isDbResponse(value: unknown): value is PromiseLike<DbResponse> {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'then') === 'function'
}

/** Adds the supabase-js `rpc` call to a narrowed client (see toSupabaseLike). */
export function toStravaDb(db: SupabaseLike, rpc: (fn: string, args?: Record<string, unknown>) => unknown): StravaDb {
  return {
    from: (table) => db.from(table),
    rpc(fn, args) {
      const result = rpc(fn, args)
      if (!isDbResponse(result)) throw new Error(`supabase client returned no rpc builder for ${fn}`)
      return result
    },
  }
}
