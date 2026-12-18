// Database port of the AI module. Tools and quotas describe each query as a plain `QuerySpec`
// and run it through an injected `QueryExecutor`, so tests can assert table names and filters
// without a database, and the scope guard can reject any query that is not bound to the
// authenticated athlete or that touches a base table the AI layer must never read.

export type FilterOp = 'eq' | 'gte' | 'lte' | 'in' | 'ilike'

export type Filter =
  | { op: FilterOp; column: string; value: string | number | boolean | readonly (string | number)[] }
  /** PostgREST `or=(...)` expression; build it only from sanitized values. */
  | { op: 'or'; value: string }

export interface SelectSpec {
  kind: 'select'
  table: string
  columns: string
  filters: Filter[]
  order?: { column: string; ascending: boolean }
  limit?: number
  /** `maybeSingle()`: returns one row or null. */
  single?: boolean
}

export interface UpsertSpec {
  kind: 'upsert'
  table: string
  values: Record<string, unknown>
  onConflict: string
  ignoreDuplicates: boolean
}

export interface UpdateSpec {
  kind: 'update'
  table: string
  values: Record<string, unknown>
  filters: Filter[]
  /** Columns returned for the updated rows (used to detect compare-and-swap misses). */
  returning: string
}

export type QuerySpec = SelectSpec | UpsertSpec | UpdateSpec

export interface QueryExecutor {
  run(spec: QuerySpec): Promise<unknown>
}

export class DbError extends Error {
  readonly table: string
  readonly code: string | null
  constructor(message: string, table: string, code: string | null = null) {
    super(message)
    this.name = 'DbError'
    this.table = table
    this.code = code
  }
}

/** The AI layer reads activities only through these views (T4: Strava rows never reach the model). */
export const AI_ACTIVITIES_VIEW = 'activities_for_ai'
export const AI_STREAMS_VIEW = 'activity_streams_for_ai'

/** Base tables the AI layer must never query. */
export const FORBIDDEN_AI_TABLES: ReadonlySet<string> = new Set(['activities', 'activity_streams', 'connection_secrets', 'connections'])

/** Tables (and views) owned by one athlete, with the column that holds the owner id. */
export const ATHLETE_SCOPED_TABLES: Readonly<Record<string, string>> = {
  athletes: 'id',
  [AI_ACTIVITIES_VIEW]: 'athlete_id',
  [AI_STREAMS_VIEW]: 'athlete_id',
  plans: 'athlete_id',
  planned_sessions: 'athlete_id',
  analyses: 'athlete_id',
  chat_threads: 'athlete_id',
  chat_messages: 'athlete_id',
  ai_usage: 'athlete_id',
}

/** Shared, read-only library tables (no owner). */
export const SHARED_READ_TABLES: ReadonlySet<string> = new Set(['kb_sessions', 'kb_chunks'])

export class ScopeViolationError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'ScopeViolationError'
    this.table = table
  }
}

function hasOwnerFilter(filters: Filter[], column: string, athleteId: string): boolean {
  return filters.some((f) => f.op === 'eq' && 'column' in f && f.column === column && f.value === athleteId)
}

/** Throws unless the spec is bound to `athleteId` (or reads the shared library). */
export function assertScoped(spec: QuerySpec, athleteId: string): void {
  const { table } = spec
  if (FORBIDDEN_AI_TABLES.has(table)) {
    throw new ScopeViolationError(`AI layer may not access ${table}; use ${AI_ACTIVITIES_VIEW}/${AI_STREAMS_VIEW}`, table)
  }
  if (SHARED_READ_TABLES.has(table)) {
    if (spec.kind !== 'select') throw new ScopeViolationError(`${table} is read-only for the AI layer`, table)
    return
  }
  const ownerColumn = ATHLETE_SCOPED_TABLES[table]
  if (!ownerColumn) throw new ScopeViolationError(`table ${table} is not allowed in the AI layer`, table)
  if (spec.kind === 'upsert') {
    if (spec.values[ownerColumn] !== athleteId) {
      throw new ScopeViolationError(`upsert on ${table} must set ${ownerColumn} to the authenticated athlete`, table)
    }
    return
  }
  if (!hasOwnerFilter(spec.filters, ownerColumn, athleteId)) {
    throw new ScopeViolationError(`query on ${table} must filter ${ownerColumn} = authenticated athlete`, table)
  }
}

