import type { GoalPatch } from '../model/goal'

export type ConnectProvider = 'intervals_icu' | 'strava'

/** What the onboarding writes: the connect start (same edge functions as Perfil) and the athletes row. */
export interface OnboardingClient {
  /** Authorize URL of the provider (`intervals-oauth` / `strava-token-exchange`, action `start`). */
  startConnect(provider: ConnectProvider): Promise<string>
  /** Updates the signed-in athlete's row; always carries `onboarding_completed: true`. */
  complete(patch: GoalPatch | { onboarding_completed: true }): Promise<void>
}
