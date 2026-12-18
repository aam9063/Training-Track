// Linking flow for Strava: start (authorize URL with sealed state), complete (server-side code exchange,
// encrypted tokens, connections upsert) and disconnect (deauthorize on Strava, then delete our Strava data).
// The browser only ever receives the authorize URL and non-secret connection fields.
import { connectionTokens } from './api.ts'
import { loadConnection, storeTokens } from './connection.ts'
import { buildAuthorizeUrl, canReadActivities, deauthorize, exchangeCode, openState, parseGrantedScopes, sealState, StravaTokenError } from './oauth.ts'
import { revokeAthleteStrava, type RevokeResult } from './revoke.ts'
import { DbWriteError, isRecord, PROVIDER, type StravaDeps, unwrap } from './types.ts'

export type LinkErrorCode = 'state_invalid' | 'state_mismatch' | 'scope_missing' | 'athlete_limit' | 'exchange_failed' | 'already_linked'

export class LinkError extends Error {
  constructor(readonly code: LinkErrorCode, message: string) {
    super(message)
    this.name = 'LinkError'
  }
}

export interface LinkResult {
  connectionId: string
  stravaAthleteId: string
  scopes: string[]
}

export async function startLink(deps: Pick<StravaDeps, 'key' | 'oauth' | 'now'>, athleteId: string): Promise<{ url: string }> {
  const state = await sealState(deps.key, athleteId, deps.now?.() ?? new Date())
  return { url: buildAuthorizeUrl(deps.oauth, state) }
}

export async function completeLink(deps: StravaDeps, athleteId: string, params: { code: string; state: string; scope?: string | null }): Promise<LinkResult> {
  let stateAthlete: string
  try {
    stateAthlete = await openState(deps.key, params.state, deps.now?.() ?? new Date())
  } catch (error) {
    throw new LinkError('state_invalid', error instanceof Error ? error.message : 'oauth state is invalid')
  }
  if (stateAthlete !== athleteId) throw new LinkError('state_mismatch', 'oauth state was issued to another user')

  const scopes = parseGrantedScopes(params.scope)
  if (!canReadActivities(scopes)) throw new LinkError('scope_missing', 'the athlete did not grant activity:read')

  let tokens
  try {
    tokens = await exchangeCode(deps.fetch, deps.oauth, params.code)
  } catch (error) {
    if (error instanceof StravaTokenError) {
      // Strava answers 403 when the app reached its connected-athlete limit (Standard tier, policy 3.3).
      throw new LinkError(error.status === 403 ? 'athlete_limit' : 'exchange_failed', error.message)
    }
    throw error
  }
  const stravaAthleteId = tokens.athleteId ?? ''

  let connection: unknown
  try {
    connection = unwrap('upsert strava connection', await deps.db.from('connections').upsert({
      athlete_id: athleteId,
      provider: PROVIDER,
      external_user_id: stravaAthleteId,
      status: 'active',
      scopes,
    }, { onConflict: 'athlete_id,provider' }).select('id').single())
  } catch (error) {
    if (error instanceof DbWriteError && error.code === '23505') {
      throw new LinkError('already_linked', 'this Strava account is linked to another TrainingTrack user')
    }
    throw error
  }
  if (!isRecord(connection) || typeof connection.id !== 'string') throw new Error('connection upsert returned no id')

  await storeTokens(deps, connection.id, athleteId, tokens)
  return { connectionId: connection.id, stravaAthleteId, scopes }
}

/**
 * Disconnect from the app: revokes the grant on Strava (best effort) and always deletes our Strava data.
 * `deauthorized` is false when Strava could not be reached or the token was already invalid.
 */
export async function disconnect(deps: StravaDeps, athleteId: string, log: (message: string) => void = () => {}): Promise<RevokeResult & { deauthorized: boolean }> {
  const connection = await loadConnection(deps.db, athleteId)
  let deauthorized = false
  if (connection && connection.status !== 'revoked') {
    try {
      deauthorized = await deauthorize(deps.fetch, await connectionTokens(deps, connection).get())
    } catch (error) {
      log(`strava deauthorize failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { deauthorized, ...await revokeAthleteStrava(deps.db, athleteId, connection) }
}
