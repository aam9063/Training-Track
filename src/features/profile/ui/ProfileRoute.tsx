import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { supabaseProfileClient } from '../api/profileClient'
import { ProfileScreen } from './ProfileScreen'

/** `/athlete/profile`: the profile screen bound to the signed-in session. */
export default function ProfileRoute() {
  const client = useMemo(() => supabaseProfileClient(), [])
  const { user } = useAuth() as { user?: { id?: string } | null }
  const [searchParams] = useSearchParams()
  return <ProfileScreen client={client} athleteId={user?.id ?? null} callbackParams={searchParams} />
}
