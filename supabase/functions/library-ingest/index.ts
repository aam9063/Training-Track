// Workout library ingest (T9). Service-to-service only: the caller sends the shared secret in
// `x-ingest-secret` (env LIBRARY_INGEST_SECRET). The library is shared content; athletes never
// write it (RLS grants them SELECT only).
//
// POST { sessions: SeedSession[], dryRun?: boolean } -> { results, counts }
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { z } from 'npm:zod@^4.3.6'
import { createAiClient, type AiClient } from '../_shared/ai/client.ts'
import { createLogger } from '../_shared/ai/logger.ts'
import { timingSafeEqual } from '../_shared/crypto.ts'
import { corsHeaders } from '../_shared/cors.ts'
import { ingestSessions } from '../_shared/library/ingest.ts'
import { supabaseLibraryStore, toLibraryDb } from '../_shared/library/store.ts'

const logger = createLogger({ base: { fn: 'library-ingest' } })
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ingestSecret = Deno.env.get('LIBRARY_INGEST_SECRET') ?? ''
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
const store = supabaseLibraryStore(toLibraryDb(admin))

let ai: AiClient | null = null

const BodySchema = z.strictObject({
  sessions: z.array(z.unknown()).min(1).max(500),
  dryRun: z.boolean().optional(),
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
  if (!ingestSecret || !supabaseUrl || !serviceRoleKey) {
    logger.error('library_ingest.env_missing', {})
    return json({ error: 'server_misconfigured' }, 500)
  }
  const provided = req.headers.get('x-ingest-secret') ?? ''
  if (!provided || !timingSafeEqual(provided, ingestSecret)) {
    return json({ error: 'unauthorized' }, 401)
  }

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

  const outcome = await ingestSessions({ store, ai: () => (ai ??= createAiClient({ logger })), logger }, parsed.data.sessions, {
    dryRun: parsed.data.dryRun ?? false,
  })
  logger.info('library_ingest.done', { ...outcome.counts })
  return json(outcome)
})
