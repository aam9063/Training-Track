// Activity analysis (T12, S8): deterministic metrics + LLM narrative, cached per activity.
// Thin Deno entry point; the logic lives in handler.ts and _shared/analysis/.
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NAN_API_KEY (NAN_API_BASE optional).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { createAiClient, type AiClient } from '../_shared/ai/client.ts'
import { supabaseExecutor, type SupabaseLike } from '../_shared/ai/db.ts'
import { createLogger } from '../_shared/ai/logger.ts'
import { handleActivityAnalysis, json } from './handler.ts'

type TableApi = ReturnType<SupabaseLike['from']>

function isTableApi(value: unknown): value is TableApi {
  if (typeof value !== 'object' || value === null) return false
  return ['select', 'update', 'upsert'].every((method) => typeof Reflect.get(value, method) === 'function')
}

/** Narrows a supabase-js client to the SupabaseLike surface of the AI db adapter (runtime-checked). */
function toSupabaseLike(client: { from(table: string): unknown }): SupabaseLike {
  return {
    from(table) {
      const builder = client.from(table)
      if (!isTableApi(builder)) throw new Error(`supabase client returned no query builder for ${table}`)
      return builder
    },
  }
}

const logger = createLogger({ base: { fn: 'activity-analysis' } })
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
let aiClient: AiClient | null = null

Deno.serve(async (req) => {
  if (!supabaseUrl || !serviceRoleKey) {
    logger.error('activity_analysis.env_missing', {})
    return json({ error: 'server_misconfigured' }, 500)
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
  const db = supabaseExecutor(toSupabaseLike(admin))
  return await handleActivityAnalysis(req, {
    async getUserId(jwt) {
      const { data, error } = await admin.auth.getUser(jwt)
      return error || !data.user ? null : data.user.id
    },
    analysisDeps() {
      aiClient ??= createAiClient()
      return { db, client: aiClient }
    },
    logError: (event, fields) => logger.error(event, fields),
  })
})
