// Plan generator (T10). Thin Deno entry point; the logic lives in handler.ts and _shared/planner/.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NAN_API_KEY (NAN_API_BASE optional).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { createAiClient, type AiClient } from '../_shared/ai/client.ts'
import { createLogger } from '../_shared/ai/logger.ts'
import { consumeQuota, recordTokens } from '../_shared/ai/quota.ts'
import { authenticateJwt, toQueryExecutor } from '../_shared/chat/runtime.ts'
import { makeLibrarySearch } from '../_shared/library/search.ts'
import { supabaseLibraryStore, toLibraryDb } from '../_shared/library/store.ts'
import { generatePlanDraft } from '../_shared/planner/generate.ts'
import { loadAthleteProfile, supabasePlanWriter, toPlannerDb } from '../_shared/planner/store.ts'
import { validatePlanDraft } from '../_shared/planner/validate.ts'
import { handlePlanGenerate } from './handler.ts'

const logger = createLogger({ base: { fn: 'plan-generate' } })
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
const db = toQueryExecutor(admin)
const writer = supabasePlanWriter(toPlannerDb(admin))
const libraryStore = supabaseLibraryStore(toLibraryDb(admin))

let ai: AiClient | null = null
const aiClient = () => (ai ??= createAiClient({ logger }))
let librarySearch: ReturnType<typeof makeLibrarySearch> | null = null
const search = () => (librarySearch ??= makeLibrarySearch({ store: libraryStore, ai: aiClient, logger }))

Deno.serve((req) =>
  handlePlanGenerate(req, {
    async getUserId(jwt) {
      const id = await authenticateJwt(`Bearer ${jwt}`, (token) => admin.auth.getUser(token))
      return id
    },
    async generate(athleteId, goal) {
      const profile = await loadAthleteProfile(db, athleteId)
      const quota = await consumeQuota(db, {
        athleteId,
        feature: 'plan',
        now: new Date(),
        timeZone: profile?.timezone,
      })
      const result = await generatePlanDraft(
        { client: aiClient(), searchLibrary: search(), logger },
        {
          athlete: profile?.context ?? null,
          locale: profile?.locale ?? 'es',
          goal: {
            sport: goal.sport,
            goalType: goal.goalType ?? null,
            goalDate: goal.goalDate ?? null,
            startDate: goal.startDate,
            weeks: goal.weeks,
            weeklyHours: goal.weeklyHours ?? null,
            days: goal.days,
          },
          athleteNotes: goal.notes ?? null,
        },
      )
      await recordTokens(db, {
        athleteId,
        feature: 'plan',
        day: quota.day,
        tokensIn: result.usage.promptTokens,
        tokensOut: result.usage.completionTokens,
      }).catch(() => false)
      return {
        draft: result.draft,
        validation: result.validation,
        quota,
        library_sessions_used: result.candidates.map((candidate) => candidate.id),
      }
    },
    async validate(athleteId, draft) {
      const profile = await loadAthleteProfile(db, athleteId)
      const ids = [...new Set(draft.sessions.map((session) => session.library_session_id))]
      const known = await writer.knownLibraryIds(ids)
      const validation = validatePlanDraft(draft, known, { locale: profile?.locale ?? 'es' })
      return { validation }
    },
    logError: (event, fields) => logger.error(event, fields),
  }),
)
