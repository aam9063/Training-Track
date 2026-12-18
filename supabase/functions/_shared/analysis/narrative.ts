// LLM narrative for an activity analysis. The model receives the metrics computed in code
// (metrics.ts) verbatim and only explains them (S8, L4); its answer is validated with zod
// (AnalysisNarrativeSchema) with one corrective retry (validate.ts `generateStructured`).

import { createAiClient, type AiClient, type ChatMessage, type EnvSource, type FetchLike, type Usage } from '../ai/client.ts'
import { FEATURE_DEFAULTS } from '../ai/models.ts'
import {
  ACTIVITY_ANALYSIS_PROMPT_VERSION,
  activityAnalysisSystemPrompt,
  activityAnalysisUserMessage,
  type AthletePromptContext,
  type Locale,
} from '../ai/prompts/index.ts'
import { AnalysisNarrativeSchema, generateStructured, type AnalysisNarrative } from '../ai/validate.ts'
import type { ActivityMetrics } from './metrics.ts'

export const NARRATIVE_SCHEMA_NAME = 'activity_analysis'
export const NARRATIVE_PROMPT_VERSION = ACTIVITY_ANALYSIS_PROMPT_VERSION

export interface NarrativeInput {
  locale: Locale
  athlete: AthletePromptContext | null
  /** Non-identifying activity facts (no name, no ids). */
  activity: { sport: string; started_at: string }
  metrics: ActivityMetrics
  plannedSession: Record<string, unknown> | null
}

export interface NarrativeDeps {
  /** Pre-built client; otherwise one is created from `fetch` / `env`. */
  client?: AiClient
  fetch?: FetchLike
  env?: EnvSource
}

export interface NarrativeResult {
  narrative: AnalysisNarrative
  /** Model the provider says it served (L4: log and store it). */
  model: string | null
  promptVersion: string
  usage: Usage
  attempts: number
}

/** System + user messages; the metrics object is serialized as-is, never recomputed. */
export function buildNarrativeMessages(input: NarrativeInput): ChatMessage[] {
  const metrics: Record<string, unknown> = { ...input.metrics }
  return [
    { role: 'system', content: activityAnalysisSystemPrompt(input.locale).text },
    {
      role: 'user',
      content: activityAnalysisUserMessage({
        locale: input.locale,
        athlete: input.athlete,
        activity: { ...input.activity },
        metrics,
        plannedSession: input.plannedSession,
      }),
    },
  ]
}

export function narrativeClient(deps: NarrativeDeps): AiClient {
  return deps.client ?? createAiClient({ ...(deps.fetch ? { fetch: deps.fetch } : {}), ...(deps.env ? { env: deps.env } : {}) })
}

/** Calls the model (analysis defaults: no reasoning, low temperature) and returns the validated narrative. */
export async function generateNarrative(deps: NarrativeDeps, input: NarrativeInput): Promise<NarrativeResult> {
  const defaults = FEATURE_DEFAULTS.analysis
  const result = await generateStructured({
    client: narrativeClient(deps),
    schema: AnalysisNarrativeSchema,
    schemaName: NARRATIVE_SCHEMA_NAME,
    messages: buildNarrativeMessages(input),
    locale: input.locale,
    request: {
      model: defaults.model,
      temperature: defaults.temperature,
      maxTokens: defaults.maxTokens,
      reasoningEffort: defaults.reasoningEffort,
    },
    callOptions: { timeoutMs: defaults.timeoutMs },
  })
  return {
    narrative: result.data,
    model: result.model,
    promptVersion: NARRATIVE_PROMPT_VERSION,
    usage: result.usage,
    attempts: result.attempts,
  }
}
