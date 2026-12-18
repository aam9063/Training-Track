// Chat tools: zod argument schemas, OpenAI tool definitions and a dispatcher that runs them
// through an injected QueryExecutor. Every query is bound to the authenticated athlete id from
// the context (never from the model's arguments) and checked by `scopedExecutor`. Activities and
// streams are read only from the `*_for_ai` views. Write tools return proposals; they never write.

import { z, type ZodType } from './deps.ts'
import type { ChatMessage, ToolDefinition } from './client.ts'
import {
  AI_ACTIVITIES_VIEW,
  AI_STREAMS_VIEW,
  ScopeViolationError,
  scopedExecutor,
  type Filter,
  type QueryExecutor,
} from './db.ts'
import { TOOL_DESCRIPTIONS, type Locale, type ToolName } from './prompts/index.ts'
import { IsoDate, PlanDraftSchema, SESSION_SPORTS, toModelJsonSchema, type PlanDraft } from './validate.ts'

const ACTIVITY_SPORTS = ['running', 'cycling', 'swimming', 'strength', 'walking', 'hiking', 'other'] as const
const LIBRARY_PHASES = ['base', 'build', 'peak', 'taper', 'any'] as const

/** Summary columns sent to the model (no polyline: large and not useful to the LLM). */
export const ACTIVITY_COLUMNS =
  'id,sport,name,started_at,duration_s,distance_m,elevation_gain_m,avg_hr,max_hr,avg_power_w,avg_speed_mps,avg_pace_s_per_km,training_load,calories,cadence'
export const PLANNED_SESSION_COLUMNS =
  'id,plan_id,scheduled_date,sport,title,purpose,duration_min,intensity,status,library_session_id,completed_activity_id'
export const LIBRARY_COLUMNS =
  'id,slug,sport,phase,purpose,name_es,name_en,summary_es,summary_en,duration_min,intensity,equipment,langs'
export const WELLNESS_COLUMNS =
  'hr_max,resting_hr,ftp_w,run_threshold_pace_s_per_km,weight_kg,sports,primary_sport,units'

export const MAX_CALENDAR_DAYS = 62
const MAX_ARGUMENT_CHARS = 60_000

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

// ─── Argument schemas (strict: the model cannot pass athlete_id or extra fields) ───

