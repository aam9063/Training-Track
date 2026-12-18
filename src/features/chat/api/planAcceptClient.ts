// Accepts a plan draft through the `plan-accept` edge function (POST { draft } with the user's
// JWT). The server re-validates the draft, writes plans + planned_sessions and pushes them to the
// intervals.icu calendar when connected.

import type { PlanDraft } from '../model/types'

export type PlanAcceptErrorCode = 'invalid_plan' | 'unauthorized' | 'network' | 'failed'

export class PlanAcceptError extends Error {
  readonly code: PlanAcceptErrorCode
  constructor(code: PlanAcceptErrorCode, message: string) {
    super(message)
    this.name = 'PlanAcceptError'
    this.code = code
  }
}

export interface PlanAcceptOptions {
  /** `<SUPABASE_URL>/functions/v1/plan-accept` */
  endpoint: string
  getAccessToken: () => Promise<string | null>
  apiKey?: string
  fetch?: typeof fetch
}

export type AcceptPlan = (draft: PlanDraft) => Promise<{ planId: string | null }>

export function createPlanAccept(options: PlanAcceptOptions): AcceptPlan {
  const fetchFn = options.fetch ?? ((input, init) => fetch(input, init))
  return async (draft) => {
    const token = await options.getAccessToken()
    if (!token) throw new PlanAcceptError('unauthorized', 'not signed in')
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    if (options.apiKey) headers.apikey = options.apiKey
    let response: Response
    try {
      response = await fetchFn(options.endpoint, { method: 'POST', headers, body: JSON.stringify({ draft }) })
    } catch {
      throw new PlanAcceptError('network', 'network error')
    }
    const body: unknown = await response.json().catch(() => null)
    const record: Record<string, unknown> = typeof body === 'object' && body !== null && !Array.isArray(body) ? { ...body } : {}
    if (!response.ok) {
      if (response.status === 401) throw new PlanAcceptError('unauthorized', 'unauthorized')
      if (response.status === 422) throw new PlanAcceptError('invalid_plan', 'invalid plan')
      throw new PlanAcceptError('failed', typeof record.error === 'string' ? record.error : `status ${response.status}`)
    }
    return { planId: typeof record.planId === 'string' ? record.planId : null }
  }
}
