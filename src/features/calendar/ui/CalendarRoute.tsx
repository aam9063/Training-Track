import { useMemo } from 'react'
import { supabaseCalendarClient } from '../api/calendarClient'
import { CalendarScreen } from './CalendarScreen'

/** `/athlete/calendar`: the calendar screen bound to the signed-in Supabase session. */
export default function CalendarRoute() {
  const client = useMemo(() => supabaseCalendarClient(), [])
  return <CalendarScreen client={client} />
}
