// Test-only fixtures and an in-memory database for the analysis module (never imported at runtime).

import { DbError, type Filter, type QueryExecutor, type QuerySpec } from '../ai/db.ts'
import type { ActivityInput, StreamsInput } from './metrics.ts'

export const ATHLETE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const OTHER_ATHLETE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
export const RUN_ID = 'a0aa0000-0000-4000-8000-000000000001'
export const RIDE_ID = 'a0aa0000-0000-4000-8000-000000000002'
export const STRAVA_ID = 'a5aa0000-0000-4000-8000-000000000001'
export const OTHER_RUN_ID = 'a0bb0000-0000-4000-8000-000000000001'

export interface SampleSpec {
  /** Seconds this segment lasts (one sample per second). */
  seconds: number
  hr?: number | null
  speed?: number | null
  power?: number | null
  /** Metres climbed over the segment (linear). */
  climb?: number
}

/** 1 Hz streams built from segments; distance integrates speed, altitude integrates climb. */
export function buildStreams(segments: SampleSpec[], options: { startAltitude?: number } = {}): Required<StreamsInput> {
  const time: number[] = []
  const dist: number[] = []
  const hr: (number | null)[] = []
  const speed: (number | null)[] = []
  const power: (number | null)[] = []
  const alt: number[] = []
  let t = 0
  let d = 0
  let a = options.startAltitude ?? 100
  for (const seg of segments) {
    for (let k = 0; k < seg.seconds; k++) {
      time.push(t)
      dist.push(Math.round(d * 10) / 10)
      hr.push(seg.hr ?? null)
      speed.push(seg.speed ?? null)
      power.push(seg.power ?? null)
      alt.push(Math.round(a * 10) / 10)
      t += 1
      d += seg.speed ?? 0
      a += (seg.climb ?? 0) / seg.seconds
    }
  }
  // Final sample closes the last second.
  time.push(t)
  dist.push(Math.round(d * 10) / 10)
  hr.push(hr[hr.length - 1] ?? null)
  speed.push(speed[speed.length - 1] ?? null)
  power.push(power[power.length - 1] ?? null)
  alt.push(Math.round(a * 10) / 10)
  return { time_s: time, distance_m: dist, heartrate: hr, velocity_mps: speed, power_w: power, altitude_m: alt }
}

/** 60 min steady run at 3.33 m/s (5:00 /km) whose HR drifts from 145 to 158 bpm, with a 30 m climb. */
export function steadyRunStreams(): Required<StreamsInput> {
  return buildStreams([
    { seconds: 600, hr: 145, speed: 10 / 3, climb: 15 },
    { seconds: 1200, hr: 148, speed: 10 / 3, climb: -15 },
    { seconds: 1200, hr: 155, speed: 10 / 3, climb: 15 },
    { seconds: 600, hr: 158, speed: 10 / 3, climb: 0 },
  ])
}

export const runActivity: ActivityInput & { athlete_id: string } = {
  id: RUN_ID,
  athlete_id: ATHLETE,
  sport: 'running',
  started_at: '2026-12-14T08:00:00Z',
  duration_s: 3600,
  distance_m: '12000.0',
  elevation_gain_m: '30.0',
  avg_hr: 152,
  max_hr: 158,
  avg_power_w: null,
  avg_speed_mps: '3.333',
  training_load: '70.0',
}

/** 90 min ride: 45 min at 180 W / HR 130, 45 min at 180 W / HR 141, 9 m/s. */
export function rideStreams(): Required<StreamsInput> {
  return buildStreams([
    { seconds: 2700, hr: 130, speed: 9, power: 180 },
    { seconds: 2700, hr: 141, speed: 9, power: 180 },
  ])
}

export const rideActivity: ActivityInput & { athlete_id: string } = {
  id: RIDE_ID,
  athlete_id: ATHLETE,
  sport: 'cycling',
  started_at: '2026-12-13T09:00:00Z',
  duration_s: 5400,
  distance_m: 48600,
  elevation_gain_m: null,
  avg_hr: 136,
  max_hr: 141,
  avg_power_w: 180,
  avg_speed_mps: 9,
  training_load: null,
}

export const athleteRow = {
  id: ATHLETE,
  locale: 'es',
  timezone: 'Europe/Madrid',
  units: 'metric',
  sports: ['running', 'cycling'],
  primary_sport: 'running',
  hr_max: 190,
  resting_hr: 50,
  ftp_w: 250,
  run_threshold_pace_s_per_km: 270,
  weight_kg: '68.50',
}

export const validNarrative = {
  summary: 'Rodaje continuo de 12 km a 5:00 min/km con 152 ppm de media.',
  highlights: ['Ritmo estable en todos los kilómetros.'],
  cautions: ['Desacoplamiento aeróbico del 6,45 %.'],
  next_step: 'Mantén los rodajes suaves en zona 2.',
}

// ─── In-memory database ─────────────────────────────────────────────────────

type Row = Record<string, unknown>

