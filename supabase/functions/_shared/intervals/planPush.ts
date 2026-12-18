// Pushes accepted planned_sessions to the athlete's intervals.icu calendar as WORKOUT events.
// Create stores the returned event id in planned_sessions.intervals_event_id; a reschedule updates the
// event; a cancelled session deletes it. Event shape: EventEx in the OpenAPI spec and the guide
// "Uploading planned workouts to Intervals.icu" (https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624).
import { createIntervalsClient, IntervalsAuthError, type EventBody, type IntervalsClient } from './api.ts'
import { connectionTokens, loadConnection, type SyncDeps } from './sync.ts'
import { asRows, isRecord, type Row, unwrap } from './types.ts'

export interface PlannedSession {
  id: string
  athlete_id: string
  plan_id: string | null
  scheduled_date: string
  sport: string
  title: string
  purpose: string | null
  duration_min: number | null
  status: string
  intervals_event_id: string | null
}

export class PlannedSessionNotFoundError extends Error {
  constructor(sessionId: string) {
    super(`planned session ${sessionId} not found`)
    this.name = 'PlannedSessionNotFoundError'
  }
}

export class NotConnectedError extends Error {
  constructor() {
    super('athlete has no intervals.icu connection')
    this.name = 'NotConnectedError'
  }
}

export type PushAction = 'created' | 'updated' | 'deleted' | 'skipped'

export interface PushResult {
  sessionId: string
  action: PushAction
  eventId: string | null
}

export interface PushReport {
  status: 'ok' | 'not_connected' | 'reauth_required'
  results: PushResult[]
}

// planned_sessions.sport -> intervals.icu activity type (Activity.type enum in the OpenAPI spec).
const EVENT_TYPE: Record<string, string> = {
  running: 'Run',
  cycling: 'Ride',
  swimming: 'Swim',
  strength: 'WeightTraining',
  mobility: 'Yoga',
}

const SESSION_COLUMNS = 'id, athlete_id, plan_id, scheduled_date, sport, title, purpose, duration_min, status, intervals_event_id'

function toSession(row: Row): PlannedSession | null {
  if (typeof row.id !== 'string' || typeof row.athlete_id !== 'string' || typeof row.scheduled_date !== 'string') return null
  return {
    id: row.id,
    athlete_id: row.athlete_id,
    plan_id: typeof row.plan_id === 'string' ? row.plan_id : null,
    scheduled_date: row.scheduled_date,
    sport: String(row.sport),
    title: String(row.title ?? ''),
    purpose: typeof row.purpose === 'string' ? row.purpose : null,
    duration_min: typeof row.duration_min === 'number' ? row.duration_min : null,
    status: String(row.status),
    intervals_event_id: typeof row.intervals_event_id === 'string' ? row.intervals_event_id : null,
  }
}

/** WORKOUT event for a planned session; external_id = our session id so the event is traceable. */
export function toIntervalsEvent(session: PlannedSession): EventBody {
  const event: EventBody = {
    category: 'WORKOUT',
    start_date_local: `${session.scheduled_date}T00:00:00`,
    type: EVENT_TYPE[session.sport] ?? 'Workout',
    name: session.title,
  }
  if (session.purpose) event.description = session.purpose
  if (session.duration_min) event.moving_time = session.duration_min * 60
  event.external_id = session.id
  return event
}

function eventId(created: unknown): string {
  if (!isRecord(created) || (typeof created.id !== 'number' && typeof created.id !== 'string')) {
    throw new Error('intervals.icu did not return an event id')
  }
  return String(created.id)
}

async function saveEventId(deps: SyncDeps, session: PlannedSession, id: string | null): Promise<void> {
  unwrap('store intervals event id', await deps.db.from('planned_sessions')
    .update({ intervals_event_id: id })
    .eq('id', session.id)
    .eq('athlete_id', session.athlete_id))
}

async function pushOne(deps: SyncDeps, client: IntervalsClient, session: PlannedSession): Promise<PushResult> {
  const skipped: PushResult = { sessionId: session.id, action: 'skipped', eventId: session.intervals_event_id }
  if (session.status === 'cancelled') {
    if (!session.intervals_event_id) return skipped
    await client.deleteEvent(session.intervals_event_id)
    await saveEventId(deps, session, null)
    return { sessionId: session.id, action: 'deleted', eventId: null }
  }
  if (session.status !== 'planned') return skipped

  const body = toIntervalsEvent(session)
  if (session.intervals_event_id) {
    const updated = await client.updateEvent(session.intervals_event_id, body)
    if (updated !== undefined) return { sessionId: session.id, action: 'updated', eventId: session.intervals_event_id }
  }
  const id = eventId(await client.createEvent(body))
  await saveEventId(deps, session, id)
  return { sessionId: session.id, action: 'created', eventId: id }
}

async function loadSession(deps: SyncDeps, athleteId: string, sessionId: string): Promise<PlannedSession> {
  const data = unwrap('load planned session', await deps.db.from('planned_sessions')
    .select(SESSION_COLUMNS)
    .eq('id', sessionId)
    .eq('athlete_id', athleteId)
    .maybeSingle())
  const session = isRecord(data) ? toSession(data) : null
  if (!session) throw new PlannedSessionNotFoundError(sessionId)
  return session
}

async function clientFor(deps: SyncDeps, athleteId: string): Promise<IntervalsClient | null> {
  const connection = await loadConnection(deps.db, athleteId)
  return connection ? createIntervalsClient(deps.fetch, connectionTokens(deps, connection)) : null
}

/** Pushes one session of the athlete (create, update or delete depending on its state). */
export async function pushPlannedSession(deps: SyncDeps, athleteId: string, sessionId: string): Promise<PushResult> {
  const session = await loadSession(deps, athleteId, sessionId)
  if (session.status === 'cancelled' ? !session.intervals_event_id : session.status !== 'planned') {
    return { sessionId: session.id, action: 'skipped', eventId: session.intervals_event_id }
  }
  const client = await clientFor(deps, athleteId)
  if (!client) throw new NotConnectedError()
  return pushOne(deps, client, session)
}

/**
 * Pushes every accepted session of the athlete: upcoming 'planned' sessions that are one-off or belong
 * to an active plan (draft plans are not accepted yet), plus cancelled sessions still on the calendar.
 */
export async function pushAcceptedSessions(deps: SyncDeps, athleteId: string): Promise<PushReport> {
  const client = await clientFor(deps, athleteId)
  if (!client) return { status: 'not_connected', results: [] }
  const today = (deps.now?.() ?? new Date()).toISOString().slice(0, 10)

  const plans = asRows(unwrap('load active plans', await deps.db.from('plans').select('id').eq('athlete_id', athleteId).eq('status', 'active')))
  const activePlans = new Set(plans.map((p) => p.id))
  const sessions = asRows(unwrap('load planned sessions', await deps.db.from('planned_sessions').select(SESSION_COLUMNS).eq('athlete_id', athleteId)))
    .map(toSession)
    .filter((s): s is PlannedSession => s !== null && s.athlete_id === athleteId)
    .filter((s) => (s.status === 'cancelled' && s.intervals_event_id !== null)
      || (s.status === 'planned' && s.scheduled_date >= today && (s.plan_id === null || activePlans.has(s.plan_id))))

  const results: PushResult[] = []
  try {
    for (const session of sessions) results.push(await pushOne(deps, client, session))
  } catch (error) {
    if (error instanceof IntervalsAuthError) return { status: 'reauth_required', results }
    throw error
  }
  return { status: 'ok', results }
}