export const GetActivitiesArgs = z
  .strictObject({
    from: IsoDate.optional(),
    to: IsoDate.optional(),
    sport: z.enum(ACTIVITY_SPORTS).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .refine((a) => !a.from || !a.to || a.from <= a.to, { message: 'from must be on or before to' })

export const GetActivityArgs = z.strictObject({ activity_id: z.uuid() })

export const GetCalendarArgs = z
  .strictObject({ from: IsoDate, to: IsoDate })
  .refine((a) => a.from <= a.to, { message: 'from must be on or before to' })
  .refine((a) => daysBetween(a.from, a.to) <= MAX_CALENDAR_DAYS, {
    message: `range must be at most ${MAX_CALENDAR_DAYS} days`,
  })

export const SearchLibraryArgs = z.strictObject({
  query: z.string().min(1).max(200),
  sport: z.enum(SESSION_SPORTS).optional(),
  phase: z.enum(LIBRARY_PHASES).optional(),
  max_duration_min: z.number().int().min(5).max(1440).optional(),
  limit: z.number().int().min(1).max(10).default(5),
})

export const GetWellnessArgs = z.strictObject({})

export const ProposePlanArgs = PlanDraftSchema

export const MoveSessionArgs = z.strictObject({
  session_id: z.uuid(),
  new_date: IsoDate,
  reason: z.string().max(300).optional(),
})

const TOOL_SCHEMAS: Readonly<Record<ToolName, ZodType>> = {
  get_activities: GetActivitiesArgs,
  get_activity: GetActivityArgs,
  get_calendar: GetCalendarArgs,
  search_library: SearchLibraryArgs,
  get_wellness: GetWellnessArgs,
  propose_plan: ProposePlanArgs,
  move_session: MoveSessionArgs,
}

export const TOOL_NAMES = Object.keys(TOOL_SCHEMAS) as ToolName[]
export const READ_TOOLS: readonly ToolName[] = ['get_activities', 'get_activity', 'get_calendar', 'search_library', 'get_wellness']
export const PROPOSAL_TOOLS: readonly ToolName[] = ['propose_plan', 'move_session']

/** OpenAI `tools` array for chat requests. */
export function toolDefinitions(names: readonly ToolName[] = TOOL_NAMES): ToolDefinition[] {
  return names.map((name) => ({
    type: 'function',
    function: { name, description: TOOL_DESCRIPTIONS[name], parameters: toModelJsonSchema(TOOL_SCHEMAS[name]) },
  }))
}

// ─── Results ────────────────────────────────────────────────────────────────

export type Proposal =
  | { type: 'proposal'; kind: 'plan_draft'; applied: false; plan: PlanDraft }
  | {
      type: 'proposal'
      kind: 'move_session'
      applied: false
      session_id: string
      title: string
      from_date: string
      to_date: string
      reason: string | null
    }

export type ToolErrorCode =
  | 'unknown_tool'
  | 'invalid_arguments'
  | 'not_found'
  | 'invalid_library_session'
  | 'invalid_state'
  | 'internal'

export type ToolResult =
  | { ok: true; tool: ToolName; data: unknown; proposal?: Proposal }
  | { ok: false; tool: string; error: { code: ToolErrorCode; message: string } }

/** Custom search (T9 hybrid vector + filter retrieval). Receives a scoped executor. */
export type LibrarySearchFn = (
  args: z.infer<typeof SearchLibraryArgs>,
  ctx: { db: QueryExecutor; locale: Locale },
) => Promise<unknown[]>

export interface ToolContext {
  /** Authenticated athlete id (from the verified JWT), never from model output. */
  athleteId: string
  /** Executor for the caller's Supabase client; wrapped in `scopedExecutor` by the dispatcher. */
  db: QueryExecutor
  locale: Locale
  /** Overrides the default filter + text search of the library (T9). */
  searchLibrary?: LibrarySearchFn
}

export interface ToolCallInput {
  name: string
  /** JSON string as sent by the model. */
  arguments: string
}

class ToolFailure extends Error {
  readonly code: ToolErrorCode
  constructor(code: ToolErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : []
}

function asRow(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** Keeps letters, digits and spaces so terms are safe inside a PostgREST `or=(...)` expression. */
export function libraryTextFilter(query: string): Filter | null {
  const terms = query
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3)
    .slice(0, 5)
  if (terms.length === 0) return null
  const columns = ['name_es', 'name_en', 'purpose', 'summary_es', 'summary_en']
  return { op: 'or', value: terms.flatMap((t) => columns.map((c) => `${c}.ilike.%${t}%`)).join(',') }
}

// ─── Handlers ───────────────────────────────────────────────────────────────

type Handler = (args: unknown, db: QueryExecutor, ctx: ToolContext) => Promise<{ data: unknown; proposal?: Proposal }>

const handlers: Readonly<Record<ToolName, Handler>> = {
  async get_activities(raw, db, ctx) {
    const args = GetActivitiesArgs.parse(raw)
    const filters: Filter[] = [{ op: 'eq', column: 'athlete_id', value: ctx.athleteId }]
    if (args.from) filters.push({ op: 'gte', column: 'started_at', value: `${args.from}T00:00:00Z` })
    if (args.to) filters.push({ op: 'lte', column: 'started_at', value: `${args.to}T23:59:59.999Z` })
    if (args.sport) filters.push({ op: 'eq', column: 'sport', value: args.sport })
    const rows = await db.run({
      kind: 'select',
      table: AI_ACTIVITIES_VIEW,
      columns: ACTIVITY_COLUMNS,
      filters,
      order: { column: 'started_at', ascending: false },
      limit: args.limit,
    })
    return { data: { activities: asRows(rows) } }
  },

  async get_activity(raw, db, ctx) {
    const args = GetActivityArgs.parse(raw)
    const owner: Filter = { op: 'eq', column: 'athlete_id', value: ctx.athleteId }
    const [activity, analysis, stream] = await Promise.all([
      db.run({
        kind: 'select',
        table: AI_ACTIVITIES_VIEW,
        columns: ACTIVITY_COLUMNS,
        filters: [{ op: 'eq', column: 'id', value: args.activity_id }, owner],
        single: true,
      }),
      db.run({
        kind: 'select',
        table: 'analyses',
        columns: 'metrics,narrative,prompt_version,created_at',
        filters: [{ op: 'eq', column: 'activity_id', value: args.activity_id }, owner, { op: 'eq', column: 'kind', value: 'activity' }],
        single: true,
      }),
      db.run({
        kind: 'select',
        table: AI_STREAMS_VIEW,
        columns: 'activity_id',
        filters: [{ op: 'eq', column: 'activity_id', value: args.activity_id }, owner],
        single: true,
      }),
    ])
    const row = asRow(activity)
    if (!row) throw new ToolFailure('not_found', 'activity not found or not available to the assistant')
    const analysisRow = asRow(analysis)
    return {
      data: {
        activity: row,
        has_streams: asRow(stream) !== null,
        analysis: analysisRow
          ? { metrics: analysisRow.metrics ?? null, narrative: analysisRow.narrative ?? null }
          : null,
      },
    }
  },

  async get_calendar(raw, db, ctx) {
    const args = GetCalendarArgs.parse(raw)
    const owner: Filter = { op: 'eq', column: 'athlete_id', value: ctx.athleteId }
    const [planned, done] = await Promise.all([
      db.run({
        kind: 'select',
        table: 'planned_sessions',
        columns: PLANNED_SESSION_COLUMNS,
        filters: [
          owner,
          { op: 'gte', column: 'scheduled_date', value: args.from },
          { op: 'lte', column: 'scheduled_date', value: args.to },
        ],
        order: { column: 'scheduled_date', ascending: true },
        limit: 200,
      }),
      db.run({
        kind: 'select',
        table: AI_ACTIVITIES_VIEW,
        columns: ACTIVITY_COLUMNS,
        filters: [
          owner,
          { op: 'gte', column: 'started_at', value: `${args.from}T00:00:00Z` },
          { op: 'lte', column: 'started_at', value: `${args.to}T23:59:59.999Z` },
        ],
        order: { column: 'started_at', ascending: true },
        limit: 200,
      }),
    ])
    return { data: { from: args.from, to: args.to, planned_sessions: asRows(planned), activities: asRows(done) } }
  },

  async search_library(raw, db, ctx) {
    const args = SearchLibraryArgs.parse(raw)
    if (ctx.searchLibrary) return { data: { sessions: await ctx.searchLibrary(args, { db, locale: ctx.locale }) } }
    const filters: Filter[] = []
    if (args.sport) filters.push({ op: 'eq', column: 'sport', value: args.sport })
    if (args.phase) filters.push({ op: 'in', column: 'phase', value: [args.phase, 'any'] })
    if (args.max_duration_min) filters.push({ op: 'lte', column: 'duration_min', value: args.max_duration_min })
    const text = libraryTextFilter(args.query)
    if (text) filters.push(text)
    const rows = asRows(
      await db.run({ kind: 'select', table: 'kb_sessions', columns: LIBRARY_COLUMNS, filters, limit: args.limit }),
    )
    const other: Locale = ctx.locale === 'es' ? 'en' : 'es'
    return {
      data: {
        sessions: rows.map((row) => ({
          id: row.id,
          sport: row.sport,
          phase: row.phase,
          purpose: row.purpose,
          name: row[`name_${ctx.locale}`] ?? row[`name_${other}`] ?? null,
          summary: row[`summary_${ctx.locale}`] ?? row[`summary_${other}`] ?? null,
          duration_min: row.duration_min ?? null,
          intensity: row.intensity ?? null,
          equipment: row.equipment ?? [],
        })),
      },
    }
  },

  async get_wellness(raw, db, ctx) {
    GetWellnessArgs.parse(raw)
    const profile = await db.run({
      kind: 'select',
      table: 'athletes',
      columns: WELLNESS_COLUMNS,
      filters: [{ op: 'eq', column: 'id', value: ctx.athleteId }],
      single: true,
    })
    // Daily wellness (HRV, sleep, resting HR trend) arrives with the intervals.icu sync (T5).
    return { data: { profile: asRow(profile), daily: null } }
  },

  async propose_plan(raw, db) {
    const plan = ProposePlanArgs.parse(raw)
    const ids = [...new Set(plan.sessions.map((s) => s.library_session_id))]
    const found = asRows(
      await db.run({ kind: 'select', table: 'kb_sessions', columns: 'id', filters: [{ op: 'in', column: 'id', value: ids }] }),
    )
    const known = new Set(found.map((row) => String(row.id)))
    const missing = ids.filter((id) => !known.has(id))
    if (missing.length > 0) {
      throw new ToolFailure('invalid_library_session', `unknown library_session_id: ${missing.slice(0, 10).join(', ')}`)
    }
    const proposal: Proposal = { type: 'proposal', kind: 'plan_draft', applied: false, plan }
    return { data: { status: 'awaiting_athlete_confirmation', sessions: plan.sessions.length }, proposal }
  },

  async move_session(raw, db, ctx) {
    const args = MoveSessionArgs.parse(raw)
    const row = asRow(
      await db.run({
        kind: 'select',
        table: 'planned_sessions',
        columns: 'id,scheduled_date,title,status',
        filters: [
          { op: 'eq', column: 'id', value: args.session_id },
          { op: 'eq', column: 'athlete_id', value: ctx.athleteId },
        ],
        single: true,
      }),
    )
    if (!row) throw new ToolFailure('not_found', 'planned session not found')
    if (row.status !== 'planned') throw new ToolFailure('invalid_state', `session is ${String(row.status)}, only planned sessions can move`)
    const fromDate = String(row.scheduled_date)
    if (fromDate === args.new_date) throw new ToolFailure('invalid_state', 'session is already on that date')
    const proposal: Proposal = {
      type: 'proposal',
      kind: 'move_session',
      applied: false,
      session_id: args.session_id,
      title: String(row.title ?? ''),
      from_date: fromDate,
      to_date: args.new_date,
      reason: args.reason ?? null,
    }
    return { data: { status: 'awaiting_athlete_confirmation' }, proposal }
  },
}

function isToolName(name: string): name is ToolName {
  return Object.prototype.hasOwnProperty.call(handlers, name)
}

/**
 * Runs one model tool call. Argument and data errors come back as `ok: false` results so they can
 * be returned to the model; a ScopeViolationError (a programming bug) is rethrown.
 */
export async function dispatchToolCall(call: ToolCallInput, ctx: ToolContext): Promise<ToolResult> {
  if (!isToolName(call.name)) {
    return { ok: false, tool: call.name, error: { code: 'unknown_tool', message: `unknown tool ${call.name}` } }
  }
  const tool = call.name
  if (call.arguments.length > MAX_ARGUMENT_CHARS) {
    return { ok: false, tool, error: { code: 'invalid_arguments', message: 'arguments too large' } }
  }
  let raw: unknown
  try {
    raw = call.arguments.trim() === '' ? {} : JSON.parse(call.arguments)
  } catch {
    return { ok: false, tool, error: { code: 'invalid_arguments', message: 'arguments are not valid JSON' } }
  }
  const schemaCheck = TOOL_SCHEMAS[tool].safeParse(raw)
  if (!schemaCheck.success) {
    const message = schemaCheck.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ')
    return { ok: false, tool, error: { code: 'invalid_arguments', message } }
  }
  const db = scopedExecutor(ctx.db, ctx.athleteId)
  try {
    const { data, proposal } = await handlers[tool](raw, db, ctx)
    return proposal ? { ok: true, tool, data, proposal } : { ok: true, tool, data }
  } catch (error) {
    if (error instanceof ScopeViolationError) throw error
    if (error instanceof ToolFailure) return { ok: false, tool, error: { code: error.code, message: error.message } }
    return { ok: false, tool, error: { code: 'internal', message: 'the data could not be loaded' } }
  }
}

/** `tool` message for the next model turn. Proposals are summarised; the client renders them. */
export function toolResultMessage(toolCallId: string, result: ToolResult): ChatMessage {
  const payload = result.ok
    ? { ok: true, data: result.data, ...(result.proposal ? { proposal: result.proposal } : {}) }
    : { ok: false, error: result.error }
  return { role: 'tool', tool_call_id: toolCallId, content: JSON.stringify(payload) }
}
