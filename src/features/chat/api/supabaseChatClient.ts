import { supabase } from '../../../lib/supabase'
import { createChatClient, type ChatClient } from './chatClient'

/** Chat client bound to the app's Supabase project and the signed-in session. */
export function createSupabaseChatClient(): ChatClient {
  const env = import.meta.env
  return createChatClient({
    endpoint: `${String(env.VITE_SUPABASE_URL ?? '')}/functions/v1/chat`,
    apiKey: typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : undefined,
    getAccessToken: async () => {
      const { data } = await supabase.auth.getSession()
      return data.session?.access_token ?? null
    },
  })
}
