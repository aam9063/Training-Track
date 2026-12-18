// Idempotent library ingestion: validate seed sessions, upsert kb_sessions by slug, replace their
// chunks and store embeddings. An embedding failure does not drop the session: chunks are stored
// with a null embedding so keyword search still finds them.

import { EMBEDDING_MODEL } from '../ai/models.ts'
import { silentLogger, type Logger } from '../ai/logger.ts'
import { sessionToRows, type KbChunkDraft } from './chunk.ts'
import { embedTexts, type Embedder } from './embed.ts'
import { SeedSessionSchema, type SeedSession } from './schema.ts'
import type { LibraryChunkRow, LibraryStore } from './store.ts'

export type IngestStatus = 'created' | 'updated' | 'validated' | 'error'

export interface IngestResult {
  slug: string | null
  status: IngestStatus
  chunks: number
  embedded: number
  error?: string
}

export interface IngestCounts {
  created: number
  updated: number
  validated: number
  errors: number
  chunks: number
  embedded: number
}

export interface IngestDeps {
  store: LibraryStore
  /** Lazy so a missing API key only fails when embeddings are actually requested. */
  ai: () => Embedder
  logger?: Logger
}

function slugOf(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null
  const value = Reflect.get(raw, 'slug')
  return typeof value === 'string' ? value : null
}

async function embedDrafts(deps: IngestDeps, drafts: KbChunkDraft[]): Promise<{ vectors: (string | null)[]; model: string }> {
  try {
    const embedded = await embedTexts(deps.ai(), drafts.map((chunk) => chunk.content))
    return { vectors: embedded.map((item) => item.vector), model: embedded[0]?.model ?? EMBEDDING_MODEL }
  } catch (error) {
    const logger = deps.logger ?? silentLogger
    logger.warn('library.embed_failed', { message: error instanceof Error ? error.message : 'unknown' })
    return { vectors: drafts.map(() => null), model: EMBEDDING_MODEL }
  }
}

export async function ingestSessions(
  deps: IngestDeps,
  rawSessions: readonly unknown[],
  options: { dryRun?: boolean } = {},
): Promise<{ results: IngestResult[]; counts: IngestCounts }> {
  const results: IngestResult[] = []

  for (const raw of rawSessions) {
    const slug = slugOf(raw)
    const parsed = SeedSessionSchema.safeParse(raw)
    if (!parsed.success) {
      results.push({
        slug,
        status: 'error',
        chunks: 0,
        embedded: 0,
        error: parsed.error.issues.map((issue) => `${issue.path.join('.') || 'session'}: ${issue.message}`).join('; '),
      })
      continue
    }
    const session: SeedSession = parsed.data

    if (options.dryRun) {
      const { chunks } = sessionToRows(session)
      results.push({ slug: session.slug, status: 'validated', chunks: chunks.length, embedded: 0 })
      continue
    }

    try {
      const { session: row, chunks } = sessionToRows(session)
      const existingId = await deps.store.findSessionId(row.slug)
      const { id } = await deps.store.upsertSession(row)

      const { vectors, model } = await embedDrafts(deps, chunks)
      const chunkRows: LibraryChunkRow[] = chunks.map((chunk, index) => ({
        ...chunk,
        session_id: id,
        embedding: vectors[index] ?? null,
        embedding_model: model,
      }))

      await deps.store.deleteChunks(id)
      await deps.store.insertChunks(chunkRows)

      results.push({
        slug: row.slug,
        status: existingId ? 'updated' : 'created',
        chunks: chunkRows.length,
        embedded: vectors.filter((vector) => vector !== null).length,
      })
    } catch (error) {
      results.push({
        slug: session.slug,
        status: 'error',
        chunks: 0,
        embedded: 0,
        error: error instanceof Error ? error.message : 'unknown error',
      })
    }
  }

  const counts: IngestCounts = {
    created: results.filter((r) => r.status === 'created').length,
    updated: results.filter((r) => r.status === 'updated').length,
    validated: results.filter((r) => r.status === 'validated').length,
    errors: results.filter((r) => r.status === 'error').length,
    chunks: results.reduce((total, r) => total + r.chunks, 0),
    embedded: results.reduce((total, r) => total + r.embedded, 0),
  }

  return { results, counts }
}
