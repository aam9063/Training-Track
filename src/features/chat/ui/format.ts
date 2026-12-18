import type { Locale } from '../../../shared/i18n'

/** `YYYY-MM-DD` (calendar date) or a full ISO timestamp, as a short local date. */
export function formatDay(value: string | null, locale: Locale): string {
  if (!value) return ''
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(date)
}

export function formatKm(metres: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(metres / 1000)
}

export function formatMinutes(seconds: number): number {
  return Math.round(seconds / 60)
}
