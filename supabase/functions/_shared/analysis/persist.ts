// Storage of activity analyses (public.analyses, kind 'activity') and the reads they need.
//
// Every query goes through `scopedExecutor`, so it must filter (or set) athlete_id = the
// authenticated athlete, and activities/streams are read only through the *_for_ai views, which
// never contain Strava (display-only) rows. The one exception is `probeEligibility`: when an
// activity is missing from the view it reads `id, ai_eligible` (no activity data) from the base
// table to tell "not yours / does not exist" (not_found) from "Strava display-only" (not_eligible).
// The analyses trigger (20261218111000_triggers) rejects non-eligible rows as a last line of defence.

import { z } from '../ai/deps.ts'
import { AI_ACTIVITIES_VIEW, AI_STREAMS_VIEW, DbError, type QueryExecutor, scopedExecutor } from '../ai/db.ts'
import { AnalysisNarrativeSchema, type AnalysisNarrative } from '../ai/validate.ts'
import type { ActivityInput, StreamsInput } from './metrics.ts'

export const ACTIVITY_ANALYSIS_KIND = 'activity'

export const ACTIVITY_COLUMNS =
  'id,athlete_id,sport,started_at,duration_s,distance_m,elevation_gain_m,avg_hr,max_hr,avg_power_w,avg_speed_mps,training_load'
export const STREAM_COLUMNS = 'activity_id,athlete_id,time_s,distance_m,heartrate,power_w,velocity_mps,altitude_m'
export const ATHLETE_COLUMNS =
  'id,locale,timezone,units,sports,primary_sport,hr_max,resting_hr,ftp_w,run_threshold_pace_s_per_km,weight_kg'
export const PLANNED_SESSION_COLUMNS = 'scheduled_date,sport,title,purpose,duration_min,intensity,steps,status'
export const ANALYSIS_COLUMNS =
  'id,athlete_id,activity_id,kind,metrics,narrative,model,prompt_version,created_at,updated_at'

export type AnalysisErrorCode = 'not_found' | 'not_eligible'

/** The activity does not exist or belongs to another athlete. */
export class ActivityNotFoundError extends Error {
  readonly code: AnalysisErrorCode = 'not_found'
  readonly activityId: string
  constructor(activityId: string) {
    super(`activity ${activityId} not found`)
    this.name = 'ActivityNotFoundError'
    this.activityId = activityId
  }
}

/** The activity is a Strava display-only import: it is never analysed nor sent to the model (D1). */
export class NotEligibleError extends Error {
  readonly code: AnalysisErrorCode = 'not_eligible'
  readonly activityId: string
  constructor(activityId: string) {
    super(`activity ${activityId} is not eligible for AI analysis (Strava data never reaches the AI layer)`)
    this.name = 'NotEligibleError'
    this.activityId = activityId
  }
}

export type ActivityRow = ActivityInput & { athlete_id: string }

export interface AthleteRow {
  id: string
  locale: string | null
  timezone: string | null
  units: string | null
  sports: string[] | null
  primary_sport: string | null
  hr_max: number | null
  resting_hr: number | null
  ftp_w: number | null
  run_threshold_pace_s_per_km: number | null
  weight_kg: number | string | null
}

export interface StoredAnalysis {
  id: string
  athleteId: string
  activityId: string
  kind: 'activity'
  metrics: Record<string, unknown>
  /** Null when no narrative was produced yet (or the stored text is not a valid narrative). */
  narrative: AnalysisNarrative | null
  model: string | null
  promptVersion: string | null
  createdAt: string
  updatedAt: string
}

