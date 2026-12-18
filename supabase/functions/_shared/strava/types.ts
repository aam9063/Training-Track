// Structural types for the dependencies injected into the Strava modules. They reuse the query-builder
// surface of the intervals.icu modules and add `rpc` for the database purge function.
import type { DbResponse, FetchLike, SupabaseLike } from '../intervals/types.ts'

export { asRows, DbWriteError, isRecord, unwrap } from '../intervals/types.ts'
export type { DbResponse, FetchLike, Row, SupabaseLike } from '../intervals/types.ts'

export interface StravaDb extends SupabaseLike {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResponse>
}

export interface StravaOAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
  scope: string
}

export interface StravaDeps {
  db: StravaDb
  fetch: FetchLike
  key: CryptoKey
  oauth: StravaOAuthConfig
  now?: () => Date
}

export const PROVIDER = 'strava'
export const SOURCE = 'strava_display'
