// Structured outputs: zod schemas for what the model must return, a typed failure the caller
// can retry once on, and `generateStructured`, which does that single retry with feedback.

import { z, type ZodType } from './deps.ts'
import type { AiClient, CallOptions, ChatMessage, ChatRequest, Usage } from './client.ts'
import { AiError } from './errors.ts'
import { structuredRetryMessage, type Locale } from './prompts/index.ts'

// ─── Shared field schemas ───────────────────────────────────────────────────

/** YYYY-MM-DD that is a real calendar date. */
export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'not a valid calendar date')

export const SESSION_SPORTS = ['running', 'cycling', 'strength', 'swimming', 'mobility'] as const
export const PLAN_SPORTS = ['running', 'cycling', 'strength', 'triathlon'] as const

/** One step of a structured workout; targets are relative to the athlete's thresholds. */
export const PlanStepSchema = z.strictObject({
  kind: z.enum(['warmup', 'work', 'recovery', 'cooldown', 'strength', 'other']),
  duration_min: z.number().positive().max(600).nullable(),
  distance_m: z.number().positive().max(300_000).nullable(),
  repeat: z.number().int().min(1).max(50).nullable(),
  target: z
    .strictObject({
      metric: z.enum(['hr_max_pct', 'threshold_pace_pct', 'ftp_pct', 'rpe']),
      low: z.number().positive().max(200),
      high: z.number().positive().max(200),
    })
    .nullable(),
  notes: z.string().max(300).nullable(),
})

export const PlanSessionDraftSchema = z.strictObject({
  date: IsoDate,
  sport: z.enum(SESSION_SPORTS),
  title: z.string().min(1).max(120),
  purpose: z.string().min(1).max(500),
  duration_min: z.number().int().min(1).max(1440),
  intensity: z.enum(['recovery', 'easy', 'moderate', 'hard', 'very_hard']),
  /** S6: every generated session cites its library source. */
  library_session_id: z.uuid(),
  steps: z.array(PlanStepSchema).max(40),
  rationale: z.string().max(500),
})

export const PlanDraftSchema = z
  .strictObject({
    title: z.string().min(1).max(120),
    sport: z.enum(PLAN_SPORTS),
    goal_type: z.string().max(80).nullable(),
    goal_date: IsoDate.nullable(),
    start_date: IsoDate,
    end_date: IsoDate,
    summary: z.string().min(1).max(2000),
    sessions: z.array(PlanSessionDraftSchema).min(1).max(400),
  })
  .superRefine((plan, ctx) => {
    if (plan.end_date < plan.start_date) {
      ctx.addIssue({ code: 'custom', path: ['end_date'], message: 'end_date is before start_date' })
    }
    plan.sessions.forEach((session, index) => {
      if (session.date < plan.start_date || session.date > plan.end_date) {
        ctx.addIssue({ code: 'custom', path: ['sessions', index, 'date'], message: 'session date outside the plan range' })
      }
    })
  })

export type PlanDraft = z.infer<typeof PlanDraftSchema>
export type PlanSessionDraft = z.infer<typeof PlanSessionDraftSchema>

/** Narrative envelope for activity/load analyses. Numbers come from code (S8); the model explains. */
export const AnalysisNarrativeSchema = z.strictObject({
  summary: z.string().min(1).max(1200),
  highlights: z.array(z.string().min(1).max(300)).max(5),
  cautions: z.array(z.string().min(1).max(300)).max(5),
  next_step: z.string().max(400).nullable(),
})

export type AnalysisNarrative = z.infer<typeof AnalysisNarrativeSchema>

// ─── Validation ─────────────────────────────────────────────────────────────

export class StructuredOutputError extends Error {
  readonly schemaName: string
  /** Human-readable issues (`path: message`), safe to feed back to the model. */
  readonly issues: string[]
  /** First 500 chars of what the model returned (never logged: it may contain user text). */
  readonly rawPreview: string
  /** Attempts made by `generateStructured` (1 for a direct `parseStructuredOutput`). */
  readonly attempts: number
  /** True when one more generation attempt is allowed. */
  readonly retryable: boolean

