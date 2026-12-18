// HTTP layer of the plan-generate edge function (T10), free of Deno globals so it is testable.
//   POST { action: 'generate', goal } -> 200 { draft, validation, quota, library_sessions_used }
//   POST { action: 'validate', draft } -> 200 { validation }
// Nothing is persisted here: the draft goes back to the chat/UI and only lands in the calendar
// after the athlete accepts it through plan-accept.
// Errors: 400 invalid_request, 401 unauthorized, 405 method_not_allowed, 429 quota_exceeded,
// 502 invalid_model_output, 503 quota_busy, 500 plan_generate_failed.

import { corsHeaders } from '../_shared/cors.ts'
import { z } from '../_shared/ai/deps.ts'
import { QuotaContentionError, QuotaExceededError } from '../_shared/ai/quota.ts'
import { StructuredOutputError, PlanDraftSchema, type PlanDraft } from '../_shared/ai/validate.ts'
import type { ValidationResult } from '../_shared/planner/validate.ts'

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')

export const GoalSchema = z.strictObject({
  sport: z.enum(['running', 'cycling', 'strength', 'triathlon']),
  goalType: z.string().min(1).max(80).nullable().optional(),
  goalDate: IsoDate.nullable().optional(),
  startDate: IsoDate,
  weeks: z.number().int().min(1).max(52),
  weeklyHours: z.number().positive().max(40).nullable().optional(),
  days: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  notes: z.string().max(1000).nullable().optional(),
})

export const RequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('generate'), goal: GoalSchema }),
  z.strictObject({ action: z.literal('validate'), draft: PlanDraftSchema }),
])

export type GoalInput = z.infer<typeof GoalSchema>

export interface PlanGenerateDeps {
  /** Verifies the caller's JWT server-side and returns the user id, or null. */
  getUserId(jwt: string): Promise<string | null>
  generate(athleteId: string, goal: GoalInput): Promise<{
    draft: PlanDraft
    validation: ValidationResult
    quota: unknown
    library_sessions_used: string[]
  }>
  validate(athleteId: string, draft: PlanDraft): Promise<{ validation: ValidationResult }>
  logError?(event: string, fields: Record<string, unknown>): void
}

const CORS: Record<string, string> = { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS' }

export function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })
}

function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export async function handlePlanGenerate(req: Request, deps: PlanGenerateDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const jwt = bearerToken(req.headers.get('authorization'))
  const athleteId = jwt ? await deps.getUserId(jwt).catch(() => null) : null
  if (!athleteId) return json({ error: 'unauthorized' }, 401)

  const body: unknown = await req.json().catch(() => null)
  const parsed = RequestSchema.safeParse(body)
  if (!parsed.success) {
    return json({ error: 'invalid_request', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }, 400)
  }

  try {
    if (parsed.data.action === 'validate') {
      const result = await deps.validate(athleteId, parsed.data.draft)
      return json({ validation: result.validation }, 200)
    }
    const result = await deps.generate(athleteId, parsed.data.goal)
    return json(result, 200)
  } catch (error) {
    if (error instanceof QuotaExceededError) {
      return json({ error: 'quota_exceeded', limit: error.limit, used: error.used, resets_on: error.resetsOn }, 429)
    }
    if (error instanceof QuotaContentionError) return json({ error: 'quota_busy' }, 503)
    if (error instanceof StructuredOutputError) return json({ error: 'invalid_model_output', issues: error.issues }, 502)
    deps.logError?.('plan_generate.failed', {
      name: error instanceof Error ? error.name : 'unknown',
      message: error instanceof Error ? error.message : String(error),
    })
    return json({ error: 'plan_generate_failed' }, 500)
  }
}
