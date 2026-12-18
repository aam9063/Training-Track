import { useCallback, useEffect, useState } from 'react'
import type { ActivityClient, ActivityDetail, AnalysisOutcome } from '../api/activityClient'

export type ActivityLoadStatus = 'loading' | 'ready' | 'not_found' | 'error'

export interface ActivityState {
  status: ActivityLoadStatus
  activity: ActivityDetail | null
  analysis: AnalysisOutcome | null
  analysisLoading: boolean
  error: string | null
}

export interface UseActivityResult {
  state: ActivityState
  reload: () => void
  retryAnalysis: () => void
}

interface LoadedActivity {
  key: string
  status: 'ready' | 'not_found' | 'error'
  activity: ActivityDetail | null
  error: string | null
}

interface LoadedAnalysis {
  key: string
  outcome: AnalysisOutcome
}

/**
 * Loads the activity and then its analysis. State is stored together with the request key it
 * belongs to, so a changed activity/id shows as loading immediately without calling setState
 * synchronously inside an effect.
 */
export function useActivity(client: ActivityClient | null, athleteId: string | null, activityId: string | null): UseActivityResult {
  const [activityKey, setActivityKey] = useState(0)
  const [analysisKey, setAnalysisKey] = useState(0)
  const [loadedActivity, setLoadedActivity] = useState<LoadedActivity | null>(null)
  const [loadedAnalysis, setLoadedAnalysis] = useState<LoadedAnalysis | null>(null)

  const activityRequestKey = `${athleteId ?? ''}:${activityId ?? ''}:${activityKey}`
  const analysisRequestKey = `${activityId ?? ''}:${analysisKey}`

  useEffect(() => {
    if (!client || !athleteId || !activityId) return
    let cancelled = false
    client
      .fetchActivity(athleteId, activityId)
      .then((detail) => {
        if (cancelled) return
        setLoadedActivity(
          detail
            ? { key: activityRequestKey, status: 'ready', activity: detail, error: null }
            : { key: activityRequestKey, status: 'not_found', activity: null, error: null },
        )
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadedActivity({
          key: activityRequestKey,
          status: 'error',
          activity: null,
          error: err instanceof Error ? err.message : 'activity load failed',
        })
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId, activityId, activityRequestKey])

  const activityReady = loadedActivity !== null && loadedActivity.key === activityRequestKey && loadedActivity.status === 'ready'

  useEffect(() => {
    if (!client || !activityId || !activityReady) return
    let cancelled = false
    client
      .fetchAnalysis(activityId)
      .then((outcome) => {
        if (!cancelled) setLoadedAnalysis({ key: analysisRequestKey, outcome })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadedAnalysis({
            key: analysisRequestKey,
            outcome: { kind: 'error', message: err instanceof Error ? err.message : 'analysis request failed' },
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [client, activityId, activityReady, analysisRequestKey])

  const reload = useCallback(() => setActivityKey((k) => k + 1), [])
  const retryAnalysis = useCallback(() => setAnalysisKey((k) => k + 1), [])

  const status: ActivityLoadStatus = loadedActivity && loadedActivity.key === activityRequestKey ? loadedActivity.status : 'loading'
  const analysisCurrent = loadedAnalysis !== null && loadedAnalysis.key === analysisRequestKey

  return {
    state: {
      status,
      activity: loadedActivity && loadedActivity.key === activityRequestKey ? loadedActivity.activity : null,
      analysis: analysisCurrent ? loadedAnalysis.outcome : null,
      analysisLoading: status === 'ready' && !analysisCurrent,
      error: loadedActivity && loadedActivity.key === activityRequestKey ? loadedActivity.error : null,
    },
    reload,
    retryAnalysis,
  }
}
