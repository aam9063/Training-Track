// Persistence port of the workout library. The service role writes kb_sessions / kb_chunks and
// calls the search_kb_chunks RPC (which itself requires auth.uid()); tests use an in-memory fake.

import type { KbChunkDraft, KbSessionRow, LibraryLang } from './chunk.ts'

export class LibraryStoreError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'LibraryStoreError'
    this.table = table
  }
}

export interface LibraryChunkRow extends KbChunkDraft {
  session_id: string
  embedding: string | null
  embedding_model: string
}

export interface SearchArgs {
  /** pgvector literal for halfvec(4096), or null for keyword / browse mode. */
  query: string | null
  sport: string | null
  phase: string | null
  maxDurationMin: number | null
  lang: LibraryLang
  limit: number
  /** Keyword fallback text (used when the query embedding is unavailable). */
  text: string | null
}

export interface SearchRow {
  session_id: string
  slug: string
  name: string | null
  summary: string | null
  purpose: string
  sport: string
  phase: string
  duration_min: number | null
  intensity: string | null
  equipment: string[]
  steps: unknown
  cues: unknown
  contraindications: string[]
  chunk_id: string
  content: string
  score: number
}

export interface LibraryStore {
  findSessionId(slug: string): Promise<string | null>
  upsertSession(row: KbSessionRow): Promise<{ id: string }>
  deleteChunks(sessionId: string): Promise<void>
  insertChunks(rows: LibraryChunkRow[]): Promise<void>
  search(args: SearchArgs): Promise<SearchRow[]>
}

interface DbResult {
  data: unknown
  error: { message?: string } | null
}

export interface LibraryBuilder extends PromiseLike<DbResult> {
  select(columns: string): LibraryBuilder
  upsert(row: object, options: { onConflict: string }): LibraryBuilder
  insert(rows: object | object[]): LibraryBuilder
  delete(): LibraryBuilder
  eq(column: string, value: string): LibraryBuilder
  single(): PromiseLike<DbResult>
  maybeSingle(): PromiseLike<DbResult>
}

export interface LibraryDb {
  from(table: 'kb_sessions' | 'kb_chunks'): LibraryBuilder
  rpc(fn: 'search_kb_chunks', args: Record<string, unknown>): PromiseLike<DbResult>
}

const BUILDER_METHODS = ['select', 'upsert', 'insert', 'delete', 'eq', 'single', 'maybeSingle'] as const

function isBuilder(value: unknown): value is LibraryBuilder {
  if (typeof value !== 'object' || value === null) return false
  if (typeof Reflect.get(value, 'then') !== 'function') return false
  return BUILDER_METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

function isThenable(value: unknown): value is PromiseLike<DbResult> {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'then') === 'function'
}

/** Narrows a supabase-js client at runtime (its generic types are too deep to compare). */
export function toLibraryDb(client: unknown): LibraryDb {
  if (typeof client !== 'object' || client === null) throw new LibraryStoreError('client is not an object', 'client')
  const from = Reflect.get(client, 'from')
  const rpc = Reflect.get(client, 'rpc')
  if (typeof from !== 'function' || typeof rpc !== 'function') {
    throw new LibraryStoreError('client does not expose from() and rpc()', 'client')
  }
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new LibraryStoreError(`no query builder for ${table}`, table)
      return builder
    },
    rpc(name, args) {
      const result: unknown = rpc.call(client, name, args)
      if (!isThenable(result)) throw new LibraryStoreError(`rpc ${name} returned no promise`, 'rpc')
      return result
    },
  }
}

function unwrap(result: DbResult, table: string): unknown {
  if (result.error) throw new LibraryStoreError(result.error.message ?? 'database error', table)
  return result.data
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function toSearchRow(value: unknown): SearchRow | null {
  if (!isRecord(value)) return null
  return {
    session_id: str(value.session_id),
    slug: str(value.slug),
    name: strOrNull(value.name),
    summary: strOrNull(value.summary),
    purpose: str(value.purpose),
    sport: str(value.sport),
    phase: str(value.phase),
    duration_min: numOrNull(value.duration_min),
    intensity: strOrNull(value.intensity),
    equipment: stringArray(value.equipment),
    steps: value.steps ?? [],
    cues: value.cues ?? [],
    contraindications: stringArray(value.contraindications),
    chunk_id: str(value.chunk_id),
    content: str(value.content),
    score: numOrNull(value.score) ?? 0,
  }
}

const INSERT_BATCH = 200

export function supabaseLibraryStore(db: LibraryDb): LibraryStore {
  return {
    async findSessionId(slug) {
      const data = unwrap(await db.from('kb_sessions').select('id').eq('slug', slug).maybeSingle(), 'kb_sessions')
      return isRecord(data) && typeof data.id === 'string' ? data.id : null
    },

    async upsertSession(row) {
      const data = unwrap(
        await db.from('kb_sessions').upsert(row, { onConflict: 'slug' }).select('id').single(),
        'kb_sessions',
      )
      if (!isRecord(data) || typeof data.id !== 'string') {
        throw new LibraryStoreError('upsert returned no session id', 'kb_sessions')
      }
      return { id: data.id }
    },

    async deleteChunks(sessionId) {
      unwrap(await db.from('kb_chunks').delete().eq('session_id', sessionId), 'kb_chunks')
    },

    async insertChunks(rows) {
      for (let offset = 0; offset < rows.length; offset += INSERT_BATCH) {
        const batch = rows.slice(offset, offset + INSERT_BATCH).map((row) => ({ ...row }))
        unwrap(await db.from('kb_chunks').insert(batch), 'kb_chunks')
      }
    },

    async search(args) {
      const data = unwrap(
        await db.rpc('search_kb_chunks', {
          p_query: args.query,
          p_sport: args.sport,
          p_phase: args.phase,
          p_max_duration_min: args.maxDurationMin,
          p_lang: args.lang,
          p_limit: args.limit,
          p_text: args.text,
        }),
        'search_kb_chunks',
      )
      if (!Array.isArray(data)) return []
      const rows: SearchRow[] = []
      for (const item of data) {
        const row = toSearchRow(item)
        if (row && row.session_id) rows.push(row)
      }
      return rows
    },
  }
}
