// intervals.icu webhook handling. Payload (API Integration Cookbook, "Webhooks"):
//   { "secret": "...", "events": [ { "athlete_id": "...", "type": "ACTIVITY_UPLOADED", "timestamp": "...", "activity": {...} } ] }
// "The webhook POST payload includes a secret that you can use to verify that the webhook came from Intervals.icu."
// "Note that activity webhooks are not delivered for Strava activities."
import { timingSafeEqual } from '../crypto.ts'
import { findAthleteByIntervalsId, syncActivity, syncRecentWellness, type SyncDeps } from './sync.ts'
import { isRecord, type Row } from './types.ts'

// ACTIVITY_UPLOADED and ACTIVITY_ANALYZED are documented (cookbook); ACTIVITY_UPDATED and WELLNESS_UPDATED
// are ASSUMED names for the remaining activity/wellness webhooks configurable on the app page.
const ACTIVITY_EVENTS = new Set(['ACTIVITY_UPLOADED', 'ACTIVITY_ANALYZED', 'ACTIVITY_UPDATED'])
const WELLNESS_EVENTS = new Set(['WELLNESS_UPDATED'])

export type WebhookParse = { ok: true; events: Row[] } | { ok: false; reason: 'bad_payload' | 'bad_secret' }

/** Validates shape and secret (constant-time). An empty configured secret never verifies. */
export function parseWebhook(payload: unknown, expectedSecret: string): WebhookParse {
  if (!isRecord(payload)) return { ok: false, reason: 'bad_payload' }
  const secret = typeof payload.secret === 'string' ? payload.secret : ''
  const valid = timingSafeEqual(secret, expectedSecret)
  if (!valid || expectedSecret === '') return { ok: false, reason: 'bad_secret' }
  const events = Array.isArray(payload.events) ? payload.events.filter(isRecord) : []
  return { ok: true, events }
}

/** Processes verified events one by one; a failing event is logged and counted as skipped. */
export async function processWebhook(deps: SyncDeps, events: Row[], log: (message: string) => void = () => {}): Promise<{ handled: number; skipped: number }> {
  let handled = 0
  let skipped = 0
  for (const event of events) {
    const type = typeof event.type === 'string' ? event.type : ''
    const intervalsAthlete = event.athlete_id === undefined || event.athlete_id === null ? '' : String(event.athlete_id)
    const activity = isRecord(event.activity) ? event.activity : null
    const activityId = activity && (typeof activity.id === 'string' || typeof activity.id === 'number') ? String(activity.id) : null
    const relevant = (ACTIVITY_EVENTS.has(type) && activityId !== null && activity?.source !== 'STRAVA') || WELLNESS_EVENTS.has(type)
    if (!relevant || intervalsAthlete === '') {
      skipped += 1
      continue
    }
    try {
      const athleteId = await findAthleteByIntervalsId(deps.db, intervalsAthlete)
      if (!athleteId) {
        skipped += 1
        continue
      }
      const result = activityId !== null && ACTIVITY_EVENTS.has(type)
        ? await syncActivity(deps, athleteId, activityId)
        : await syncRecentWellness(deps, athleteId)
      if (result === 'upserted') handled += 1
      else skipped += 1
    } catch (error) {
      log(`intervals webhook ${type} failed: ${error instanceof Error ? error.message : String(error)}`)
      skipped += 1
    }
  }
  return { handled, skipped }
}
