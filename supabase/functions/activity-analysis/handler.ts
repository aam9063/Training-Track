// HTTP layer of the activity-analysis edge function, kept free of Deno globals so it is testable.
//   POST { action: 'get', activityId }       -> 200 { analysis, cached, narrative_error, quota }
//   POST { action: 'recompute', activityId } -> same, always recomputed (quota-checked)
// Errors: 400 invalid_request, 401 unauthorized, 404 not_found, 405 method_not_allowed,
// 422 not_eligible (Strava display-only), 429 quota_exceeded, 503 quota_busy, 500 analysis_failed.

import { corsHeaders } from '../_shared/cors.ts'
import { z } from '../_shared/ai/deps.ts'
import { QuotaContentionError, QuotaExceededError } from '../_shared/ai/quota.ts'
import { getActivityAnalysis, type AnalysisDeps } from '../_shared/analysis/getAnalysis.ts'
import { ActivityNotFoundError, NotEligibleError } from '../_shared/analysis/persist.ts'

export const RequestSchema = z.strictObject({
  action: z.enum(['get', 'recompute']),
  activityId: z.uuid(),
})

export interface HandlerDeps {
  /** Verifies the caller's JWT server-side (service client `auth.getUser`) and returns the user id. */
  getUserId(jwt: string): Promise<string | null>
  /** Built lazily so a misconfigured AI key fails inside the request, after auth. */
  analysisDeps(): AnalysisDeps
  logError?(event: string, fields: Record<string, unknown>): void
}

const CORS: Record<string, string> = { ...corsHeaders, 'Access-Control-Allow-Methods': 'POST, OPTIONS' }

export function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })
}

export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export async function handleActivityAnalysis(req: Request, deps: HandlerDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const jwt = bearerToken(req.headers.get('authorization'))
  const athleteId = jwt ? await deps.getUserId(jwt).catch(() => null) : null
  if (!athleteId) return json({ error: 'unauthorized' }, 401)

  const body: unknown = await req.json().catch(() => null)
  const parsed = RequestSchema.safeParse(body)
  if (!parsed.success) return json({ error: 'invalid_request' }, 400)

  try {
    const result = await getActivityAnalysis(deps.analysisDeps(), {
      athleteId,
      activityId: parsed.data.activityId,
      force: parsed.data.action === 'recompute',
    })
    return json(
      { analysis: result.analysis, cached: result.cached, narrative_error: result.narrativeError, quota: result.quota },
      200,
    )
  } catch (error) {
    if (error instanceof NotEligibleError) return json({ error: 'not_eligible' }, 422)
    if (error instanceof ActivityNotFoundError) return json({ error: 'not_found' }, 404)
    if (error instanceof QuotaExceededError) {
      return json({ error: 'quota_exceeded', limit: error.limit, used: error.used, resets_on: error.resetsOn }, 429)
    }
    if (error instanceof QuotaContentionError) return json({ error: 'quota_busy' }, 503)
    deps.logError?.('activity_analysis.failed', {
      name: error instanceof Error ? error.name : 'unknown',
      message: error instanceof Error ? error.message : String(error),
    })
    return json({ error: 'analysis_failed' }, 500)
  }
}
