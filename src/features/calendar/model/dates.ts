// Pure date helpers for the calendar. Every date crossing the UI is a local ISO day (YYYY-MM-DD)
// so a session scheduled "today" never shifts by timezone.

export function isoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export function addDays(iso: string, days: number): string {
  const date = parseIso(iso)
  date.setDate(date.getDate() + days)
  return isoDate(date)
}

/** Monday of the week that contains `iso`. */
export function startOfWeek(iso: string): string {
  const date = parseIso(iso)
  const dow = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - dow)
  return isoDate(date)
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 8)}01`
}

export function addMonths(iso: string, months: number): string {
  const date = parseIso(startOfMonth(iso))
  date.setMonth(date.getMonth() + months)
  return isoDate(date)
}

/** Six weeks of seven days covering the month of `iso`, starting on the Monday of the first week. */
export function monthMatrix(iso: string): string[][] {
  const first = startOfWeek(startOfMonth(iso))
  const weeks: string[][] = []
  let cursor = first
  for (let w = 0; w < 6; w++) {
    const week: string[] = []
    for (let d = 0; d < 7; d++) {
      week.push(cursor)
      cursor = addDays(cursor, 1)
    }
    weeks.push(week)
  }
  return weeks
}

export function weekDays(iso: string): string[] {
  const start = startOfWeek(iso)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7)
}

export function isSameMonth(a: string, b: string): boolean {
  return monthOf(a) === monthOf(b)
}

/** Inclusive range that covers the visible grid of a month (6 weeks). */
export function monthRange(iso: string): { from: string; to: string } {
  const first = startOfWeek(startOfMonth(iso))
  return { from: first, to: addDays(first, 41) }
}

export function weekRange(iso: string): { from: string; to: string } {
  const from = startOfWeek(iso)
  return { from, to: addDays(from, 6) }
}

export function formatDayMonth(iso: string, locale: 'es' | 'en'): string {
  return parseIso(iso).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short' })
}

export function formatMonthYear(iso: string, locale: 'es' | 'en'): string {
  return parseIso(iso).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', { month: 'long', year: 'numeric' })
}

export function formatWeekday(iso: string, locale: 'es' | 'en'): string {
  return parseIso(iso).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', { weekday: 'short' })
}

function tag(locale: 'es' | 'en'): string {
  return locale === 'es' ? 'es-ES' : 'en-GB'
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

/** Weeks of the month grid, dropping a trailing week that is entirely in the next month. */
export function monthWeeks(iso: string): string[][] {
  return monthMatrix(iso).filter((week) => week.some((day) => isSameMonth(day, iso)))
}

/** `Diciembre` */
export function formatMonthName(iso: string, locale: 'es' | 'en'): string {
  return capitalize(parseIso(iso).toLocaleDateString(tag(locale), { month: 'long' }))
}

/** `Diciembre 2026` */
export function formatMonthTitle(iso: string, locale: 'es' | 'en'): string {
  return `${formatMonthName(iso, locale)} ${parseIso(iso).getFullYear()}`
}

/** Column label: `Lun`, `Mar`, `Mié` / `Mon`, `Tue`. */
export function formatWeekdayLabel(iso: string, locale: 'es' | 'en'): string {
  return capitalize(formatWeekday(iso, locale).replace(/\.$/, ''))
}

/** One-letter weekday: `L M X J V S D` / `M T W T F S S`. */
export function formatWeekdayLetter(iso: string, locale: 'es' | 'en'): string {
  return parseIso(iso).toLocaleDateString(tag(locale), { weekday: 'narrow' }).toLocaleUpperCase()
}

/** `martes 15` / `Tuesday 15` */
export function formatWeekdayLongDay(iso: string, locale: 'es' | 'en'): string {
  const date = parseIso(iso)
  return `${date.toLocaleDateString(tag(locale), { weekday: 'long' })} ${date.getDate()}`
}

/** `13 de diciembre` / `13 December` */
export function formatDayLongMonth(iso: string, locale: 'es' | 'en'): string {
  return parseIso(iso).toLocaleDateString(tag(locale), { day: 'numeric', month: 'long' })
}

/** Whole days from `a` to `b` (local ISO days). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86_400_000)
}
