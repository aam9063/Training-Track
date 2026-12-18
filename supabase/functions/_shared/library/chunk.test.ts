import { describe, expect, it } from 'vitest'
import sample from '../../../seeds/library/sample-sessions.json'
import { sessionToRows, stepsToText, estimateTokens } from './chunk.ts'
import { SeedFileSchema, SeedSessionSchema } from './schema.ts'

describe('seed schema', () => {
  it('validates the sample library file', () => {
    const parsed = SeedFileSchema.parse(sample)
    expect(parsed.sessions.length).toBe(12)
    const slugs = new Set(parsed.sessions.map((s) => s.slug))
    expect(slugs.size).toBe(12)
    const sports = new Set(parsed.sessions.map((s) => s.sport))
    expect([...sports].sort()).toEqual(['cycling', 'running', 'strength'])
    for (const session of parsed.sessions) {
      expect(session.name.es.length).toBeGreaterThan(0)
      expect(session.name.en.length).toBeGreaterThan(0)
      expect(session.steps.length).toBeGreaterThan(0)
    }
  })

  it('rejects a step with neither duration nor reps and a bad slug', () => {
    const base = SeedFileSchema.parse(sample).sessions[0]
    expect(base).toBeDefined()
    const badStep = { ...base, steps: [{ target: '60% FTP' }] }
    expect(SeedSessionSchema.safeParse(badStep).success).toBe(false)
    expect(SeedSessionSchema.safeParse({ ...base, slug: 'Bad Slug' }).success).toBe(false)
  })
})

describe('sessionToRows', () => {
  const parsed = SeedFileSchema.parse(sample)
  const first = parsed.sessions[0]
  if (!first) throw new Error('sample library is empty')

  it('maps the session row for both languages', () => {
    const { session } = sessionToRows(first)
    expect(session.slug).toBe(first.slug)
    expect(session.name_es).toBe(first.name.es)
    expect(session.name_en).toBe(first.name.en)
    expect(session.langs).toEqual(['es', 'en'])
    expect(session.is_seed).toBe(true)
  })

  it('builds per-language chunks with stable indexes', () => {
    const { chunks } = sessionToRows(first)
    const es = chunks.filter((c) => c.lang === 'es').map((c) => c.chunk_index)
    const en = chunks.filter((c) => c.lang === 'en').map((c) => c.chunk_index)
    expect(es).toEqual([0, 1, 2])
    expect(en).toEqual([0, 1, 2])
    const header = chunks.find((c) => c.lang === 'es' && c.chunk_index === 0)
    expect(header?.content).toContain(first.name.es)
    expect(header?.content).toContain(first.purpose)
    const steps = chunks.find((c) => c.lang === 'en' && c.chunk_index === 1)
    expect(steps?.content).toContain(first.name.en)
  })

  it('formats steps and estimates tokens', () => {
    const text = stepsToText([{ reps: 3, duration_min: 15, target: '88-94% FTP', rest: '5 min' }])
    expect(text).toBe('1. 3x 15 min @ 88-94% FTP rest 5 min')
    expect(estimateTokens('abcd')).toBe(1)
    expect(estimateTokens('abcdefgh')).toBe(2)
  })

  it('skips the cues chunk when there are no cues or contraindications', () => {
    const quiet = { ...first, cues: [], contraindications: [] }
    const { chunks } = sessionToRows(quiet)
    expect(chunks.filter((c) => c.chunk_index === 2)).toHaveLength(0)
  })
})
