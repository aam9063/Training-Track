import { describe, expect, it } from 'vitest'
import type { AiClient, EmbedResult } from '../ai/client.ts'
import { EMBEDDING_DIMENSIONS } from '../ai/models.ts'
import { dedupeBySession, makeLibrarySearch } from './search.ts'
import type { LibraryStore, SearchArgs, SearchRow } from './store.ts'

class RecordingStore implements LibraryStore {
  lastArgs: SearchArgs | null = null
  rows: SearchRow[] = []
  async findSessionId(): Promise<string | null> {
    return null
  }
  async upsertSession(): Promise<{ id: string }> {
    return { id: 'x' }
  }
  async deleteChunks(): Promise<void> {}
  async insertChunks(): Promise<void> {}
  async search(args: SearchArgs): Promise<SearchRow[]> {
    this.lastArgs = args
    return this.rows
  }
}

function row(sessionId: string, slug: string, score: number): SearchRow {
  return {
    session_id: sessionId,
    slug,
    name: 'Easy run',
    summary: 'Easy aerobic run',
    purpose: 'Aerobic base',
    sport: 'running',
    phase: 'base',
    duration_min: 40,
    intensity: 'easy',
    equipment: ['running-shoes'],
    steps: [{ duration_min: 40 }],
    cues: [],
    contraindications: [],
    chunk_id: `${slug}-0`,
    content: 'content',
    score,
  }
}

const ctx = { db: { run: async () => [] }, locale: 'es' as const }

function ai(options: { fail?: boolean } = {}): Pick<AiClient, 'embed'> {
  return {
    async embed(input: string | string[]): Promise<EmbedResult> {
      if (options.fail) throw new Error('no key')
      const texts = typeof input === 'string' ? [input] : input
      return {
        embeddings: texts.map(() => Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.02)),
        model: 'qwen3-embedding',
        usage: { promptTokens: texts.length },
      }
    },
  } as Pick<AiClient, 'embed'>
}

describe('makeLibrarySearch', () => {
  it('embeds the query and searches by vector with the tool filters', async () => {
    const store = new RecordingStore()
    store.rows = [row('s1', 'easy-run-40', 0.91)]
    const search = makeLibrarySearch({ store, ai: () => ai() as AiClient })

    const sessions = await search({ query: 'easy aerobic run', sport: 'running', phase: 'base', max_duration_min: 60, limit: 3 }, ctx)

    expect(store.lastArgs).toMatchObject({ sport: 'running', phase: 'base', maxDurationMin: 60, lang: 'es', limit: 3, text: null })
    expect(store.lastArgs?.query?.startsWith('[')).toBe(true)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ id: 's1', slug: 'easy-run-40', name: 'Easy run', duration_min: 40 })
  })

  it('falls back to keyword search when the embedding call fails', async () => {
    const store = new RecordingStore()
    store.rows = [row('s1', 'easy-run-40', 0)]
    const search = makeLibrarySearch({ store, ai: () => ai({ fail: true }) as AiClient })

    const sessions = await search({ query: 'rodaje suave', limit: 5 }, ctx)

    expect(store.lastArgs).toMatchObject({ query: null, text: 'rodaje suave', limit: 5 })
    expect(sessions).toHaveLength(1)
  })

  it('dedupes chunks of the same session keeping the first (best) row', async () => {
    const rows = [row('s1', 'easy-run-40', 0.9), row('s1', 'easy-run-40', 0.5), row('s2', 'tempo-40', 0.8)]
    expect(dedupeBySession(rows).map((r) => r.session_id)).toEqual(['s1', 's2'])
  })
})
