// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DbError, type QuerySpec } from '../ai/db.ts'
import { recordingExecutor } from '../ai/test-helpers.ts'
import {
  ActivityNotFoundError,
  NotEligibleError,
  loadEligibleActivity,
  loadPlannedSession,
  loadStreams,
  parseStoredNarrative,
  readCachedAnalysis,
  saveAnalysis,
} from './persist.ts'
import { ATHLETE, OTHER_ATHLETE, OTHER_RUN_ID, RUN_ID, STRAVA_ID, seededDb, validNarrative } from './fixtures.ts'

const save = (activityId = RUN_ID, narrative: typeof validNarrative | null = validNarrative) => ({
  athleteId: ATHLETE,
  activityId,
  metrics: { version: 'm1', distance_m: 12000 },
  narrative,
  model: 'deepseek-v4-flash',
  promptVersion: 'p1',
})

const ownerFilter = (spec: QuerySpec) =>
  spec.kind !== 'upsert' && spec.filters.some((f) => f.op === 'eq' && 'column' in f && f.column === 'athlete_id' && f.value === ATHLETE)

describe('loadEligibleActivity', () => {
  it('reads the intervals.icu activity through activities_for_ai, scoped to the athlete', async () => {
    const db = seededDb()
    const row = await loadEligibleActivity(db, ATHLETE, RUN_ID)
    expect(row).toMatchObject({ id: RUN_ID, sport: 'running', distance_m: '12000.0' })
    expect(db.specs).toHaveLength(1)
    expect(db.specs[0]).toMatchObject({ kind: 'select', table: 'activities_for_ai', single: true })
    expect(ownerFilter(db.specs[0] as QuerySpec)).toBe(true)
  })

  it('a Strava display-only activity is a typed not_eligible error; only id/ai_eligible are read from the base table', async () => {
    const db = seededDb()
    const error = await loadEligibleActivity(db, ATHLETE, STRAVA_ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NotEligibleError)
    expect(error).toMatchObject({ code: 'not_eligible', activityId: STRAVA_ID })
    expect((error as Error).message).toBe(
      `activity ${STRAVA_ID} is not eligible for AI analysis (Strava data never reaches the AI layer)`,
    )
    const base = db.specs.filter((s) => s.table === 'activities')
    expect(base).toEqual([expect.objectContaining({ kind: 'select', columns: 'id,ai_eligible' })])
    expect(ownerFilter(base[0] as QuerySpec)).toBe(true)
  })

  it("another athlete's activity and an unknown id are not_found", async () => {
    const db = seededDb()
    await expect(loadEligibleActivity(db, ATHLETE, OTHER_RUN_ID)).rejects.toBeInstanceOf(ActivityNotFoundError)
    await expect(loadEligibleActivity(db, ATHLETE, '00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('loadStreams / loadPlannedSession', () => {
  it('reads streams only through activity_streams_for_ai (Strava streams are invisible)', async () => {
    const db = seededDb()
    const streams = await loadStreams(db, ATHLETE, RUN_ID)
    expect(streams?.heartrate?.length).toBe(3601)
    expect(await loadStreams(db, ATHLETE, STRAVA_ID)).toBeNull()
    expect(db.specs.every((s) => s.table === 'activity_streams_for_ai' && ownerFilter(s))).toBe(true)
  })

  it('returns the planned session completed by the activity', async () => {
    const db = seededDb()
    db.tables.planned_sessions?.push({ athlete_id: ATHLETE, completed_activity_id: RUN_ID, title: 'Rodaje', sport: 'running', duration_min: 60 })
    expect(await loadPlannedSession(db, ATHLETE, RUN_ID)).toMatchObject({ title: 'Rodaje', duration_min: 60 })
    expect(await loadPlannedSession(db, OTHER_ATHLETE, RUN_ID)).toBeNull()
  })
})

describe('readCachedAnalysis / saveAnalysis', () => {
  it('cache miss returns null; save inserts, a second save replaces the same row', async () => {
    const db = seededDb()
    expect(await readCachedAnalysis(db, ATHLETE, RUN_ID)).toBeNull()
    const first = await saveAnalysis(db, save())
    expect(first).toMatchObject({
      athleteId: ATHLETE,
      activityId: RUN_ID,
      kind: 'activity',
      metrics: { version: 'm1', distance_m: 12000 },
      narrative: validNarrative,
      model: 'deepseek-v4-flash',
      promptVersion: 'p1',
    })
    const second = await saveAnalysis(db, { ...save(), promptVersion: 'p2', narrative: null })
    expect(second.id).toBe(first.id)
    expect(second).toMatchObject({ promptVersion: 'p2', narrative: null })
    expect(db.tables.analyses).toHaveLength(1)
    expect(db.tables.analyses?.[0]).toMatchObject({ kind: 'activity', narrative: null, prompt_version: 'p2' })
    expect(await readCachedAnalysis(db, ATHLETE, RUN_ID)).toEqual(second)
  })

  it('stores the narrative as JSON text and upserts on (activity_id, kind) with the owner set', async () => {
    const db = seededDb()
    await saveAnalysis(db, save())
    expect(db.tables.analyses?.[0]?.narrative).toBe(JSON.stringify(validNarrative))
    const upsert = db.specs.find((s) => s.kind === 'upsert')
    expect(upsert).toMatchObject({ table: 'analyses', onConflict: 'activity_id,kind', ignoreDuplicates: false, values: { athlete_id: ATHLETE } })
  })

  it("is scoped by athlete: another athlete's cached row is never returned", async () => {
    const db = seededDb()
    db.tables.analyses?.push({
      id: 'x', athlete_id: OTHER_ATHLETE, activity_id: RUN_ID, kind: 'activity', metrics: {}, narrative: null,
      model: null, prompt_version: null, created_at: 'c', updated_at: 'u',
    })
    expect(await readCachedAnalysis(db, ATHLETE, RUN_ID)).toBeNull()
    expect(db.specs.every(ownerFilter)).toBe(true)
  })

  it('refuses a Strava activity before writing and leaves analyses unchanged', async () => {
    const db = seededDb()
    await expect(saveAnalysis(db, save(STRAVA_ID))).rejects.toBeInstanceOf(NotEligibleError)
    expect(db.tables.analyses).toEqual([])
    expect(db.specs.some((s) => s.kind === 'upsert')).toBe(false)
  })

  it('maps the eligibility trigger (check_violation 23514) to NotEligibleError', async () => {
    const db = recordingExecutor((spec) => {
      if (spec.kind === 'upsert') throw new DbError('analyses: activity is not AI-eligible', 'analyses', '23514')
      return { id: RUN_ID, athlete_id: ATHLETE, sport: 'running', started_at: '2026-12-14T08:00:00Z' }
    })
    await expect(saveAnalysis(db, save())).rejects.toBeInstanceOf(NotEligibleError)
  })

  it('treats a stored narrative that no longer matches the schema as missing', () => {
    expect(parseStoredNarrative(JSON.stringify(validNarrative))).toEqual(validNarrative)
    expect(parseStoredNarrative('{"summary":"x"}')).toBeNull()
    expect(parseStoredNarrative('not json')).toBeNull()
    expect(parseStoredNarrative(null)).toBeNull()
  })
})
