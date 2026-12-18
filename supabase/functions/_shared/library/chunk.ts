// Pure mapping of one seed session to its kb_sessions row and kb_chunks text chunks.
// Chunks are written per language: 0 = name + summary + purpose, 1 = the structured steps,
// 2 = cues + contraindications (only when present).

import type { SeedSession } from './schema.ts'

export type LibraryLang = 'es' | 'en'

export interface KbSessionRow {
  slug: string
  sport: SeedSession['sport']
  phase: SeedSession['phase']
  purpose: string
  name_es: string
  name_en: string
  summary_es: string
  summary_en: string
  duration_min: number
  intensity: SeedSession['intensity']
  equipment: string[]
  steps: SeedSession['steps']
  cues: string[]
  contraindications: string[]
  langs: LibraryLang[]
  is_seed: boolean
}

export interface KbChunkDraft {
  lang: LibraryLang
  chunk_index: number
  content: string
  tokens: number
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4))
}

export function stepsToText(steps: SeedSession['steps']): string {
  return steps
    .map((step, index) => {
      const parts: string[] = []
      if (step.reps !== undefined) parts.push(`${step.reps}x`)
      if (step.duration_min !== undefined) parts.push(`${step.duration_min} min`)
      if (step.target) parts.push(`@ ${step.target}`)
      if (step.rest) parts.push(`rest ${step.rest}`)
      if (step.note) parts.push(`(${step.note})`)
      return `${index + 1}. ${parts.join(' ')}`
    })
    .join('\n')
}

export function sessionToRows(session: SeedSession): { session: KbSessionRow; chunks: KbChunkDraft[] } {
  const row: KbSessionRow = {
    slug: session.slug,
    sport: session.sport,
    phase: session.phase,
    purpose: session.purpose,
    name_es: session.name.es,
    name_en: session.name.en,
    summary_es: session.summary.es,
    summary_en: session.summary.en,
    duration_min: session.duration_min,
    intensity: session.intensity,
    equipment: session.equipment,
    steps: session.steps,
    cues: session.cues,
    contraindications: session.contraindications,
    langs: ['es', 'en'],
    is_seed: session.is_seed,
  }

  const chunks: KbChunkDraft[] = []
  for (const lang of row.langs) {
    const name = lang === 'es' ? session.name.es : session.name.en
    const summary = lang === 'es' ? session.summary.es : session.summary.en
    const header = `${name}. ${session.sport} ${session.phase} ${session.duration_min} min ${session.intensity}. ${summary} ${session.purpose}`
    chunks.push({ lang, chunk_index: 0, content: header, tokens: estimateTokens(header) })

    const steps = stepsToText(session.steps)
    chunks.push({ lang, chunk_index: 1, content: `${name}: ${steps}`, tokens: estimateTokens(steps) })

    const extra = [...session.cues, ...session.contraindications].join(' ').trim()
    if (extra) {
      chunks.push({ lang, chunk_index: 2, content: `${name}: ${extra}`, tokens: estimateTokens(extra) })
    }
  }

  return { session: row, chunks }
}
