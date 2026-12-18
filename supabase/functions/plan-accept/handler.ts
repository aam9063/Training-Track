// HTTP layer of the plan-accept edge function (T10), free of Deno globals.
//   POST { draft } -> 200 { planId, sessionIds, validation, push }
// The draft is re-validated deterministically and only written for the authenticated athlete.
// Errors: 400 invalid_request, 401 unauthorized, 405 method_not_allowed, 422 invalid_plan,
// 500 plan_accept_failed.

import { corsHeaders } from '../_shared/cors.ts'
import { z } from '../_shared/ai/deps.ts'
import { PlanDraftSchema, type PlanDraft } from '../_shared/ai/validate.ts'
import { PlanValidationError, type AcceptPlanResult } from '../_shared/planner/accept.ts'
import type { PlanIssue } from '../_shared/planner/validate.ts'

export const RequestSchema = z.strictObject({ draft: PlanDraftSchema })

export interface PlanAcceptDeps {
  getUserId(jwt: string): Promise<string | null>
  accept(athleteId: string, draft: PlanDraft): Promise<AcceptPlanResult>
  logError?(event: string, fields: Record<string, unknown>): void
}

const CORS: Record<string, string> = { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS' }

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })
}

function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export async function handlePlanAccept(req: Request, deps: PlanAcceptDeps): Promise<Response> {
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
    const result = await deps.accept(athleteId, parsed.data.draft)
    return json(result, 200)
  } catch (error) {
    if (error instanceof PlanValidationError) {
      const issues: PlanIssue[] = error.issues
      return json({ error: 'invalid_plan', issues }, 422)
    }
    deps.logError?.('plan_accept.failed', {
      name: error instanceof Error ? error.name : 'unknown',
      message: error instanceof Error ? error.message : String(error),
    })
    return json({ error: 'plan_accept_failed' }, 500)
  }
}
