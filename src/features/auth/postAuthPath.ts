// Where an athlete lands after login, signup or the OAuth callback.

export const WELCOME_PATH = '/athlete/welcome'
export const HOME_PATH = '/athlete/calendar'

export interface PostAuthOptions {
  /** The account was created in this flow, so a missing flag means "not onboarded yet". */
  justSignedUp?: boolean
}

/**
 * `/athlete/welcome` while `athletes.onboarding_completed` is false, otherwise `/athlete/calendar`.
 * An unknown flag counts as not onboarded only right after signup.
 */
export function postAuthPath(onboardingCompleted: boolean | null | undefined, options: PostAuthOptions = {}): string {
  if (onboardingCompleted === false) return WELCOME_PATH
  if (onboardingCompleted == null && options.justSignedUp) return WELCOME_PATH
  return HOME_PATH
}

interface OnboardingRead {
  data: unknown
  error: unknown
}

interface OnboardingQuery {
  select(columns: string): OnboardingQuery
  eq(column: string, value: string): OnboardingQuery
  maybeSingle(): PromiseLike<OnboardingRead>
}

export interface OnboardingDb {
  from(table: string): OnboardingQuery
}

/** Reads `athletes.onboarding_completed` for `userId` and returns the landing path. */
export async function resolvePostAuthPath(db: OnboardingDb, userId: string | null | undefined, options: PostAuthOptions = {}): Promise<string> {
  if (!userId) return postAuthPath(undefined, options)
  try {
    const { data, error } = await db.from('athletes').select('onboarding_completed').eq('id', userId).maybeSingle()
    if (error || typeof data !== 'object' || data === null) return postAuthPath(undefined, options)
    const flag: unknown = Reflect.get(data, 'onboarding_completed')
    return postAuthPath(typeof flag === 'boolean' ? flag : undefined, options)
  } catch {
    return postAuthPath(undefined, options)
  }
}
