// Strava rows in `connections` / `connection_secrets`. Tokens are AES-256-GCM encrypted (../crypto.ts) and
// bound to their connection id, so a ciphertext copied to another row fails to decrypt.
import { encryptToken } from '../crypto.ts'
import type { StravaTokenSet } from './oauth.ts'
import { isRecord, PROVIDER, type StravaDeps, type SupabaseLike, unwrap } from './types.ts'

export interface StravaConnection {
  id: string
  athleteId: string
  status: string
  stravaAthleteId: string | null
}

/** Associated data binding encrypted tokens to their connection row. */
export function secretAad(connectionId: string): string {
  return `strava:connection:${connectionId}`
}

function toConnection(data: unknown, fallbackAthleteId?: string): StravaConnection | null {
  if (!isRecord(data) || typeof data.id !== 'string') return null
  const athleteId = typeof data.athlete_id === 'string' ? data.athlete_id : fallbackAthleteId
  if (!athleteId) return null
  return {
    id: data.id,
    athleteId,
    status: String(data.status ?? 'active'),
    stravaAthleteId: typeof data.external_user_id === 'string' ? data.external_user_id : null,
  }
}

export async function loadConnection(db: SupabaseLike, athleteId: string): Promise<StravaConnection | null> {
  return toConnection(unwrap('load strava connection', await db.from('connections')
    .select('id, athlete_id, status, external_user_id')
    .eq('athlete_id', athleteId)
    .eq('provider', PROVIDER)
    .maybeSingle()), athleteId)
}

/** Resolves our connection from the Strava athlete id (webhook `owner_id`). */
export async function findConnectionByStravaId(db: SupabaseLike, stravaAthleteId: string): Promise<StravaConnection | null> {
  return toConnection(unwrap('find strava connection', await db.from('connections')
    .select('id, athlete_id, status, external_user_id')
    .eq('provider', PROVIDER)
    .eq('external_user_id', stravaAthleteId)
    .maybeSingle()))
}

export async function updateConnection(db: SupabaseLike, connection: StravaConnection, patch: Record<string, unknown>): Promise<void> {
  unwrap('update strava connection', await db.from('connections').update(patch).eq('id', connection.id).eq('athlete_id', connection.athleteId))
}

/** Encrypts and stores a token set for the connection (insert or replace). */
export async function storeTokens(deps: Pick<StravaDeps, 'db' | 'key'>, connectionId: string, athleteId: string, tokens: StravaTokenSet): Promise<void> {
  const aad = secretAad(connectionId)
  unwrap('store strava tokens', await deps.db.from('connection_secrets').upsert({
    connection_id: connectionId,
    athlete_id: athleteId,
    access_token: await encryptToken(deps.key, tokens.accessToken, aad),
    refresh_token: await encryptToken(deps.key, tokens.refreshToken, aad),
    expires_at: tokens.expiresAt,
  }, { onConflict: 'connection_id' }))
}
