// Per-athlete AI quotas on public.ai_usage (one row per athlete, day, feature).
// Writes need the service role (ai_usage has no write grant for authenticated).
//
// Atomicity without a SQL function: the counter row is created with an idempotent upsert
// (`on conflict do nothing`), then incremented with a compare-and-swap update
// (`... where id = ? and count = <value read>`). A concurrent consumer makes the update match
// zero rows, and the loop re-reads and tries again, so two requests can never both take the last
// unit of a daily quota. Weekly limits sum the window's daily rows first; two plan requests that
// race on different days of the window can exceed the weekly limit by one (accepted).

import type { QueryExecutor } from './db.ts'
import { scopedExecutor } from './db.ts'
import type { AiFeature } from './models.ts'

/** Default limits. The service is free and the NaN token pool is shared: tune here. */
export const CHAT_MESSAGES_PER_DAY = 50
export const ANALYSES_PER_DAY = 10
export const PLANS_PER_WEEK = 3
export const EMBEDDINGS_PER_DAY = 200

export type QuotaWindow = 'day' | 'week'

export interface QuotaLimit {
  limit: number
  window: QuotaWindow
}

export const DEFAULT_QUOTAS: Readonly<Record<AiFeature, QuotaLimit>> = {
  chat: { limit: CHAT_MESSAGES_PER_DAY, window: 'day' },
  analysis: { limit: ANALYSES_PER_DAY, window: 'day' },
  plan: { limit: PLANS_PER_WEEK, window: 'week' },
  embedding: { limit: EMBEDDINGS_PER_DAY, window: 'day' },
}

export class QuotaExceededError extends Error {
  readonly feature: AiFeature
  readonly limit: number
  readonly used: number
  readonly window: QuotaWindow
  /** First local date (YYYY-MM-DD) on which a unit is available again. */
  readonly resetsOn: string

  constructor(feature: AiFeature, limit: number, used: number, window: QuotaWindow, resetsOn: string) {
    super(`AI quota exceeded for ${feature}: ${used}/${limit} per ${window}; available again on ${resetsOn}`)
    this.name = 'QuotaExceededError'
    this.feature = feature
    this.limit = limit
    this.used = used
    this.window = window
    this.resetsOn = resetsOn
  }
}

/** The counter kept changing under concurrent requests; the caller may retry later. */
export class QuotaContentionError extends Error {
  constructor(feature: AiFeature) {
    super(`could not update the AI usage counter for ${feature} (concurrent updates)`)
    this.name = 'QuotaContentionError'
  }
}

/** Local calendar date (YYYY-MM-DD) of `now` in `timeZone` (IANA name, e.g. Europe/Madrid). */
export function localDay(now: Date, timeZone = 'UTC'): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export interface ConsumeQuotaInput {
  athleteId: string
  feature: AiFeature
  /** Units to take (default 1). */
  amount?: number
  now?: Date
  /** Athlete time zone (athletes.timezone); days roll over at local midnight. */
  timeZone?: string
  limits?: Partial<Record<AiFeature, QuotaLimit>>
  /** CAS attempts before QuotaContentionError. */
  maxAttempts?: number
}

export interface QuotaStatus {
  feature: AiFeature
  /** Local day the unit was recorded on; pass it to `recordTokens`. */
  day: string
  used: number
  limit: number
  remaining: number
  window: QuotaWindow
}

interface UsageRow {
  id: string
  day: string
  count: number
  tokens_in: number
  tokens_out: number
}

function toUsageRows(value: unknown): UsageRow[] {
  if (!Array.isArray(value)) return []
  return value.map((row: Record<string, unknown>) => ({
    id: String(row.id),
    day: String(row.day),
    count: Number(row.count ?? 0),
    tokens_in: Number(row.tokens_in ?? 0),
    tokens_out: Number(row.tokens_out ?? 0),
  }))
}

async function readWindow(db: QueryExecutor, athleteId: string, feature: AiFeature, from: string, to: string) {
  return toUsageRows(
    await db.run({
      kind: 'select',
      table: 'ai_usage',
      columns: 'id,day,count,tokens_in,tokens_out',
      filters: [
        { op: 'eq', column: 'athlete_id', value: athleteId },
        { op: 'eq', column: 'feature', value: feature },
        { op: 'gte', column: 'day', value: from },
        { op: 'lte', column: 'day', value: to },
      ],
    }),
  )
}

