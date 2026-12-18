import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useTheme } from '../../../contexts/ThemeContext'
import { supabaseProfileClient } from '../api/profileClient'
import { ProfileScreen } from './ProfileScreen'

interface AuthSlice {
  user?: { id?: string } | null
  signOut?: () => Promise<unknown>
}

interface ThemeSlice {
  theme?: string
  toggleTheme?: () => void
}

/** `/athlete/profile`: the profile screen bound to the signed-in session. */
export default function ProfileRoute() {
  const client = useMemo(() => supabaseProfileClient(), [])
  const { user, signOut } = useAuth() as AuthSlice
  const { theme, toggleTheme } = useTheme() as ThemeSlice
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  return (
    <ProfileScreen
      client={client}
      athleteId={user?.id ?? null}
      callbackParams={searchParams}
      onSignOut={
        signOut
          ? () => {
              void signOut().then(() => navigate('/', { replace: true }))
            }
          : undefined
      }
      theme={theme === 'dark' ? 'dark' : 'light'}
      onToggleTheme={toggleTheme}
    />
  )
}
