import { useMemo } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { supabaseProfileClient } from '../../profile'
import type { OnboardingClient } from '../api/onboardingClient'
import { OnboardingScreen, type OnboardingStep } from './OnboardingScreen'

const HOME = '/athlete/calendar'

interface AuthValue {
  profile?: { athlete?: { onboarding_completed?: boolean } | null } | null
  updateAthleteProfile: (updates: Record<string, unknown>) => Promise<{ error: unknown }>
}

function stepFrom(value: string | null): OnboardingStep {
  return value === '2' ? 2 : value === '3' ? 3 : 1
}

/** `/athlete/welcome`: onboarding bound to the session; athletes who already finished go to the calendar. */
export default function OnboardingRoute() {
  const { profile, updateAthleteProfile } = useAuth() as AuthValue
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const client = useMemo<OnboardingClient>(() => {
    const profileClient = supabaseProfileClient()
    return {
      startConnect: (provider) => profileClient.startConnect(provider),
      async complete(patch) {
        const { error } = await updateAthleteProfile({ ...patch })
        if (error) throw error instanceof Error ? error : new Error('onboarding update failed')
      },
    }
  }, [updateAthleteProfile])

  if (profile?.athlete?.onboarding_completed === true) return <Navigate to={HOME} replace />

  return <OnboardingScreen client={client} initialStep={stepFrom(params.get('step'))} onFinished={() => navigate(HOME, { replace: true })} />
}
