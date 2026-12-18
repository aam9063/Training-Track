// Library search as the chat tool sees it (`LibrarySearchFn` from _shared/ai/tools.ts).
// Vector search when the query can be embedded; keyword search when it cannot (no key, provider
// down), so the assistant still finds sessions instead of failing the turn.

import type { LibrarySearchFn } from '../ai/tools.ts'
import { silentLogger, type Logger } from '../ai/logger.ts'
import { embedTexts, type Embedder } from './embed.ts'
import type { LibraryStore, SearchRow } from './store.ts'

export interface LibrarySearchDeps {
  store: LibraryStore
  ai: () => Embedder
  logger?: Logger
}

export interface LibrarySessionView {
  id: string
  slug: string
  sport: string
  phase: string
  purpose: string
  name: string | null
  summary: string | null
  duration_min: number | null
  intensity: string | null
  equipment: string[]
  steps: unknown
  /** 1 = perfect cosine match, 0 = keyword / browse mode. */
  score: number
}

export function dedupeBySession(rows: readonly SearchRow[]): SearchRow[] {
  const seen = new Set<string>()
  const out: SearchRow[] = []
  for (const row of rows) {
    if (seen.has(row.session_id)) continue
    seen.add(row.session_id)
    out.push(row)
  }
  return out
}

export function toSessionView(row: SearchRow): LibrarySessionView {
  return {
    id: row.session_id,
    slug: row.slug,
    sport: row.sport,
    phase: row.phase,
    purpose: row.purpose,
    name: row.name,
    summary: row.summary,
    duration_min: row.duration_min,
    intensity: row.intensity,
    equipment: row.equipment,
    steps: row.steps,
    score: row.score,
  }
}

export function makeLibrarySearch(deps: LibrarySearchDeps): LibrarySearchFn {
  return async (args, ctx) => {
    const limit = args.limit ?? 5
    let query: string | null = null
    try {
      const [embedded] = await embedTexts(deps.ai(), [args.query])
      query = embedded?.vector ?? null
    } catch (error) {
      const logger = deps.logger ?? silentLogger
      logger.warn('library.search_keyword_fallback', {
        message: error instanceof Error ? error.message : 'unknown',
      })
    }

    const rows = await deps.store.search({
      query,
      sport: args.sport ?? null,
      phase: args.phase ?? null,
      maxDurationMin: args.max_duration_min ?? null,
      lang: ctx.locale,
      limit,
      text: query === null ? args.query : null,
    })

    return dedupeBySession(rows).slice(0, limit).map(toSessionView)
  }
}