const AnalysisRowSchema = z.object({
  id: z.string(),
  athlete_id: z.string(),
  activity_id: z.string(),
  kind: z.literal('activity'),
  metrics: z.record(z.string(), z.unknown()),
  narrative: z.string().nullable(),
  model: z.string().nullable(),
  prompt_version: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

const NumLike = z.union([z.number(), z.string()]).nullable().optional()
const NumArray = z.array(z.number().nullable()).nullable().optional()

const ActivityRowSchema = z.object({
  id: z.string(),
  athlete_id: z.string(),
  sport: z.string(),
  started_at: z.string(),
  duration_s: NumLike,
  distance_m: NumLike,
  elevation_gain_m: NumLike,
  avg_hr: NumLike,
  max_hr: NumLike,
  avg_power_w: NumLike,
  avg_speed_mps: NumLike,
  training_load: NumLike,
})

const StreamsRowSchema = z.object({
  time_s: NumArray,
  distance_m: NumArray,
  heartrate: NumArray,
  power_w: NumArray,
  velocity_mps: NumArray,
  altitude_m: NumArray,
})

const AthleteRowSchema = z.object({
  id: z.string(),
  locale: z.string().nullable(),
  timezone: z.string().nullable(),
  units: z.string().nullable(),
  sports: z.array(z.string()).nullable(),
  primary_sport: z.string().nullable(),
  hr_max: z.number().nullable(),
  resting_hr: z.number().nullable(),
  ftp_w: z.number().nullable(),
  run_threshold_pace_s_per_km: z.number().nullable(),
  weight_kg: z.union([z.number(), z.string()]).nullable(),
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parses the narrative column (JSON text of AnalysisNarrative). Invalid text counts as missing. */
export function parseStoredNarrative(text: string | null): AnalysisNarrative | null {
  if (text === null) return null
  try {
    const parsed = AnalysisNarrativeSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function toStoredAnalysis(row: unknown): StoredAnalysis | null {
  const parsed = AnalysisRowSchema.safeParse(row)
  if (!parsed.success) return null
  const r = parsed.data
  return {
    id: r.id,
    athleteId: r.athlete_id,
    activityId: r.activity_id,
    kind: r.kind,
    metrics: r.metrics,
    narrative: parseStoredNarrative(r.narrative),
    model: r.model,
    promptVersion: r.prompt_version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

const owner = (athleteId: string) => ({ op: 'eq' as const, column: 'athlete_id', value: athleteId })

/**
 * Reads `id, ai_eligible` of the activity from the base table (no activity data) and throws
 * NotEligibleError for a Strava row of this athlete, ActivityNotFoundError otherwise.
 * @param db unscoped service-role executor.
 */
export async function probeEligibility(db: QueryExecutor, athleteId: string, activityId: string): Promise<never> {
  const row = await db.run({
    kind: 'select',
    table: 'activities',
    columns: 'id,ai_eligible',
    filters: [
      { op: 'eq', column: 'id', value: activityId },
      owner(athleteId),
    ],
    single: true,
  })
  if (isRecord(row) && row.ai_eligible === false) throw new NotEligibleError(activityId)
  throw new ActivityNotFoundError(activityId)
}

/** The athlete's activity from activities_for_ai, or a typed not_found / not_eligible error. */
export async function loadEligibleActivity(db: QueryExecutor, athleteId: string, activityId: string): Promise<ActivityRow> {
  const row = await scopedExecutor(db, athleteId).run({
    kind: 'select',
    table: AI_ACTIVITIES_VIEW,
    columns: ACTIVITY_COLUMNS,
    filters: [{ op: 'eq', column: 'id', value: activityId }, owner(athleteId)],
    single: true,
  })
  if (row === null || row === undefined) return await probeEligibility(db, athleteId, activityId)
  return ActivityRowSchema.parse(row)
}

export async function loadStreams(db: QueryExecutor, athleteId: string, activityId: string): Promise<StreamsInput | null> {
  const row = await scopedExecutor(db, athleteId).run({
    kind: 'select',
    table: AI_STREAMS_VIEW,
    columns: STREAM_COLUMNS,
    filters: [{ op: 'eq', column: 'activity_id', value: activityId }, owner(athleteId)],
    single: true,
  })
  return row === null || row === undefined ? null : StreamsRowSchema.parse(row)
}

export async function loadAthlete(db: QueryExecutor, athleteId: string): Promise<AthleteRow | null> {
  const row = await scopedExecutor(db, athleteId).run({
    kind: 'select',
    table: 'athletes',
    columns: ATHLETE_COLUMNS,
    filters: [{ op: 'eq', column: 'id', value: athleteId }],
    single: true,
  })
  return row === null || row === undefined ? null : AthleteRowSchema.parse(row)
}

/** Planned session completed by this activity (planned vs done), or null. */
export async function loadPlannedSession(
  db: QueryExecutor,
  athleteId: string,
  activityId: string,
): Promise<Record<string, unknown> | null> {
  const row = await scopedExecutor(db, athleteId).run({
    kind: 'select',
    table: 'planned_sessions',
    columns: PLANNED_SESSION_COLUMNS,
    filters: [owner(athleteId), { op: 'eq', column: 'completed_activity_id', value: activityId }],
    limit: 1,
    single: true,
  })
  return isRecord(row) ? row : null
}

/** Cached analysis of the activity for this athlete, or null. */
export async function readCachedAnalysis(db: QueryExecutor, athleteId: string, activityId: string): Promise<StoredAnalysis | null> {
  const row = await scopedExecutor(db, athleteId).run({
    kind: 'select',
    table: 'analyses',
    columns: ANALYSIS_COLUMNS,
    filters: [owner(athleteId), { op: 'eq', column: 'activity_id', value: activityId }, { op: 'eq', column: 'kind', value: ACTIVITY_ANALYSIS_KIND }],
    single: true,
  })
  return row === null || row === undefined ? null : toStoredAnalysis(row)
}

export interface SaveAnalysisInput {
  athleteId: string
  activityId: string
  metrics: Record<string, unknown>
  narrative: AnalysisNarrative | null
  model: string | null
  promptVersion: string | null
}

/**
 * Inserts or replaces the (activity, 'activity') analyses row and returns it. Refuses activities
 * that are missing from activities_for_ai (NotEligibleError for Strava rows).
 * @param db unscoped service-role executor (scoping is applied here).
 */
export async function saveAnalysis(db: QueryExecutor, input: SaveAnalysisInput): Promise<StoredAnalysis> {
  await loadEligibleActivity(db, input.athleteId, input.activityId)
  try {
    await scopedExecutor(db, input.athleteId).run({
      kind: 'upsert',
      table: 'analyses',
      values: {
        athlete_id: input.athleteId,
        activity_id: input.activityId,
        kind: ACTIVITY_ANALYSIS_KIND,
        metrics: input.metrics,
        narrative: input.narrative === null ? null : JSON.stringify(input.narrative),
        model: input.model,
        prompt_version: input.promptVersion,
      },
      onConflict: 'activity_id,kind',
      ignoreDuplicates: false,
    })
  } catch (error) {
    // 23514 check_violation: raised by analyses_assert_ai_eligible for non-eligible activities.
    if (error instanceof DbError && error.code === '23514') throw new NotEligibleError(input.activityId)
    throw error
  }
  const saved = await readCachedAnalysis(db, input.athleteId, input.activityId)
  if (!saved) throw new DbError('analysis row not readable after upsert', 'analyses')
  return saved
}
