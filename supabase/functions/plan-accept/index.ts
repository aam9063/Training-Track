// Accept a validated plan draft (T10): persists plans + planned_sessions for the authenticated
// athlete and pushes the sessions to the intervals.icu calendar when the athlete is connected.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (+ intervals env for the optional calendar push).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { createLogger } from '../_shared/ai/logger.ts'
import { authenticateJwt, toQueryExecutor } from '../_shared/chat/runtime.ts'
import { readIntervalsEnv, toSupabaseLike } from '../_shared/intervals/http.ts'
import { pushAcceptedSessions } from '../_shared/intervals/planPush.ts'
import { acceptPlanDraft } from '../_shared/planner/accept.ts'
import { loadAthleteProfile, supabasePlanWriter, toPlannerDb } from '../_shared/planner/store.ts'
import { handlePlanAccept } from './handler.ts'

const logger = createLogger({ base: { fn: 'plan-accept' } })
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
const db = toQueryExecutor(admin)
const writer = supabasePlanWriter(toPlannerDb(admin))

Deno.serve((req) =>
  handlePlanAccept(req, {
    async getUserId(jwt) {
      return await authenticateJwt(`Bearer ${jwt}`, (token) => admin.auth.getUser(token))
    },
    async accept(athleteId, draft) {
      const profile = await loadAthleteProfile(db, athleteId)
      return await acceptPlanDraft(
        {
          writer,
          locale: profile?.locale ?? 'es',
          push: async (id) => {
            let env
            try {
              env = await readIntervalsEnv((name) => Deno.env.get(name))
            } catch {
              return { status: 'not_connected', results: [] }
            }
            return await pushAcceptedSessions(
              {
                db: toSupabaseLike(admin),
                fetch: (input: string, init?: RequestInit) => fetch(input, init),
                key: env.key,
                oauth: env.oauth,
              },
              id,
            )
          },
        },
        { athleteId, draft },
      )
    },
    logError: (event, fields) => logger.error(event, fields),
  }),
)
