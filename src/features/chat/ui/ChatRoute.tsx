import { useMemo } from 'react'
import { createSupabaseChatClient } from '../api/supabaseChatClient'
import { ChatScreen } from './ChatScreen'

/** `/athlete/chat`: the chat screen bound to the signed-in Supabase session. */
export default function ChatRoute() {
  const client = useMemo(() => createSupabaseChatClient(), [])
  return <ChatScreen client={client} />
}
