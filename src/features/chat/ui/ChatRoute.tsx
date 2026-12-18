import { useMemo } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { createSupabaseChatClient, supabaseChatContextClient, supabasePlanAccept } from '../api/supabaseChatClient'
import { ChatScreen } from './ChatScreen'

/** `/athlete/chat`: the chat screen bound to the signed-in Supabase session. */
export default function ChatRoute() {
  const client = useMemo(() => createSupabaseChatClient(), [])
  const contextClient = useMemo(() => supabaseChatContextClient(), [])
  const acceptPlan = useMemo(() => supabasePlanAccept(), [])
  const { user } = useAuth() as { user?: { id?: string } | null }
  return <ChatScreen client={client} contextClient={contextClient} athleteId={user?.id ?? null} acceptPlan={acceptPlan} />
}
