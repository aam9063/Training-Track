// Persistence adapter for the planner: PlanWriter over supabase-js (runtime-narrowed) and the
// athlete prompt context loader over the AI QueryExecutor.

import type { QueryExecutor } from '../ai/db.ts'
import type { AthletePromptContext } from '../ai/prompts/index.ts'
import type { PlanInsert, PlanWriter, PlannedSessionInsert } from './accept.ts'

export class PlannerStoreError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'PlannerStoreError'
    this.table = table
  }
}

interface DbResult {
  data: unknown
  error: { message?: string } | null
}

export interface PlannerBuilder extends PromiseLike<DbResult> {
  select(columns: string): PlannerBuilder
  insert(rows: object | object[]): PlannerBuilder
  in(column: string, values: readonly string[]): PlannerBuilder
  eq(column: string, value: string): PlannerBuilder
  single(): PromiseLike<DbResult>
  maybeSingle(): PromiseLike<DbResult>
}

export interface PlannerDb {
  from(table: string): PlannerBuilder
}

const BUILDER_METHODS = ['select', 'insert', 'in', 'eq', 'single', 'maybeSingle'] as const

function isBuilder(value: unknown): value is PlannerBuilder {
  if (typeof value !== 'object' || value === null) return false
  if (typeof Reflect.get(value, 'then') !== 'function') return false
  return BUILDER_METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

/** Narrows a supabase-js client at runtime (its generic types are too deep to compare). */
export function toPlannerDb(client: unknown): PlannerDb {
  if (typeof client !== 'object' || client === null) throw new PlannerStoreError('client is not an object', 'client')
  const from = Reflect.get(client, 'from')
  if (typeof from !== 'function') throw new PlannerStoreError('client does not expose from()', 'client')
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new PlannerStoreError(`no query builder for ${table}`, table)
      return builder
    },
  }
}

function unwrap(result: DbResult, table: string): unknown {
  if (result.error) throw new PlannerStoreError(result.error.message ?? 'database error', table)
  return result.data
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function rowsOf(data: unknown): Record<string, unknown>[] {
  return Array.isArray(data) ? data.filter(isRecord) : isRecord(data) ? [data] : []
}

export function supabasePlanWriter(db: PlannerDb): PlanWriter {
  return {
    async knownLibraryIds(ids) {
      if (ids.length === 0) return new Set()
      const data = unwrap(await db.from('kb_sessions').select('id').in('id', [...ids]), 'kb_sessions')
      return new Set(rowsOf(data).map((row) => String(row.id)))
    },

    async createPlan(row: PlanInsert) {
      const data = unwrap(await db.from('plans').insert({ ...row }).select('id').single(), 'plans')
      if (!isRecord(data) || typeof data.id !== 'string') throw new PlannerStoreError('plan insert returned no id', 'plans')
      return { id: data.id }
    },

    async createSessions(rows: PlannedSessionInsert[]) {
      if (rows.length === 0) return { ids: [] }
      const data = unwrap(await db.from('planned_sessions').insert(rows.map((row) => ({ ...row }))).select('id'), 'planned_sessions')
      return { ids: rowsOf(data).map((row) => String(row.id)) }
    },
  }
}

export interface AthletePromptProfile {
  context: AthletePromptContext
  locale: 'es' | 'en'
  timezone: string
}

const SPORTS = new Set(['running', 'cycling', 'strength', 'swimming', 'mobility', 'triathlon'])

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function toAthleteProfile(row: Record<string, unknown>): AthletePromptProfile {
  const sports = Array.isArray(row.sports) ? row.sports.filter((s): s is string => typeof s === 'string' && SPORTS.has(s)) : []
  return {
    locale: row.locale === 'en' ? 'en' : 'es',
    timezone: typeof row.timezone === 'string' && row.timezone ? row.timezone : 'Europe/Madrid',
    context: {
      sports,
      primarySport: typeof row.primary_sport === 'string' ? row.primary_sport : null,
      hrMax: num(row.hr_max),
      restingHr: num(row.resting_hr),
      ftpW: num(row.ftp_w),
      runThresholdPaceSPerKm: num(row.run_threshold_pace_s_per_km),
      weightKg: num(row.weight_kg),
      units: row.units === 'imperial' ? 'imperial' : 'metric',
    },
  }
}

const ATHLETE_COLUMNS =
  'sports,primary_sport,hr_max,resting_hr,ftp_w,run_threshold_pace_s_per_km,weight_kg,units,locale,timezone'

export async function loadAthleteProfile(db: QueryExecutor, athleteId: string): Promise<AthletePromptProfile | null> {
  const data = await db.run({
    kind: 'select',
    table: 'athletes',
    columns: ATHLETE_COLUMNS,
    filters: [{ op: 'eq', column: 'id', value: athleteId }],
    single: true,
  })
  const row = rowsOf(data)[0]
  return row ? toAthleteProfile(row) : null
}
