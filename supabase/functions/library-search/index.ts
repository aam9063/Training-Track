// Workout library search (T9) for signed-in athletes. The chat tool `search_library` uses the same
// code path in-process; this endpoint serves future UI (library browser, plan generator preview).
//
// POST { query, sport?, phase?, max_duration_min?, limit?, locale? } -> { sessions }
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { z } from 'npm:zod@^4.3.6'
import { createAiClient, type AiClient } from '../_shared/ai/client.ts'
import { createLogger } from '../_shared/ai/logger.ts'
import { corsHeaders } from '../_shared/cors.ts'
import { makeLibrarySearch } from '../_shared/library/search.ts'
import { supabaseLibraryStore, toLibraryDb } from '../_shared/library/store.ts'

const logger = createLogger({ base: { fn: 'library-search' } })
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
const store = supabaseLibraryStore(toLibraryDb(admin))

let ai: AiClient | null = null
let search: ReturnType<typeof makeLibrarySearch> | null = null

const BodySchema = z.strictObject({
  query: z.string().min(1).max(200),
  sport: z.enum(['running', 'cycling', 'strength', 'swimming', 'mobility']).optional(),
  phase: z.enum(['base', 'build', 'peak', 'taper', 'any']).optional(),
  max_duration_min: z.number().int().min(5).max(600).optional(),
  limit: z.number().int().min(1).max(10).default(5),
  locale: z.enum(['es', 'en']).default('es'),
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'content-type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!supabaseUrl || !serviceRoleKey) {
    logger.error('library_search.env_missing', {})
    return json({ error: 'server_misconfigured' }, 500)
  }

  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  if (!token) return json({ error: 'unauthorized' }, 401)
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return json({ error: 'unauthorized' }, 401)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_request', message: 'body must be JSON' }, 400)
  }
  const parsed = BodySchema.safeParse(body)
  if (!parsed.success) {
    return json({ error: 'bad_request', message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, 400)
  }
  const args = parsed.data
  search ??= makeLibrarySearch({ store, ai: () => (ai ??= createAiClient({ logger })), logger })

  try {
    const sessions = await search(
      { query: args.query, sport: args.sport, phase: args.phase, max_duration_min: args.max_duration_min, limit: args.limit },
      // The tool ctx carries the scoped executor; the SQL RPC guards on auth.uid(), but here the
      // search runs on the service role client, so the athlete id is not read from the library.
      { db: { run: async () => [] }, locale: args.locale },
    )
    return json({ sessions })
  } catch (err) {
    logger.error('library_search.failed', { message: err instanceof Error ? err.message : 'unknown' })
    return json({ error: 'search_failed' }, 502)
  }
})
