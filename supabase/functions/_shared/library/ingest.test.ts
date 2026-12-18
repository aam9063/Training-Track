import { describe, expect, it } from 'vitest'
import type { AiClient, EmbedResult } from '../ai/client.ts'
import { EMBEDDING_DIMENSIONS } from '../ai/models.ts'
import { ingestSessions } from './ingest.ts'
import type { LibraryChunkRow, LibraryStore, SearchArgs, SearchRow } from './store.ts'
import type { KbSessionRow } from './chunk.ts'

class FakeStore implements LibraryStore {
  sessions = new Map<string, { id: string; row: KbSessionRow }>()
  chunks = new Map<string, LibraryChunkRow[]>()
  private nextId = 1

  async findSessionId(slug: string): Promise<string | null> {
    return this.sessions.get(slug)?.id ?? null
  }
  async upsertSession(row: KbSessionRow): Promise<{ id: string }> {
    const existing = this.sessions.get(row.slug)
    const id = existing?.id ?? `session-${this.nextId++}`
    this.sessions.set(row.slug, { id, row })
    return { id }
  }
  async deleteChunks(sessionId: string): Promise<void> {
    this.chunks.set(sessionId, [])
  }
  async insertChunks(rows: LibraryChunkRow[]): Promise<void> {
    for (const row of rows) {
      const current = this.chunks.get(row.session_id) ?? []
      current.push(row)
      this.chunks.set(row.session_id, current)
    }
  }
  async search(_args: SearchArgs): Promise<SearchRow[]> {
    return []
  }
}

function fakeAi(options: { fail?: boolean; model?: string } = {}): AiClient {
  return {
    async embed(input: string | string[]): Promise<EmbedResult> {
      if (options.fail) throw new Error('provider down')
      const texts = typeof input === 'string' ? [input] : input
      return {
        embeddings: texts.map(() => Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.01)),
        model: options.model ?? 'qwen3-embedding',
        usage: { promptTokens: texts.length },
      }
    },
  } as unknown as AiClient
}

const session = (slug: string) => ({
  slug,
  sport: 'running',
  phase: 'base',
  purpose: 'Aerobic base',
  name: { es: 'Rodaje', en: 'Easy run' },
  summary: { es: 'Suave', en: 'Easy' },
  duration_min: 40,
  intensity: 'easy',
  equipment: ['running-shoes'],
  steps: [{ duration_min: 40, target: '60-70% HR max' }],
  cues: [],
  contraindications: [],
})

describe('ingestSessions', () => {
  it('creates a session with embedded chunks and reports counts', async () => {
    const store = new FakeStore()
    const outcome = await ingestSessions({ store, ai: () => fakeAi() }, [session('easy-40')])
    expect(outcome.counts.created).toBe(1)
    expect(outcome.counts.embedded).toBe(4)
    const stored = [...store.sessions.values()][0]
    expect(stored?.row.slug).toBe('easy-40')
    const chunks = stored ? store.chunks.get(stored.id) ?? [] : []
    expect(chunks).toHaveLength(4)
    expect(chunks.every((c) => c.embedding?.startsWith('['))).toBe(true)
    expect(chunks.every((c) => c.embedding_model === 'qwen3-embedding')).toBe(true)
  })

  it('is idempotent: re-ingesting updates the same session and replaces its chunks', async () => {
    const store = new FakeStore()
    const deps = { store, ai: () => fakeAi() }
    await ingestSessions(deps, [session('easy-40')])
    const second = await ingestSessions(deps, [session('easy-40')])
    expect(second.counts.updated).toBe(1)
    expect(second.counts.created).toBe(0)
    expect(store.sessions.size).toBe(1)
    const stored = [...store.sessions.values()][0]
    expect(stored ? store.chunks.get(stored.id)?.length : 0).toBe(4)
  })

  it('dryRun validates without writing', async () => {
    const store = new FakeStore()
    const outcome = await ingestSessions({ store, ai: () => fakeAi() }, [session('easy-40')], { dryRun: true })
    expect(outcome.counts.validated).toBe(1)
    expect(store.sessions.size).toBe(0)
  })

  it('reports invalid sessions without touching valid ones', async () => {
    const store = new FakeStore()
    const outcome = await ingestSessions({ store, ai: () => fakeAi() }, [{ slug: 'broken' }, session('easy-40')])
    expect(outcome.counts.errors).toBe(1)
    expect(outcome.counts.created).toBe(1)
    expect(outcome.results[0]?.error).toBeTruthy()
  })

  it('keeps the session with null embeddings when the provider fails', async () => {
    const store = new FakeStore()
    const outcome = await ingestSessions({ store, ai: () => fakeAi({ fail: true }) }, [session('easy-40')])
    expect(outcome.counts.created).toBe(1)
    expect(outcome.counts.embedded).toBe(0)
    const stored = [...store.sessions.values()][0]
    const chunks = stored ? store.chunks.get(stored.id) ?? [] : []
    expect(chunks).toHaveLength(4)
    expect(chunks.every((c) => c.embedding === null)).toBe(true)
  })
})
