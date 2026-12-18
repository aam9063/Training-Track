// Strava webhook events. Reference: https://developers.strava.com/docs/webhooks/
//   GET  ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=... -> echo {"hub.challenge"} (within 2 s)
//   POST { object_type: activity|athlete, aspect_type: create|update|delete, object_id, owner_id,
//          subscription_id, event_time, updates }
// Strava does not sign events: the handshake proves the verify secret, and each POST must carry our
// subscription id. Activity events are never trusted for content: create/update re-fetch from Strava with
// the athlete's own token. `athlete` update with updates.authorized = "false" is a revocation (policy 7.4).
import { timingSafeEqual } from '../crypto.ts'
import { findConnectionByStravaId } from './connection.ts'
import { purgeExpired } from './retention.ts'
import { revokeByStravaAthlete } from './revoke.ts'
import { deleteStravaActivity, syncStravaActivity } from './sync.ts'
import { isRecord, type Row, type StravaDeps } from './types.ts'

export type Handshake = { ok: true; challenge: string } | { ok: false }

/** Validates the subscription handshake against the configured verify secret (constant time). */
export function verifyHandshake(params: URLSearchParams, verifySecret: string): Handshake {
  const challenge = params.get('hub.challenge')
  const token = params.get('hub.verify_token') ?? ''
  const valid = timingSafeEqual(token, verifySecret)
  if (params.get('hub.mode') !== 'subscribe' || !challenge || !valid || verifySecret === '') return { ok: false }
  return { ok: true, challenge }
}

export interface StravaEvent {
  objectType: 'activity' | 'athlete'
  aspectType: 'create' | 'update' | 'delete'
  objectId: string
  ownerId: string
  updates: Row
}

export type EventParse = { ok: true; event: StravaEvent } | { ok: false; reason: 'bad_payload' | 'bad_subscription' }

function idText(value: unknown): string | null {
  return (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value !== '') ? String(value) : null
}

export function parseEvent(payload: unknown, subscriptionId: string): EventParse {
  if (!isRecord(payload)) return { ok: false, reason: 'bad_payload' }
  const subscription = idText(payload.subscription_id) ?? ''
  if (subscriptionId === '' || !timingSafeEqual(subscription, subscriptionId)) return { ok: false, reason: 'bad_subscription' }
  const objectType = payload.object_type
  const aspectType = payload.aspect_type
  const objectId = idText(payload.object_id)
  const ownerId = idText(payload.owner_id)
  if ((objectType !== 'activity' && objectType !== 'athlete') || (aspectType !== 'create' && aspectType !== 'update' && aspectType !== 'delete') || !objectId || !ownerId) {
    return { ok: false, reason: 'bad_payload' }
  }
  return { ok: true, event: { objectType, aspectType, objectId, ownerId, updates: isRecord(payload.updates) ? payload.updates : {} } }
}

export type EventOutcome = 'revoked' | 'deleted' | 'upserted' | 'gone' | 'ignored' | 'unknown_athlete' | 'not_connected' | 'reauth_required' | 'not_found'

function isRevocation(event: StravaEvent): boolean {
  const authorized = event.updates.authorized
  return event.objectType === 'athlete' && event.aspectType === 'update' && (authorized === 'false' || authorized === false)
}

export async function processEvent(deps: StravaDeps, event: StravaEvent): Promise<EventOutcome> {
  if (isRevocation(event)) {
    return (await revokeByStravaAthlete(deps.db, event.ownerId)) ? 'revoked' : 'unknown_athlete'
  }
  if (event.objectType !== 'activity') return 'ignored'

  const connection = await findConnectionByStravaId(deps.db, event.ownerId)
  if (!connection) return 'unknown_athlete'
  await purgeExpired(deps.db, connection.athleteId)
  if (event.aspectType === 'delete') {
    await deleteStravaActivity(deps, connection.athleteId, event.objectId)
    return 'deleted'
  }
  return syncStravaActivity(deps, connection.athleteId, event.objectId)
}
