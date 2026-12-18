// Accepting a plan draft (T10, S6): re-validate, persist the plan and its sessions for the
// authenticated athlete, then push the sessions to the intervals.icu calendar as a best effort
// (a push failure never undoes the accepted plan). Nothing here runs without an athlete id.

import type { Locale } from '../ai/prompts/index.ts'
import type { PlanDraft } from '../ai/validate.ts'
import type { PushReport } from '../intervals/planPush.ts'
import { validatePlanDraft, weekKey, type PlanIssue, type PlanLimits } from './validate.ts'

export class PlanValidationError extends Error {
  readonly issues: PlanIssue[]
  constructor(issues: PlanIssue[]) {
    super('plan draft failed deterministic validation')
    this.name = 'PlanValidationError'
    this.issues = issues
  }
}

export interface PlanInsert {
  athlete_id: string
  title: string
  goal_type: string | null
  goal_date: string | null
  sport: PlanDraft['sport']
  start_date: string
  end_date: string
  weeks: number
  status: 'active'
  summary: string
  ai_model: string | null
}

export interface PlannedSessionInsert {
  athlete_id: string
  plan_id: string
  scheduled_date: string
  sport: PlanDraft['sessions'][number]['sport']
  title: string
  purpose: string
  duration_min: number
  intensity: PlanDraft['sessions'][number]['intensity']
  steps: PlanDraft['sessions'][number]['steps']
  library_session_id: string
  status: 'planned'
  source: 'ai'
  ai_rationale: string
}

export interface PlanWriter {
  knownLibraryIds(ids: readonly string[]): Promise<Set<string>>
  createPlan(row: PlanInsert): Promise<{ id: string }>
  createSessions(rows: PlannedSessionInsert[]): Promise<{ ids: string[] }>
}

export interface AcceptPlanDeps {
  writer: PlanWriter
  /** Optional intervals.icu push; failures are reported, never thrown. */
  push?: (athleteId: string, sessionIds: readonly string[]) => Promise<PushReport>
  locale?: Locale
  limits?: Partial<PlanLimits>
}

export interface AcceptPlanInput {
  athleteId: string
  draft: PlanDraft
  model?: string | null
}

export type AcceptPushOutcome = PushReport | { status: 'failed'; error: string } | null

export interface AcceptPlanResult {
  planId: string
  sessionIds: string[]
  validation: { soft: PlanIssue[] }
  push: AcceptPushOutcome
}

export async function acceptPlanDraft(deps: AcceptPlanDeps, input: AcceptPlanInput): Promise<AcceptPlanResult> {
  const { athleteId, draft } = input
  const ids = [...new Set(draft.sessions.map((session) => session.library_session_id))]
  const known = await deps.writer.knownLibraryIds(ids)
  const validation = validatePlanDraft(draft, known, { limits: deps.limits, locale: deps.locale })
  if (!validation.ok) throw new PlanValidationError(validation.hard)

  const weekCount = new Set(draft.sessions.map((session) => weekKey(session.date))).size
  const plan = await deps.writer.createPlan({
    athlete_id: athleteId,
    title: draft.title,
    goal_type: draft.goal_type,
    goal_date: draft.goal_date,
    sport: draft.sport,
    start_date: draft.start_date,
    end_date: draft.end_date,
    weeks: Math.max(weekCount, 1),
    status: 'active',
    summary: draft.summary,
    ai_model: input.model ?? null,
  })

  const sessions = [...draft.sessions].sort((a, b) => (a.date < b.date ? -1 : 1))
  const created = await deps.writer.createSessions(
    sessions.map((session) => ({
      athlete_id: athleteId,
      plan_id: plan.id,
      scheduled_date: session.date,
      sport: session.sport,
      title: session.title,
      purpose: session.purpose,
      duration_min: session.duration_min,
      intensity: session.intensity,
      steps: session.steps,
      library_session_id: session.library_session_id,
      status: 'planned',
      source: 'ai',
      ai_rationale: session.rationale,
    })),
  )

  let push: AcceptPushOutcome = null
  if (deps.push) {
    try {
      push = await deps.push(athleteId, created.ids)
    } catch (error) {
      push = { status: 'failed', error: error instanceof Error ? error.message : 'push failed' }
    }
  }

  return { planId: plan.id, sessionIds: created.ids, validation: { soft: validation.soft }, push }
}