function matches(row: Row, filters: Filter[]): boolean {
  return filters.every((f) => {
    if (f.op === 'or') return true
    const value = row[f.column]
    if (f.op === 'eq') return value === f.value
    if (f.op === 'gte') return String(value) >= String(f.value)
    if (f.op === 'lte') return String(value) <= String(f.value)
    if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(value as string)
    return true
  })
}

function pick(row: Row, columns: string): Row {
  if (columns === '*') return { ...row }
  const out: Row = {}
  for (const c of columns.split(',')) out[c.trim()] = row[c.trim()] ?? null
  return out
}

/** PostgREST-like store: views derived from activities.ai_eligible, the analyses eligibility trigger
 * (check_violation 23514) and unique keys for upserts. */
export class MemoryDb implements QueryExecutor {
  readonly tables: Record<string, Row[]> = {
    activities: [],
    activity_streams: [],
    athletes: [],
    planned_sessions: [],
    analyses: [],
    ai_usage: [],
  }
  readonly specs: QuerySpec[] = []
  private seq = 0
  private clock = Date.parse('2026-12-14T10:00:00Z')

  constructor(seed: Partial<Record<string, Row[]>> = {}) {
    for (const [table, rows] of Object.entries(seed)) this.tables[table] = (rows ?? []).map((r) => ({ ...r }))
  }

  private rowsOf(table: string): Row[] {
    const eligible = new Set(this.tables.activities?.filter((a) => a.source === 'intervals_icu').map((a) => a.id))
    if (table === 'activities_for_ai') return (this.tables.activities ?? []).filter((a) => eligible.has(a.id))
    if (table === 'activity_streams_for_ai') return (this.tables.activity_streams ?? []).filter((s) => eligible.has(s.activity_id))
    if (table === 'activities') return (this.tables.activities ?? []).map((a) => ({ ...a, ai_eligible: a.source === 'intervals_icu' }))
    const rows = this.tables[table]
    if (!rows) throw new DbError(`unknown table ${table}`, table)
    return rows
  }

  async run(spec: QuerySpec): Promise<unknown> {
    this.specs.push(spec)
    await Promise.resolve()
    if (spec.kind === 'select') {
      let rows = this.rowsOf(spec.table).filter((r) => matches(r, spec.filters))
      if (spec.limit !== undefined) rows = rows.slice(0, spec.limit)
      const out = rows.map((r) => pick(r, spec.columns))
      if (spec.single) {
        if (out.length > 1) throw new DbError('multiple rows for maybeSingle', spec.table, 'PGRST116')
        return out[0] ?? null
      }
      return out
    }
    const rows = this.rowsOf(spec.table)
    if (spec.kind === 'upsert') {
      if (spec.table === 'analyses' && spec.values.activity_id !== null) {
        const ok = this.tables.activities?.some(
          (a) => a.id === spec.values.activity_id && a.athlete_id === spec.values.athlete_id && a.source === 'intervals_icu',
        )
        if (!ok) throw new DbError('analyses: activity is not AI-eligible', 'analyses', '23514')
      }
      const keys = spec.onConflict.split(',')
      const existing = rows.find((r) => keys.every((k) => r[k] === spec.values[k]))
      const now = new Date((this.clock += 1000)).toISOString()
      if (existing) {
        if (!spec.ignoreDuplicates) Object.assign(existing, spec.values, { updated_at: now })
      } else {
        rows.push({ id: `row-${++this.seq}`, created_at: now, updated_at: now, ...spec.values })
      }
      return null
    }
    const hit = rows.filter((r) => matches(r, spec.filters))
    for (const r of hit) Object.assign(r, spec.values)
    return hit.map((r) => pick(r, spec.returning))
  }
}

export function seededDb(): MemoryDb {
  const run = steadyRunStreams()
  return new MemoryDb({
    athletes: [athleteRow, { ...athleteRow, id: OTHER_ATHLETE }],
    activities: [
      { ...runActivity, provider: 'intervals_icu', source: 'intervals_icu' },
      { ...rideActivity, provider: 'intervals_icu', source: 'intervals_icu' },
      { ...runActivity, id: STRAVA_ID, provider: 'strava', source: 'strava_display' },
      { ...runActivity, id: OTHER_RUN_ID, athlete_id: OTHER_ATHLETE, provider: 'intervals_icu', source: 'intervals_icu' },
    ],
    activity_streams: [
      { activity_id: RUN_ID, athlete_id: ATHLETE, ...run },
      { activity_id: RIDE_ID, athlete_id: ATHLETE, ...rideStreams() },
      { activity_id: STRAVA_ID, athlete_id: ATHLETE, ...run },
    ],
  })
}

export function completionResponse(content: string | null, options: { model?: string; promptTokens?: number; completionTokens?: number } = {}): Response {
  return new Response(
    JSON.stringify({
      id: 'cmpl-1',
      model: options.model ?? 'deepseek-v4-flash',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: options.promptTokens ?? 900, completion_tokens: options.completionTokens ?? 120 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}
