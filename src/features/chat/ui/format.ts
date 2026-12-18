import type { Locale } from '../../../shared/i18n'

function toDate(value: string): { date: Date; dateOnly: boolean } | null {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value)
  return Number.isNaN(date.getTime()) ? null : { date, dateOnly }
}

/** `YYYY-MM-DD` (calendar date) or a full ISO timestamp, as a short local date. */
export function formatDay(value: string | null, locale: Locale): string {
  if (!value) return ''
  const parsed = toDate(value)
  if (!parsed) return value
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(parsed.dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(parsed.date)
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

/** Capitalised short weekday without the trailing dot: `Mar`, `Mié`, `Tue`. */
export function formatWeekdayShort(value: string, locale: Locale): string {
  const parsed = toDate(value)
  if (!parsed) return value
  const text = new Intl.DateTimeFormat(locale, { weekday: 'short', ...(parsed.dateOnly ? { timeZone: 'UTC' } : {}) }).format(parsed.date)
  return capitalize(text.replace(/\.$/, ''))
}

/** `dom 13` / `Sun 13`: short weekday and day of month. */
export function formatWeekdayDay(value: string, locale: Locale): string {
  const parsed = toDate(value)
  if (!parsed) return value
  const options = parsed.dateOnly ? { timeZone: 'UTC' } : {}
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', ...options }).format(parsed.date).replace(/\.$/, '')
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', ...options }).format(parsed.date)
  return `${weekday} ${day}`
}

/** `martes 15` / `Tuesday 15`: long weekday and day of month. */
export function formatWeekdayLongDay(value: string, locale: Locale): string {
  const parsed = toDate(value)
  if (!parsed) return value
  const options = parsed.dateOnly ? { timeZone: 'UTC' } : {}
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', ...options }).format(parsed.date)
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', ...options }).format(parsed.date)
  return `${weekday} ${day}`
}

/** `21 mar` / `21 Mar`. */
export function formatDayMonth(value: string, locale: Locale): string {
  const parsed = toDate(value)
  if (!parsed) return value
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...(parsed.dateOnly ? { timeZone: 'UTC' } : {}) })
    .format(parsed.date)
    .replace(/\.$/, '')
}

export function formatKm(metres: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(metres / 1000)
}

/** Number with up to one decimal (`41,2`, `40`). */
export function formatDecimal(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)
}

export function formatMinutes(seconds: number): number {
  return Math.round(seconds / 60)
}

/** `1:38:24` or `42:10`. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** `hace 3 min` / `3 min ago`, relative to `now`. */
export function formatRelative(iso: string, locale: Locale, now: Date = new Date()): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.round((then - now.getTime()) / 1000)
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  const abs = Math.abs(seconds)
  if (abs < 60) return format.format(Math.round(seconds), 'second')
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour')
  return format.format(Math.round(seconds / 86_400), 'day')
}

/** Whole weeks from `today` until `date` (both `YYYY-MM-DD`), never negative. */
export function weeksUntil(date: string, today: string): number {
  const diff = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  return Number.isFinite(diff) && diff > 0 ? Math.ceil(diff / (7 * 86_400_000)) : 0
}