/** Wraps an executor so every query is checked against the authenticated athlete first. */
export function scopedExecutor(inner: QueryExecutor, athleteId: string): QueryExecutor {
  if (!athleteId) throw new ScopeViolationError('athlete id is required', '*')
  return {
    async run(spec) {
      assertScoped(spec, athleteId)
      return await inner.run(spec)
    },
  }
}

// ─── supabase-js adapter ────────────────────────────────────────────────────
// Structural subset of supabase-js v2 used here. Pass an untyped `createClient(...)` instance
// (a client typed with `Database` may need `as unknown as SupabaseLike`).

export interface PostgrestResult {
  data: unknown
  error: { message: string; code?: string } | null
}

export interface SupabaseFilterBuilder extends PromiseLike<PostgrestResult> {
  eq(column: string, value: unknown): SupabaseFilterBuilder
  gte(column: string, value: unknown): SupabaseFilterBuilder
  lte(column: string, value: unknown): SupabaseFilterBuilder
  in(column: string, values: readonly unknown[]): SupabaseFilterBuilder
  ilike(column: string, pattern: string): SupabaseFilterBuilder
  or(filters: string): SupabaseFilterBuilder
  order(column: string, options: { ascending: boolean }): SupabaseFilterBuilder
  limit(count: number): SupabaseFilterBuilder
  select(columns: string): SupabaseFilterBuilder
  maybeSingle(): PromiseLike<PostgrestResult>
}

export interface SupabaseLike {
  from(table: string): {
    select(columns: string): SupabaseFilterBuilder
    update(values: Record<string, unknown>): SupabaseFilterBuilder
    upsert(
      values: Record<string, unknown>,
      options: { onConflict: string; ignoreDuplicates: boolean },
    ): SupabaseFilterBuilder
  }
}

function applyFilters(builder: SupabaseFilterBuilder, filters: Filter[]): SupabaseFilterBuilder {
  let b = builder
  for (const f of filters) {
    if (f.op === 'or') b = b.or(f.value)
    else if (f.op === 'eq') b = b.eq(f.column, f.value)
    else if (f.op === 'gte') b = b.gte(f.column, f.value)
    else if (f.op === 'lte') b = b.lte(f.column, f.value)
    else if (f.op === 'ilike') b = b.ilike(f.column, String(f.value))
    else if (f.op === 'in') b = b.in(f.column, Array.isArray(f.value) ? f.value : [f.value])
  }
  return b
}

export function supabaseExecutor(client: SupabaseLike): QueryExecutor {
  return {
    async run(spec) {
      let result: PostgrestResult
      if (spec.kind === 'select') {
        let b = applyFilters(client.from(spec.table).select(spec.columns), spec.filters)
        if (spec.order) b = b.order(spec.order.column, { ascending: spec.order.ascending })
        if (spec.limit !== undefined) b = b.limit(spec.limit)
        result = spec.single ? await b.maybeSingle() : await b
      } else if (spec.kind === 'upsert') {
        result = await client
          .from(spec.table)
          .upsert(spec.values, { onConflict: spec.onConflict, ignoreDuplicates: spec.ignoreDuplicates })
      } else {
        result = await applyFilters(client.from(spec.table).update(spec.values), spec.filters).select(spec.returning)
      }
      if (result.error) throw new DbError(result.error.message, spec.table, result.error.code ?? null)
      return result.data
    },
  }
}
