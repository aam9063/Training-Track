import { supabase } from '../../../lib/supabase'
import { createChatClient, type ChatClient } from './chatClient'
import { createChatContextClient, toContextDb, type ChatContextClient } from './contextClient'
import { createPlanAccept, type AcceptPlan } from './planAcceptClient'

const env = import.meta.env
const functionsBase = `${String(env.VITE_SUPABASE_URL ?? '')}/functions/v1`
const apiKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : undefined

async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

/** Chat client bound to the app's Supabase project and the signed-in session. */
export function createSupabaseChatClient(): ChatClient {
  return createChatClient({ endpoint: `${functionsBase}/chat`, apiKey, getAccessToken })
}

/** Side panel data read with the signed-in session (RLS scopes every row to the athlete). */
export function supabaseChatContextClient(): ChatContextClient {
  return createChatContextClient(toContextDb(supabase))
}

/** `plan-accept` edge function with the signed-in session. */
export function supabasePlanAccept(): AcceptPlan {
  return createPlanAccept({ endpoint: `${functionsBase}/plan-accept`, apiKey, getAccessToken })
}
