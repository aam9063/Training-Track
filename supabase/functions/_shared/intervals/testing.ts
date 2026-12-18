// Test doubles for the intervals.icu modules: a routed fetch and an in-memory Supabase client.
// Only imported by *.test.ts files.
import type { DbError, DbFilter, DbResponse, DbTable, FetchLike, Row, SupabaseLike } from './types.ts'

export interface FakeRoute {
  method: string
  /** Exact URL without query string, or a RegExp tested against the full URL. */
  url: string | RegExp
  status?: number
  json?: unknown
  headers?: Record<string, string>
  /** Remove the route after its first match (lets tests script 401 -> 200 sequences). */
  once?: boolean
}

export interface FakeCall {
  method: string
  url: string
  headers: Record<string, string>
  body: string
}

export function fakeFetch(routes: FakeRoute[]) {
  const pending = [...routes]
  const calls: FakeCall[] = []
  const fn: FetchLike = (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((value, name) => { headers[name] = value })
    const body = typeof init?.body === 'string' ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : ''
    calls.push({ method, url: input, headers, body })
    const bare = input.split('?')[0]
    const index = pending.findIndex((route) =>
      route.method === method && (typeof route.url === 'string' ? route.url === bare : route.url.test(input)))
    if (index < 0) return Promise.resolve(new Response(`no fake route for ${method} ${input}`, { status: 599 }))
    const route = pending[index]!
    if (route.once) pending.splice(index, 1)
    const status = route.status ?? 200
    const payload = route.json === undefined ? null : JSON.stringify(route.json)
    return Promise.resolve(new Response(payload, { status, headers: { 'content-type': 'application/json', ...route.headers } }))
  }
  return { fn, calls }
}

type Op = 'select' | 'insert' | 'upsert' | 'update' | 'delete'

export interface FakeDbOptions {
  /** Unique constraints per table, each a list of column names. */
  uniques?: Record<string, string[][]>
  /** Tables whose primary key is not `id` (no id is generated). */
  keyless?: string[]
}

export class FakeDb implements SupabaseLike {
  readonly tables: Record<string, Row[]> = {}
  readonly log: Array<{ table: string; op: Op }> = []
  private seq = 0

  constructor(private readonly options: FakeDbOptions = {}) {}

  seed(table: string, rows: Row[]): void {
    this.rows(table).push(...rows.map((row) => ({ ...row })))
  }

  rows(table: string): Row[] {
    this.tables[table] ??= []
    return this.tables[table]
  }

  from(table: string): DbTable {
    const start = (op: Op, payload?: Row | Row[], onConflict?: string) => new FakeQuery(this, table, op, payload, onConflict)
    return {
      select: () => start('select'),
      insert: (values) => start('insert', values),
      upsert: (values, options) => start('upsert', values, options?.onConflict),
      update: (values) => start('update', values),
      delete: () => start('delete'),
    }
  }

  nextId(): string {
    this.seq += 1
    return `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`
  }

  violation(table: string, candidate: Row, ignore?: Row): DbError | null {
    for (const columns of this.options.uniques?.[table] ?? []) {
      const clash = this.rows(table).some((row) => row !== ignore && columns.every((c) => candidate[c] != null && row[c] === candidate[c]))
      if (clash) return { code: '23505', message: `duplicate key value violates unique constraint (${columns.join(', ')})` }
    }
    return null
  }

  generatesId(table: string): boolean {
    return !(this.options.keyless ?? []).includes(table)
  }
}

class FakeQuery implements DbFilter {
  private readonly filters: Array<[string, unknown]> = []
  private mode: 'many' | 'single' | 'maybe' = 'many'

  constructor(
    private readonly db: FakeDb,
    private readonly table: string,
    private readonly op: Op,
    private readonly payload?: Row | Row[],
    private readonly onConflict?: string,
  ) {}

  select(): DbFilter { return this }

  eq(column: string, value: unknown): DbFilter {
    this.filters.push([column, value])
    return this
  }

  maybeSingle(): PromiseLike<DbResponse> {
    this.mode = 'maybe'
    return this
  }

  single(): PromiseLike<DbResponse> {
    this.mode = 'single'
    return this
  }

  then<R1 = DbResponse, R2 = never>(
    onfulfilled?: ((value: DbResponse) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected)
  }

  private matches(row: Row): boolean {
    return this.filters.every(([column, value]) => row[column] === value)
  }

  private run(): DbResponse {
    this.db.log.push({ table: this.table, op: this.op })
    const rows = this.db.rows(this.table)
    let result: Row[] = []
    const list = this.payload === undefined ? [] : Array.isArray(this.payload) ? this.payload : [this.payload]
    if (this.op === 'select') {
      result = rows.filter((row) => this.matches(row))
    } else if (this.op === 'insert' || this.op === 'upsert') {
      const keys = this.onConflict ? this.onConflict.split(',').map((c) => c.trim()) : []
      for (const input of list) {
        const existing = this.op === 'upsert' ? rows.find((row) => keys.every((k) => row[k] === input[k])) : undefined
        if (existing) {
          const merged = { ...existing, ...input }
          const error = this.db.violation(this.table, merged, existing)
          if (error) return { data: null, error }
          Object.assign(existing, input)
          result.push(existing)
        } else {
          const created: Row = { ...input }
          if (this.db.generatesId(this.table) && created.id === undefined) created.id = this.db.nextId()
          const error = this.db.violation(this.table, created)
          if (error) return { data: null, error }
          rows.push(created)
          result.push(created)
        }
      }
    } else if (this.op === 'update') {
      for (const row of rows.filter((r) => this.matches(r))) {
        Object.assign(row, list[0])
        result.push(row)
      }
    } else {
      const keep = rows.filter((row) => !this.matches(row))
      result = rows.filter((row) => this.matches(row))
      rows.splice(0, rows.length, ...keep)
    }
    const copies = result.map((row) => ({ ...row }))
    if (this.mode === 'many') return { data: copies, error: null }
    if (copies.length > 1) return { data: null, error: { message: 'multiple rows returned' } }
    if (copies.length === 0 && this.mode === 'single') return { data: null, error: { message: 'no rows returned' } }
    return { data: copies[0] ?? null, error: null }
  }
}
