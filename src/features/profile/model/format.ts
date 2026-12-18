import type { Locale } from '../../../shared/i18n'

function tag(locale: Locale): string {
  return locale === 'es' ? 'es-ES' : 'en-GB'
}

/** `hace 3 min` / `3 min ago`. */
export function formatRelative(iso: string, locale: Locale, now: Date = new Date()): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const seconds = Math.round((then - now.getTime()) / 1000)
  const format = new Intl.RelativeTimeFormat(tag(locale), { numeric: 'auto', style: 'short' })
  const abs = Math.abs(seconds)
  if (abs < 60) return format.format(seconds, 'second')
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), 'hour')
  return format.format(Math.round(seconds / 86_400), 'day')
}

/** `13 dic` (timestamps) or `21 mar 2027` with `withYear` (calendar dates `YYYY-MM-DD`). */
export function formatShortDate(value: string, locale: Locale, withYear = false): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(tag(locale), {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  })
    .format(date)
    .replace(/\./g, '')
}

/** Initials for the avatar: first letter of the first and last name. */
export function initials(firstName: string, lastName: string): string {
  const letters = [firstName, lastName].map((part) => part.trim().charAt(0)).filter(Boolean)
  return letters.length > 0 ? letters.join('').toLocaleUpperCase() : '·'
}
