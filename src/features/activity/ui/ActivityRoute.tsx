import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { supabaseActivityClient } from '../api/activityClient'
import { ActivityScreen } from './ActivityScreen'

/** `/athlete/activity/:activityId`: the activity analysis screen bound to the signed-in session. */
export default function ActivityRoute() {
  const { activityId } = useParams()
  const client = useMemo(() => supabaseActivityClient(), [])
  const { user } = useAuth() as { user?: { id?: string } | null }
  return <ActivityScreen client={client} athleteId={user?.id ?? null} activityId={activityId ?? null} />
}
