// Minimal structural types for the dependencies injected into the intervals.icu modules.
// The edge functions pass the global `fetch` and a service-role supabase-js client; tests pass the
// doubles from ./testing.ts. Only the query-builder calls these modules use are declared.

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type Row = Record<string, unknown>

export interface DbError {
  message: string
  code?: string
}

export interface DbResponse {
  data: unknown
  error: DbError | null
}

export interface DbFilter extends PromiseLike<DbResponse> {
  select(columns?: string): DbFilter
  eq(column: string, value: unknown): DbFilter
  maybeSingle(): PromiseLike<DbResponse>
  single(): PromiseLike<DbResponse>
}

export interface DbTable {
  select(columns?: string): DbFilter
  insert(values: Row | Row[]): DbFilter
  upsert(values: Row | Row[], options?: { onConflict?: string }): DbFilter
  update(values: Row): DbFilter
  delete(): DbFilter
}

export interface SupabaseLike {
  from(table: string): DbTable
}

export class DbWriteError extends Error {
  constructor(context: string, readonly dbError: DbError) {
    super(`${context}: ${dbError.message}`)
    this.name = 'DbWriteError'
  }

  get code(): string | undefined {
    return this.dbError.code
  }
}

/** Throws on a Supabase error and returns `data`. */
export function unwrap(context: string, response: DbResponse): unknown {
  if (response.error) throw new DbWriteError(context, response.error)
  return response.data
}

export function isRecord(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function asRows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}
