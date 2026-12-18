// Workout library seed format (T9). One JSON file holds an array of sessions; the ingest pipeline
// validates every entry with this schema before writing kb_sessions / kb_chunks.

import { z } from 'npm:zod@^4.3.6'

export const SEED_SPORTS = ['running', 'cycling', 'strength'] as const
export const SEED_PHASES = ['base', 'build', 'peak', 'taper', 'any'] as const
export const SEED_INTENSITIES = ['easy', 'moderate', 'hard', 'very_hard'] as const

/** One structured step: time target and/or reps, with an optional target expressed as % of a threshold. */
export const SeedStepSchema = z
  .strictObject({
    duration_min: z.number().positive().max(600).optional(),
    reps: z.number().int().positive().max(50).optional(),
    target: z.string().min(1).max(200).optional(),
    rest: z.string().min(1).max(200).optional(),
    note: z.string().min(1).max(300).optional(),
  })
  .refine((step) => step.duration_min !== undefined || step.reps !== undefined, {
    message: 'step needs duration_min or reps',
  })

export const SeedSessionSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case'),
  sport: z.enum(SEED_SPORTS),
  phase: z.enum(SEED_PHASES).default('any'),
  purpose: z.string().min(1).max(120),
  name: z.strictObject({ es: z.string().min(1).max(120), en: z.string().min(1).max(120) }),
  summary: z.strictObject({ es: z.string().min(1).max(600), en: z.string().min(1).max(600) }),
  duration_min: z.number().int().min(5).max(600),
  intensity: z.enum(SEED_INTENSITIES),
  equipment: z.array(z.string().min(1).max(60)).max(10).default([]),
  steps: z.array(SeedStepSchema).min(1).max(20),
  cues: z.array(z.string().min(1).max(300)).max(8).default([]),
  contraindications: z.array(z.string().min(1).max(300)).max(8).default([]),
  is_seed: z.boolean().default(true),
})

export type SeedSession = z.infer<typeof SeedSessionSchema>

export const SeedFileSchema = z.strictObject({
  sessions: z.array(SeedSessionSchema).min(1),
})

export function validateSeedFile(raw: unknown): z.infer<typeof SeedFileSchema> {
  return SeedFileSchema.parse(raw)
}
