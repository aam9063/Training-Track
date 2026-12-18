// AI plan draft generation (T10, S6). The model picks and parametrizes library sessions; the
// deterministic validator from ./validate.ts runs on every answer and its hard failures are fed
// back to the model once. Nothing is written to plans/planned_sessions here: the draft goes back
// to the caller (chat proposal) and only lands in the calendar after the athlete accepts it.

import type { AiClient, ChatMessage, Usage } from '../ai/client.ts'
import type { QueryExecutor } from '../ai/db.ts'
import { CHAT_MODEL, REASONING_EFFORTS } from '../ai/models.ts'
import { silentLogger, type Logger } from '../ai/logger.ts'
import {
  planGeneratorSystemPrompt,
  planGeneratorUserMessage,
  type AthletePromptContext,
  type LibraryCandidate,
  type Locale,
} from '../ai/prompts/index.ts'
import type { LibrarySearchFn } from '../ai/tools.ts'
import { generateStructured, PlanDraftSchema, type PlanDraft } from '../ai/validate.ts'
import { validatePlanDraft, type PlanLimits, type ValidationResult } from './validate.ts'

const SESSION_SPORTS = new Set(['running', 'cycling', 'strength', 'swimming', 'mobility'])
const NOOP_DB: QueryExecutor = { run: async () => [] }

export interface GeneratePlanGoal {
  sport: string
  goalType?: string | null
  goalDate?: string | null
  startDate: string
  weeks: number
  weeklyHours?: number | null
  /** Days of week the athlete can train, 1 = Monday .. 7 = Sunday (empty = any day). */
  days?: readonly number[]
}

export interface GeneratePlanInput {
  athlete: AthletePromptContext | null
  locale: Locale
  goal: GeneratePlanGoal
  athleteNotes?: string | null
  recentLoad?: Record<string, unknown> | null
  limits?: Partial<PlanLimits>
  /** ISO date override for tests. */
  today?: string
}

export interface GeneratePlanDeps {
  client: AiClient
  searchLibrary: LibrarySearchFn
  now?: () => Date
  logger?: Logger
  maxCandidates?: number
}

export interface GeneratePlanResult {
  draft: PlanDraft
  validation: ValidationResult
  attempts: number
  model: string | null
  usage: Usage
  candidates: LibraryCandidate[]
}

function toCandidate(session: Record<string, unknown>): LibraryCandidate | null {
  const id = session.id
  if (typeof id !== 'string' || id.length === 0) return null
  return {
    id,
    sport: typeof session.sport === 'string' ? session.sport : '',
    phase: typeof session.phase === 'string' ? session.phase : 'any',
    purpose: typeof session.purpose === 'string' ? session.purpose : '',
    name: typeof session.name === 'string' ? session.name : '',
    summary: typeof session.summary === 'string' ? session.summary : null,
    duration_min: typeof session.duration_min === 'number' ? session.duration_min : null,
    intensity: typeof session.intensity === 'string' ? session.intensity : null,
  }
}

async function loadCandidates(deps: GeneratePlanDeps, input: GeneratePlanInput): Promise<LibraryCandidate[]> {
  const query = [input.goal.sport, input.goal.goalType ?? '', 'training session'].join(' ').trim()
  const sport = SESSION_SPORTS.has(input.goal.sport) ? input.goal.sport : undefined
  const rows = await deps.searchLibrary(
    { query, sport: sport as never, limit: Math.min(deps.maxCandidates ?? 10, 10) },
    { db: NOOP_DB, locale: input.locale },
  )
  const candidates: LibraryCandidate[] = []
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    const candidate = toCandidate(row as Record<string, unknown>)
    if (candidate) candidates.push(candidate)
  }
  return candidates
}

function fixMessage(validation: ValidationResult, locale: Locale): string {
  const lines = validation.hard.map((issue) => `- ${issue.code}: ${issue.message}${issue.date ? ` (${issue.date})` : ''}${issue.week ? ` [week ${issue.week}]` : ''}`)
  return locale === 'es'
    ? `El validador determinista rechazó el plan por estos motivos:\n${lines.join('\n')}\nCorrige el plan y devuelve el objeto JSON completo del esquema pedido.`
    : `The deterministic validator rejected the plan for these reasons:\n${lines.join('\n')}\nFix the plan and return the full JSON object of the requested schema.`
}

export async function generatePlanDraft(deps: GeneratePlanDeps, input: GeneratePlanInput): Promise<GeneratePlanResult> {
  const logger = deps.logger ?? silentLogger
  const today = input.today ?? (deps.now?.() ?? new Date()).toISOString().slice(0, 10)
  const candidates = await loadCandidates(deps, input)
  const knownIds = new Set(candidates.map((c) => c.id))

  const userInput = {
    locale: input.locale,
    today,
    athlete: input.athlete,
    goal: {
      sport: input.goal.sport,
      goalType: input.goal.goalType ?? null,
      goalDate: input.goal.goalDate ?? null,
      startDate: input.goal.startDate,
      weeks: input.goal.weeks,
    },
    availability: { days: input.goal.days ?? [], weeklyHours: input.goal.weeklyHours ?? null },
    athleteNotes: input.athleteNotes ?? null,
    recentLoad: input.recentLoad ?? null,
    candidates,
  }

  const system = planGeneratorSystemPrompt(input.locale)
  let messages: ChatMessage[] = [
    { role: 'system', content: system.text },
    { role: 'user', content: planGeneratorUserMessage(userInput) },
  ]

  let usage: Usage = { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 }
  let attempts = 0
  let model: string | null = null
  let lastDraft: PlanDraft | null = null
  let lastValidation: ValidationResult | null = null

  for (let round = 1; round <= 2; round++) {
    const result = await generateStructured({
      client: deps.client,
      schema: PlanDraftSchema,
      schemaName: 'plan_draft',
      messages,
      locale: input.locale,
      request: {
        model: CHAT_MODEL,
        temperature: 0.3,
        maxTokens: 6000,
        reasoningEffort: REASONING_EFFORTS[0],
      },
    })
    attempts += result.attempts
    model = result.model ?? model
    usage = {
      promptTokens: usage.promptTokens + result.usage.promptTokens,
      completionTokens: usage.completionTokens + result.usage.completionTokens,
      reasoningTokens: usage.reasoningTokens + result.usage.reasoningTokens,
    }

    const validation = validatePlanDraft(result.data, knownIds, {
      limits: input.limits,
      locale: input.locale,
      weeklyHours: input.goal.weeklyHours ?? null,
    })
    lastDraft = result.data
    lastValidation = validation
    logger.info('planner.draft_validated', { round, ok: validation.ok, hard: validation.hard.length })

    if (validation.ok || round === 2) break

    messages = [
      ...messages,
      { role: 'assistant', content: JSON.stringify(result.data) },
      { role: 'user', content: fixMessage(validation, input.locale) },
    ]
  }

  if (!lastDraft || !lastValidation) throw new Error('plan generator produced no draft')
  return { draft: lastDraft, validation: lastValidation, attempts, model, usage, candidates }
}