async function ensureRow(db: QueryExecutor, athleteId: string, feature: AiFeature, day: string): Promise<void> {
  await db.run({
    kind: 'upsert',
    table: 'ai_usage',
    values: { athlete_id: athleteId, day, feature, count: 0, tokens_in: 0, tokens_out: 0 },
    onConflict: 'athlete_id,day,feature',
    ignoreDuplicates: true,
  })
}

/**
 * Checks the limit and takes `amount` units atomically. Call it before the model call; a
 * failed model call still counts (it spent provider capacity and stops retry loops).
 * @param db executor for a service-role client.
 */
export async function consumeQuota(db: QueryExecutor, input: ConsumeQuotaInput): Promise<QuotaStatus> {
  const scoped = scopedExecutor(db, input.athleteId)
  const amount = input.amount ?? 1
  if (!Number.isInteger(amount) || amount < 1) throw new RangeError('amount must be a positive integer')
  const quota = input.limits?.[input.feature] ?? DEFAULT_QUOTAS[input.feature]
  const day = localDay(input.now ?? new Date(), input.timeZone)
  const windowStart = quota.window === 'week' ? addDays(day, -6) : day
  const maxAttempts = input.maxAttempts ?? 5

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rows = await readWindow(scoped, input.athleteId, input.feature, windowStart, day)
    const today = rows.find((r) => r.day === day)
    const used = rows.reduce((sum, r) => sum + r.count, 0)
    if (used + amount > quota.limit) {
      const resetsOn = quota.window === 'day' ? addDays(day, 1) : resetDayForWeek(rows, windowStart, used + amount - quota.limit)
      throw new QuotaExceededError(input.feature, quota.limit, used, quota.window, resetsOn)
    }
    if (!today) {
      await ensureRow(scoped, input.athleteId, input.feature, day)
      continue
    }
    const updated = await scoped.run({
      kind: 'update',
      table: 'ai_usage',
      values: { count: today.count + amount },
      filters: [
        { op: 'eq', column: 'id', value: today.id },
        { op: 'eq', column: 'athlete_id', value: input.athleteId },
        { op: 'eq', column: 'count', value: today.count },
      ],
      returning: 'count',
    })
    if (Array.isArray(updated) && updated.length === 1) {
      const nowUsed = used + amount
      return {
        feature: input.feature,
        day,
        used: nowUsed,
        limit: quota.limit,
        remaining: quota.limit - nowUsed,
        window: quota.window,
      }
    }
  }
  throw new QuotaContentionError(input.feature)
}

/** Earliest day on which enough old units leave the rolling 7-day window. */
function resetDayForWeek(rows: UsageRow[], windowStart: string, excess: number): string {
  let freed = 0
  for (const row of [...rows].sort((a, b) => a.day.localeCompare(b.day))) {
    freed += row.count
    if (freed >= excess) return addDays(row.day, 7)
  }
  return addDays(windowStart, 7)
}

export interface RecordTokensInput {
  athleteId: string
  feature: AiFeature
  /** `QuotaStatus.day` returned by consumeQuota. */
  day: string
  tokensIn: number
  tokensOut: number
  maxAttempts?: number
}

/** Adds token usage to the day's row (compare-and-swap on the current totals). Best effort:
 * returns false instead of throwing when the row is missing or keeps changing. */
export async function recordTokens(db: QueryExecutor, input: RecordTokensInput): Promise<boolean> {
  const scoped = scopedExecutor(db, input.athleteId)
  const tokensIn = Math.max(0, Math.round(input.tokensIn))
  const tokensOut = Math.max(0, Math.round(input.tokensOut))
  if (tokensIn === 0 && tokensOut === 0) return true
  for (let attempt = 0; attempt < (input.maxAttempts ?? 5); attempt++) {
    const row = (await readWindow(scoped, input.athleteId, input.feature, input.day, input.day))[0]
    if (!row) return false
    const updated = await scoped.run({
      kind: 'update',
      table: 'ai_usage',
      values: { tokens_in: row.tokens_in + tokensIn, tokens_out: row.tokens_out + tokensOut },
      filters: [
        { op: 'eq', column: 'id', value: row.id },
        { op: 'eq', column: 'athlete_id', value: input.athleteId },
        { op: 'eq', column: 'tokens_in', value: row.tokens_in },
        { op: 'eq', column: 'tokens_out', value: row.tokens_out },
      ],
      returning: 'id',
    })
    if (Array.isArray(updated) && updated.length === 1) return true
  }
  return false
}
