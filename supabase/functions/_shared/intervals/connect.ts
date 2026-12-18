// Linking flow for intervals.icu: start (authorize URL with sealed state + PKCE) and complete
// (server-side code exchange, encrypted tokens, connections upsert). The browser never sees tokens.
import { buildAuthorizeUrl, createPkcePair, exchangeCode, OAuthTokenError, openState, sealState, type OAuthConfig } from './oauth.ts'
import { storeTokens, type SyncDeps } from './sync.ts'
import { DbWriteError, isRecord, unwrap } from './types.ts'

export type LinkErrorCode = 'state_invalid' | 'state_mismatch' | 'exchange_failed' | 'already_linked'

export class LinkError extends Error {
  constructor(readonly code: LinkErrorCode, message: string) {
    super(message)
    this.name = 'LinkError'
  }
}

export async function startLink(deps: { key: CryptoKey; oauth: OAuthConfig; now?: () => Date }, athleteId: string): Promise<{ url: string; state: string }> {
  const { verifier, challenge } = await createPkcePair()
  const state = await sealState(deps.key, { athleteId, codeVerifier: verifier }, deps.now?.() ?? new Date())
  return { url: buildAuthorizeUrl(deps.oauth, { state, codeChallenge: challenge }), state }
}

export async function completeLink(deps: SyncDeps, athleteId: string, params: { code: string; state: string }): Promise<{ connectionId: string; intervalsAthleteId: string }> {
  const now = deps.now?.() ?? new Date()
  let state: { athleteId: string; codeVerifier: string }
  try {
    state = await openState(deps.key, params.state, now)
  } catch (error) {
    throw new LinkError('state_invalid', error instanceof Error ? error.message : 'oauth state is invalid')
  }
  if (state.athleteId !== athleteId) throw new LinkError('state_mismatch', 'oauth state was issued to another user')

  let tokens
  try {
    tokens = await exchangeCode(deps.fetch, deps.oauth, { code: params.code, codeVerifier: state.codeVerifier }, now)
  } catch (error) {
    if (error instanceof OAuthTokenError) throw new LinkError('exchange_failed', error.message)
    throw error
  }

  let connection: unknown
  try {
    connection = unwrap('upsert intervals connection', await deps.db.from('connections').upsert({
      athlete_id: athleteId,
      provider: 'intervals_icu',
      external_user_id: tokens.athleteId,
      intervals_athlete_id: tokens.athleteId,
      status: 'active',
      scopes: tokens.scopes,
    }, { onConflict: 'athlete_id,provider' }).select('id').single())
  } catch (error) {
    if (error instanceof DbWriteError && error.code === '23505') {
      throw new LinkError('already_linked', 'this intervals.icu account is linked to another TrainingTrack user')
    }
    throw error
  }
  if (!isRecord(connection) || typeof connection.id !== 'string') throw new Error('connection upsert returned no id')

  await storeTokens(deps, connection.id, athleteId, tokens)
  return { connectionId: connection.id, intervalsAthleteId: tokens.athleteId }
}
