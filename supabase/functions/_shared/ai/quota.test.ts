// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ANALYSES_PER_DAY,
  CHAT_MESSAGES_PER_DAY,
  DEFAULT_QUOTAS,
  PLANS_PER_WEEK,
  QuotaContentionError,
  QuotaExceededError,
  consumeQuota,
  localDay,
  recordTokens,
} from './quota.ts'
import { memoryUsageTable, recordingExecutor } from './test-helpers.ts'

const ATHLETE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const NOW = new Date('2026-12-18T10:00:00Z')

const usage = (day: string, feature: string, count: number, athlete = ATHLETE) => ({
  id: `${athlete}-${day}-${feature}`,
  athlete_id: athlete,
  day,
  feature,
  count,
  tokens_in: 0,
  tokens_out: 0,
})

describe('defaults', () => {
  it('exports tunable limits', () => {
    expect(DEFAULT_QUOTAS.chat).toEqual({ limit: CHAT_MESSAGES_PER_DAY, window: 'day' })
    expect(DEFAULT_QUOTAS.analysis).toEqual({ limit: ANALYSES_PER_DAY, window: 'day' })
    expect(DEFAULT_QUOTAS.plan).toEqual({ limit: PLANS_PER_WEEK, window: 'week' })
  })
})

describe('consumeQuota', () => {
  it('creates the day row on first use and increments it', async () => {
    const table = memoryUsageTable()
    const first = await consumeQuota(table, { athleteId: ATHLETE, feature: 'chat', now: NOW })
    expect(first).toEqual({ feature: 'chat', day: '2026-12-18', used: 1, limit: CHAT_MESSAGES_PER_DAY, remaining: CHAT_MESSAGES_PER_DAY - 1, window: 'day' })
    await consumeQuota(table, { athleteId: ATHLETE, feature: 'chat', now: NOW })
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0]).toMatchObject({ athlete_id: ATHLETE, day: '2026-12-18', feature: 'chat', count: 2 })
  })

  it('throws QuotaExceededError at the daily limit and leaves the counter unchanged', async () => {
    const table = memoryUsageTable([usage('2026-12-18', 'analysis', 2)])
    const limits = { analysis: { limit: 2, window: 'day' as const } }
    const error = await consumeQuota(table, { athleteId: ATHLETE, feature: 'analysis', now: NOW, limits }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(QuotaExceededError)
    expect(error).toMatchObject({ feature: 'analysis', limit: 2, used: 2, window: 'day', resetsOn: '2026-12-19' })
    expect((error as Error).message).toBe('AI quota exceeded for analysis: 2/2 per day; available again on 2026-12-19')
    expect(table.rows[0]?.count).toBe(2)
  })

  it('counts other athletes and other days separately', async () => {
    const table = memoryUsageTable([usage('2026-12-17', 'chat', 50), usage('2026-12-18', 'chat', 50, OTHER)])
    await expect(consumeQuota(table, { athleteId: ATHLETE, feature: 'chat', now: NOW })).resolves.toMatchObject({ used: 1 })
  })

  it('sums the rolling 7-day window for weekly limits', async () => {
    const table = memoryUsageTable([usage('2026-12-12', 'plan', 1), usage('2026-12-15', 'plan', 2), usage('2026-12-11', 'plan', 5)])
    const error = await consumeQuota(table, { athleteId: ATHLETE, feature: 'plan', now: NOW }).catch((e: unknown) => e)
    // 2026-12-11 is outside the window (12..18): used = 3 = PLANS_PER_WEEK.
    expect(error).toMatchObject({ feature: 'plan', used: 3, limit: PLANS_PER_WEEK, window: 'week', resetsOn: '2026-12-19' })
  })

  it('allows a weekly unit when the window has room', async () => {
    const table = memoryUsageTable([usage('2026-12-12', 'plan', 1)])
    await expect(consumeQuota(table, { athleteId: ATHLETE, feature: 'plan', now: NOW })).resolves.toMatchObject({ used: 2, remaining: 1 })
  })

  it('uses the athlete local day', () => {
    expect(localDay(new Date('2026-12-18T23:30:00Z'), 'Europe/Madrid')).toBe('2026-12-19')
    expect(localDay(new Date('2026-12-18T23:30:00Z'), 'UTC')).toBe('2026-12-18')
  })

  it('never lets concurrent requests exceed the limit', async () => {
    const table = memoryUsageTable()
    const limits = { chat: { limit: 3, window: 'day' as const } }
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => consumeQuota(table, { athleteId: ATHLETE, feature: 'chat', now: NOW, limits, maxAttempts: 20 })),
    )
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(3)
    expect(rejected.every((r) => r.status === 'rejected' && r.reason instanceof QuotaExceededError)).toBe(true)
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0]?.count).toBe(3)
  })

  it('retries a compare-and-swap miss and gives up with QuotaContentionError', async () => {
    const table = memoryUsageTable([usage('2026-12-18', 'chat', 0)])
    let bumps = 1
    table.beforeUpdate = () => {
      if (bumps-- > 0) {
        const row = table.rows[0]
        if (row) row.count = Number(row.count) + 1 // a concurrent writer
      }
    }
    await expect(consumeQuota(table, { athleteId: ATHLETE, feature: 'chat', now: NOW })).resolves.toMatchObject({ used: 2 })

    const busy = memoryUsageTable([usage('2026-12-18', 'chat', 0)])
    busy.beforeUpdate = () => {
      const row = busy.rows[0]
      if (row) row.count = Number(row.count) + 1
    }
    const limits = { chat: { limit: 1000, window: 'day' as const } }
    await expect(consumeQuota(busy, { athleteId: ATHLETE, feature: 'chat', now: NOW, limits, maxAttempts: 3 })).rejects.toBeInstanceOf(
      QuotaContentionError,
    )
  })

  it('scopes every ai_usage query to the athlete', async () => {
    const db = recordingExecutor((spec) => (spec.kind === 'select' ? [{ id: 'r1', day: '2026-12-18', count: 0 }] : [{ count: 1 }]))
    await consumeQuota(db, { athleteId: ATHLETE, feature: 'chat', now: NOW })
    for (const spec of db.specs) {
      expect(spec.table).toBe('ai_usage')
      if (spec.kind !== 'upsert') expect(spec.filters).toContainEqual({ op: 'eq', column: 'athlete_id', value: ATHLETE })
    }
    expect(db.specs.at(-1)).toMatchObject({
      kind: 'update',
      values: { count: 1 },
      filters: [
        { op: 'eq', column: 'id', value: 'r1' },
        { op: 'eq', column: 'athlete_id', value: ATHLETE },
        { op: 'eq', column: 'count', value: 0 },
      ],
    })
  })
})

describe('recordTokens', () => {
  it('adds tokens to the day row', async () => {
    const table = memoryUsageTable([usage('2026-12-18', 'chat', 1)])
    await expect(recordTokens(table, { athleteId: ATHLETE, feature: 'chat', day: '2026-12-18', tokensIn: 120, tokensOut: 30 })).resolves.toBe(true)
    await recordTokens(table, { athleteId: ATHLETE, feature: 'chat', day: '2026-12-18', tokensIn: 10, tokensOut: 5 })
    expect(table.rows[0]).toMatchObject({ tokens_in: 130, tokens_out: 35 })
  })

  it('returns false when the row does not exist', async () => {
    const table = memoryUsageTable()
    await expect(recordTokens(table, { athleteId: ATHLETE, feature: 'chat', day: '2026-12-18', tokensIn: 1, tokensOut: 1 })).resolves.toBe(false)
  })
})