  constructor(schemaName: string, issues: string[], raw: string, attempts = 1) {
    super(`model output does not match ${schemaName}: ${issues.slice(0, 5).join('; ')}`)
    this.name = 'StructuredOutputError'
    this.schemaName = schemaName
    this.issues = issues
    this.rawPreview = raw.slice(0, 500)
    this.attempts = attempts
    this.retryable = attempts < 2
  }
}

/** Strips ```json fences some models add around JSON. */
function stripFences(text: string): string {
  const trimmed = text.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return fenced?.[1] ?? trimmed
}

/** Parses JSON text (or an already-parsed value) against `schema`, or throws StructuredOutputError. */
export function parseStructuredOutput<T>(schema: ZodType<T>, schemaName: string, raw: unknown): T {
  let value: unknown = raw
  const rawText = typeof raw === 'string' ? raw : JSON.stringify(raw) ?? ''
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(stripFences(raw))
    } catch {
      throw new StructuredOutputError(schemaName, ['output is not valid JSON'], rawText)
    }
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    throw new StructuredOutputError(schemaName, issues, rawText)
  }
  return parsed.data
}

/** JSON Schema for `response_format: json_schema` / tool parameters (no `$schema` key). */
export function toModelJsonSchema(schema: ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>
  delete json.$schema
  return json
}

// ─── Generation with one retry ──────────────────────────────────────────────

export interface GenerateStructuredInput<T> {
  client: AiClient
  schema: ZodType<T>
  /** Name sent as `json_schema.name` (letters, digits, `_`). */
  schemaName: string
  messages: ChatMessage[]
  locale: Locale
  request?: Omit<ChatRequest, 'messages' | 'responseFormat' | 'tools' | 'toolChoice'>
  callOptions?: CallOptions
}

export interface GenerateStructuredResult<T> {
  data: T
  attempts: number
  model: string | null
  usage: Usage
}

/**
 * Calls the model with `response_format: json_schema` (deepseek-v4-flash accepts it without tools)
 * and validates the answer. On a validation failure it retries once, sending back the issues;
 * a second failure throws StructuredOutputError with `retryable: false`.
 */
export async function generateStructured<T>(input: GenerateStructuredInput<T>): Promise<GenerateStructuredResult<T>> {
  const schemaJson = toModelJsonSchema(input.schema)
  const messages: ChatMessage[] = [...input.messages]
  const usage: Usage = { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 }
  let lastError: StructuredOutputError | null = null

  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await input.client.chatCompletion(
      {
        ...input.request,
        messages,
        responseFormat: { type: 'json_schema', json_schema: { name: input.schemaName, schema: schemaJson, strict: true } },
      },
      input.callOptions,
    )
    if (result.usage) {
      usage.promptTokens += result.usage.promptTokens
      usage.completionTokens += result.usage.completionTokens
      usage.reasoningTokens += result.usage.reasoningTokens
    }
    if (!result.content) {
      if (result.finishReason === 'length') {
        throw new AiError('model ran out of output budget before answering', {
          kind: 'truncated',
          providerCode: result.truncatedInReasoning ? 'truncated_in_reasoning' : 'length',
        })
      }
      lastError = new StructuredOutputError(input.schemaName, ['empty output'], '', attempt)
    } else {
      try {
        const data = parseStructuredOutput(input.schema, input.schemaName, result.content)
        return { data, attempts: attempt, model: result.model, usage }
      } catch (error) {
        if (!(error instanceof StructuredOutputError)) throw error
        lastError = new StructuredOutputError(input.schemaName, error.issues, result.content, attempt)
      }
    }
    if (attempt === 1) {
      messages.push({ role: 'assistant', content: result.content ?? '' })
      messages.push({ role: 'user', content: structuredRetryMessage(input.locale, lastError.issues) })
    }
  }
  throw lastError ?? new StructuredOutputError(input.schemaName, ['unknown failure'], '', 2)
}
