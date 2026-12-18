// Orchestrates an activity analysis:
//   eligible activity (activities_for_ai) -> cached row with a narrative for the current prompt and
//   metrics versions? return it (no quota) -> consume the analysis quota -> compute metrics ->
//   narrative -> persist -> return.
// A failed narrative still stores and returns the metrics (narrative null + narrativeError), so the
// numbers are available; the next `get` retries the narrative.

import { isAiError } from '../ai/errors.ts'
import type { QueryExecutor } from '../ai/db.ts'
import { normalizeLocale, type AthletePromptContext } from '../ai/prompts/index.ts'
import { consumeQuota, recordTokens, type QuotaStatus } from '../ai/quota.ts'
import { StructuredOutputError, type AnalysisNarrative } from '../ai/validate.ts'
import { computeActivityMetrics, METRICS_VERSION, toNumber, type AthleteThresholds } from './metrics.ts'
import { generateNarrative, NARRATIVE_PROMPT_VERSION, type NarrativeDeps } from './narrative.ts'
import {
  loadAthlete,
  loadEligibleActivity,
  loadPlannedSession,
  loadStreams,
  readCachedAnalysis,
  saveAnalysis,
  type AthleteRow,
  type StoredAnalysis,
} from './persist.ts'

export interface AnalysisDeps extends NarrativeDeps {
  /** Unscoped service-role executor; every query is scoped to the athlete inside. */
  db: QueryExecutor
  now?: () => Date
}

export interface GetAnalysisInput {
  athleteId: string
  activityId: string
  /** Recompute metrics and narrative even when a valid cached row exists. */
  force?: boolean
}

export type NarrativeErrorCode = 'ai_unavailable' | 'invalid_output'

export interface GetAnalysisResult {
  analysis: StoredAnalysis
  cached: boolean
  narrativeError: NarrativeErrorCode | null
  quota: QuotaStatus | null
}

/** A cached row is reused only when its narrative and metrics match the current versions. */
export function isFresh(analysis: StoredAnalysis | null): analysis is StoredAnalysis {
  return (
    analysis !== null &&
    analysis.narrative !== null &&
    analysis.promptVersion === NARRATIVE_PROMPT_VERSION &&
    analysis.metrics.version === METRICS_VERSION
  )
}

export function thresholdsOf(athlete: AthleteRow | null): AthleteThresholds {
  return {
    hrMax: athlete?.hr_max ?? null,
    ftpW: athlete?.ftp_w ?? null,
    runThresholdPaceSPerKm: athlete?.run_threshold_pace_s_per_km ?? null,
  }
}

export function promptContextOf(athlete: AthleteRow | null): AthletePromptContext | null {
  if (!athlete) return null
  return {
    sports: athlete.sports ?? [],
    primarySport: athlete.primary_sport,
    hrMax: athlete.hr_max,
    restingHr: athlete.resting_hr,
    ftpW: athlete.ftp_w,
    runThresholdPaceSPerKm: athlete.run_threshold_pace_s_per_km,
    weightKg: toNumber(athlete.weight_kg),
    units: athlete.units === 'imperial' ? 'imperial' : 'metric',
  }
}

export async function getActivityAnalysis(deps: AnalysisDeps, input: GetAnalysisInput): Promise<GetAnalysisResult> {
  const { db } = deps
  const { athleteId, activityId } = input
  const activity = await loadEligibleActivity(db, athleteId, activityId)

  const cached = await readCachedAnalysis(db, athleteId, activityId)
  if (!input.force && isFresh(cached)) return { analysis: cached, cached: true, narrativeError: null, quota: null }

  const athlete = await loadAthlete(db, athleteId)
  const quota = await consumeQuota(db, {
    athleteId,
    feature: 'analysis',
    now: deps.now?.() ?? new Date(),
    timeZone: athlete?.timezone ?? undefined,
  })

  const [streams, plannedSession] = await Promise.all([
    loadStreams(db, athleteId, activityId),
    loadPlannedSession(db, athleteId, activityId),
  ])
  const metrics = computeActivityMetrics(activity, streams, thresholdsOf(athlete))

  let narrativeError: NarrativeErrorCode | null = null
  let narrative: AnalysisNarrative | null = null
  let model: string | null = null
  let promptVersion: string | null = null
  try {
    const result = await generateNarrative(deps, {
      locale: normalizeLocale(athlete?.locale),
      athlete: promptContextOf(athlete),
      activity: { sport: activity.sport, started_at: activity.started_at },
      metrics,
      plannedSession,
    })
    narrative = result.narrative
    model = result.model
    promptVersion = result.promptVersion
    await recordTokens(db, {
      athleteId,
      feature: 'analysis',
      day: quota.day,
      tokensIn: result.usage.promptTokens,
      tokensOut: result.usage.completionTokens,
    })
  } catch (error) {
    if (error instanceof StructuredOutputError) narrativeError = 'invalid_output'
    else if (isAiError(error)) narrativeError = 'ai_unavailable'
    else throw error
    // Keep the previous narrative (if any) rather than erasing it with a failed attempt.
    narrative = cached?.narrative ?? null
    model = cached?.model ?? null
    promptVersion = cached?.promptVersion ?? null
  }

  const analysis = await saveAnalysis(db, {
    athleteId,
    activityId,
    metrics: { ...metrics },
    narrative,
    model,
    promptVersion,
  })
  return { analysis, cached: false, narrativeError, quota }
}
