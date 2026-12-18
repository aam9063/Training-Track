// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ATHLETE_SCOPED_TABLES,
  ScopeViolationError,
  assertScoped,
  scopedExecutor,
  supabaseExecutor,
  type Filter,
  type QuerySpec,
  type SupabaseFilterBuilder,
  type SupabaseLike,
} from './db.ts'
import { dispatchToolCall, libraryTextFilter, toolDefinitions, toolResultMessage, TOOL_NAMES, type ToolContext } from './tools.ts'
import { recordingExecutor } from './test-helpers.ts'

const ATHLETE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const ACTIVITY = '33333333-3333-4333-8333-333333333333'
const SESSION = '44444444-4444-4444-8444-444444444444'
const LIB_A = '55555555-5555-4555-8555-555555555555'
const LIB_B = '66666666-6666-4666-8666-666666666666'

function ctxWith(respond: (spec: QuerySpec) => unknown = () => []) {
  const db = recordingExecutor(respond)
  const ctx: ToolContext = { athleteId: ATHLETE, db, locale: 'es' }
  return { db, ctx }
}

const call = (name: string, args: unknown) => ({ name, arguments: JSON.stringify(args) })

/** Every recorded spec must avoid base activity tables and be bound to the athlete. */
function expectScoped(specs: QuerySpec[]) {
  expect(specs.length).toBeGreaterThan(0)
  for (const spec of specs) {
    expect(['activities', 'activity_streams']).not.toContain(spec.table)
    const owner = ATHLETE_SCOPED_TABLES[spec.table]
    if (owner && spec.kind !== 'upsert') {
      expect(spec.filters).toContainEqual({ op: 'eq', column: owner, value: ATHLETE })
    }
    expect(spec.kind).toBe('select') // tools never write
  }
}

describe('tool definitions', () => {
  it('exposes the seven tools with JSON schemas the model can read', () => {
    const defs = toolDefinitions()
    expect(defs.map((d) => d.function.name)).toEqual([
      'get_activities',
      'get_activity',
      'get_calendar',
      'search_library',
      'get_wellness',
      'propose_plan',
      'move_session',
    ])
    for (const def of defs) {
      expect(def.type).toBe('function')
      expect(def.function.description.length).toBeGreaterThan(10)
      expect(def.function.parameters).toMatchObject({ type: 'object', additionalProperties: false })
      expect(def.function.parameters).not.toHaveProperty('$schema')
      expect(JSON.stringify(def.function.parameters)).not.toContain('athlete_id')
    }
  })
})

describe('read tools', () => {
  it('get_activities reads activities_for_ai scoped to the athlete', async () => {
    const { db, ctx } = ctxWith(() => [{ id: ACTIVITY, sport: 'running' }])
    const result = await dispatchToolCall(call('get_activities', { from: '2026-12-01', to: '2026-12-14', sport: 'running' }), ctx)
    expect(result).toEqual({ ok: true, tool: 'get_activities', data: { activities: [{ id: ACTIVITY, sport: 'running' }] } })
    expect(db.specs).toHaveLength(1)
    expect(db.specs[0]).toMatchObject({
      kind: 'select',
      table: 'activities_for_ai',
      filters: [
        { op: 'eq', column: 'athlete_id', value: ATHLETE },
        { op: 'gte', column: 'started_at', value: '2026-12-01T00:00:00Z' },
        { op: 'lte', column: 'started_at', value: '2026-12-14T23:59:59.999Z' },
        { op: 'eq', column: 'sport', value: 'running' },
      ],
      order: { column: 'started_at', ascending: false },
      limit: 20,
    })
    expect((db.specs[0] as { columns: string }).columns).not.toContain('polyline')
    expectScoped(db.specs)
  })

  it('get_activity reads only the *_for_ai views plus the cached analysis', async () => {
    const { db, ctx } = ctxWith((spec) => {
      if (spec.table === 'activities_for_ai') return { id: ACTIVITY, sport: 'cycling' }
      if (spec.table === 'analyses') return { metrics: { tss: 80 }, narrative: 'ok' }
      return null
    })
    const result = await dispatchToolCall(call('get_activity', { activity_id: ACTIVITY }), ctx)
    expect(result).toEqual({
      ok: true,
      tool: 'get_activity',
      data: { activity: { id: ACTIVITY, sport: 'cycling' }, has_streams: false, analysis: { metrics: { tss: 80 }, narrative: 'ok' } },
    })
    expect(db.specs.map((s) => s.table).sort()).toEqual(['activities_for_ai', 'activity_streams_for_ai', 'analyses'])
    expectScoped(db.specs)
  })

  it('get_activity reports not_found for activities outside the AI view (e.g. Strava)', async () => {
    const { ctx } = ctxWith(() => null)
    const result = await dispatchToolCall(call('get_activity', { activity_id: ACTIVITY }), ctx)
    expect(result).toMatchObject({ ok: false, error: { code: 'not_found' } })
  })

  it('get_calendar reads planned_sessions and activities_for_ai in range', async () => {
    const { db, ctx } = ctxWith(() => [])
    const result = await dispatchToolCall(call('get_calendar', { from: '2026-12-14', to: '2026-12-20' }), ctx)
    expect(result).toMatchObject({ ok: true, data: { planned_sessions: [], activities: [] } })
    expect(db.specs.map((s) => s.table)).toEqual(['planned_sessions', 'activities_for_ai'])
    expect(db.specs[0]).toMatchObject({
      filters: [
        { op: 'eq', column: 'athlete_id', value: ATHLETE },
        { op: 'gte', column: 'scheduled_date', value: '2026-12-14' },
        { op: 'lte', column: 'scheduled_date', value: '2026-12-20' },
      ],
    })
    expectScoped(db.specs)
  })

  it('get_calendar rejects ranges over 62 days without querying', async () => {
    const { db, ctx } = ctxWith()
    const result = await dispatchToolCall(call('get_calendar', { from: '2026-01-01', to: '2026-12-31' }), ctx)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_arguments' } })
    expect(db.specs).toHaveLength(0)
  })

  it('search_library filters kb_sessions with a sanitized text filter and localizes names', async () => {
    const { db, ctx } = ctxWith(() => [
      { id: LIB_A, sport: 'running', phase: 'base', purpose: 'aerobic', name_es: null, name_en: 'Easy run', duration_min: 45 },
    ])
    const result = await dispatchToolCall(
      call('search_library', { query: 'rodaje), aeróbico.ilike', sport: 'running', phase: 'base', max_duration_min: 60 }),
      ctx,
    )
    expect(result).toMatchObject({ ok: true, data: { sessions: [{ id: LIB_A, name: 'Easy run', duration_min: 45 }] } })
    const spec = db.specs[0]
    expect(spec).toMatchObject({ kind: 'select', table: 'kb_sessions', limit: 5 })
    const filters = spec?.kind === 'select' ? spec.filters : []
    expect(filters).toContainEqual({ op: 'eq', column: 'sport', value: 'running' })
    expect(filters).toContainEqual({ op: 'in', column: 'phase', value: ['base', 'any'] })
    expect(filters).toContainEqual({ op: 'lte', column: 'duration_min', value: 60 })
    const or = filters.find((f) => f.op === 'or')
    expect(or?.value).toContain('name_es.ilike.%rodaje%')
    expect(or?.value).not.toMatch(/[()]/)
  })

  it('search_library delegates to an injected retriever (T9)', async () => {
    const { ctx } = ctxWith()
    const result = await dispatchToolCall(call('search_library', { query: 'tempo' }), {
      ...ctx,
      searchLibrary: async (args) => [{ id: LIB_B, query: args.query }],
    })
    expect(result).toMatchObject({ ok: true, data: { sessions: [{ id: LIB_B, query: 'tempo' }] } })
  })

  it('get_wellness reads the athlete row by id', async () => {
    const { db, ctx } = ctxWith(() => ({ hr_max: 190 }))
    const result = await dispatchToolCall(call('get_wellness', {}), ctx)
    expect(result).toEqual({ ok: true, tool: 'get_wellness', data: { profile: { hr_max: 190 }, daily: null } })
    expect(db.specs[0]).toMatchObject({ table: 'athletes', filters: [{ op: 'eq', column: 'id', value: ATHLETE }], single: true })
  })
})

describe('proposal tools never write', () => {
  const plan = {
    title: 'Base 10K',
    sport: 'running',
    goal_type: '10k',
    goal_date: null,
    start_date: '2026-12-14',
    end_date: '2026-12-20',
    summary: 'Una semana suave',
    sessions: [
      {
        date: '2026-12-15',
        sport: 'running',
        title: 'Rodaje',
        purpose: 'Aeróbico',
        duration_min: 45,
        intensity: 'easy',
        library_session_id: LIB_A,
        steps: [],
        rationale: 'Base',
      },
    ],
  }

  it('propose_plan validates library ids and returns an unapplied proposal', async () => {
    const { db, ctx } = ctxWith(() => [{ id: LIB_A }])
    const result = await dispatchToolCall(call('propose_plan', plan), ctx)
    expect(result).toMatchObject({
      ok: true,
      proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan: { title: 'Base 10K' } },
    })
    expect(db.specs).toEqual([{ kind: 'select', table: 'kb_sessions', columns: 'id', filters: [{ op: 'in', column: 'id', value: [LIB_A] }] }])
  })

  it('propose_plan rejects sessions that cite unknown library ids', async () => {
    const { ctx } = ctxWith(() => [])
    const result = await dispatchToolCall(call('propose_plan', plan), ctx)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_library_session' } })
  })

  it('move_session checks ownership and returns an unapplied proposal', async () => {
    const { db, ctx } = ctxWith(() => ({ id: SESSION, scheduled_date: '2026-12-15', title: 'Series', status: 'planned' }))
    const result = await dispatchToolCall(call('move_session', { session_id: SESSION, new_date: '2026-12-16', reason: 'viaje' }), ctx)
    expect(result).toMatchObject({
      ok: true,
      proposal: {
        kind: 'move_session',
        applied: false,
        session_id: SESSION,
        title: 'Series',
        from_date: '2026-12-15',
        to_date: '2026-12-16',
        reason: 'viaje',
      },
    })
    expect(db.specs[0]).toMatchObject({ table: 'planned_sessions' })
    expectScoped(db.specs)
  })

  it('move_session refuses completed sessions', async () => {
    const { ctx } = ctxWith(() => ({ id: SESSION, scheduled_date: '2026-12-15', title: 'Series', status: 'completed' }))
    const result = await dispatchToolCall(call('move_session', { session_id: SESSION, new_date: '2026-12-16' }), ctx)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_state' } })
  })
})

describe('dispatcher input handling', () => {
  it('rejects an athlete_id smuggled in by the model', async () => {
    const { db, ctx } = ctxWith()
    const result = await dispatchToolCall(call('get_activities', { athlete_id: OTHER }), ctx)
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_arguments' } })
    expect(db.specs).toHaveLength(0)
  })

  it('reports unknown tools and invalid JSON', async () => {
    const { ctx } = ctxWith()
    expect(await dispatchToolCall({ name: 'drop_table', arguments: '{}' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'unknown_tool' },
    })
    expect(await dispatchToolCall({ name: 'get_wellness', arguments: '{not json' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'invalid_arguments' },
    })
  })

  it('hides database errors from the model', async () => {
    const db = { run: async () => Promise.reject(new Error('relation "x" does not exist at 10.0.0.1')) }
    const result = await dispatchToolCall(call('get_wellness', {}), { athleteId: ATHLETE, db, locale: 'en' })
    expect(result).toEqual({ ok: false, tool: 'get_wellness', error: { code: 'internal', message: 'the data could not be loaded' } })
  })

  it('builds the tool message for the next turn', () => {
    const message = toolResultMessage('call_1', { ok: true, tool: 'get_wellness', data: { profile: null, daily: null } })
    expect(message).toEqual({ role: 'tool', tool_call_id: 'call_1', content: '{"ok":true,"data":{"profile":null,"daily":null}}' })
  })

  it('covers every tool name', () => {
    expect(TOOL_NAMES).toHaveLength(7)
  })
})

describe('scope guard', () => {
  const select = (table: string, filters: Filter[]): QuerySpec => ({
    kind: 'select',
    table,
    columns: '*',
    filters,
  })

  it('forbids base activity tables and secrets', () => {
    for (const table of ['activities', 'activity_streams', 'connection_secrets']) {
      expect(() => assertScoped(select(table, [{ op: 'eq', column: 'athlete_id', value: ATHLETE }]), ATHLETE)).toThrow(
        ScopeViolationError,
      )
    }
  })

  it('requires the owner filter with the authenticated athlete', () => {
    expect(() => assertScoped(select('planned_sessions', []), ATHLETE)).toThrow(ScopeViolationError)
    expect(() => assertScoped(select('planned_sessions', [{ op: 'eq', column: 'athlete_id', value: OTHER }]), ATHLETE)).toThrow(
      ScopeViolationError,
    )
    expect(() => assertScoped(select('planned_sessions', [{ op: 'eq', column: 'athlete_id', value: ATHLETE }]), ATHLETE)).not.toThrow()
    expect(() => assertScoped(select('unknown_table', [{ op: 'eq', column: 'athlete_id', value: ATHLETE }]), ATHLETE)).toThrow(
      ScopeViolationError,
    )
  })

  it('keeps the shared library read-only', () => {
    expect(() => assertScoped(select('kb_sessions', []), ATHLETE)).not.toThrow()
    expect(() =>
      assertScoped({ kind: 'upsert', table: 'kb_sessions', values: {}, onConflict: 'id', ignoreDuplicates: true }, ATHLETE),
    ).toThrow(ScopeViolationError)
  })

  it('wraps an executor and blocks before the query runs', async () => {
    const inner = recordingExecutor()
    const db = scopedExecutor(inner, ATHLETE)
    await expect(db.run(select('activities', [{ op: 'eq', column: 'athlete_id', value: ATHLETE }]))).rejects.toThrow(ScopeViolationError)
    expect(inner.specs).toHaveLength(0)
  })

  it('sanitizes library text filters', () => {
    expect(libraryTextFilter('a, b')).toBeNull()
    expect(libraryTextFilter('tempo,run)')?.value).not.toMatch(/[()]/)
  })
})

describe('supabaseExecutor adapter', () => {
  it('maps a select spec onto the supabase-js chain', async () => {
    const ops: unknown[] = []
    const builder: SupabaseFilterBuilder = {
      eq: (c, v) => (ops.push(['eq', c, v]), builder),
      gte: (c, v) => (ops.push(['gte', c, v]), builder),
      lte: (c, v) => (ops.push(['lte', c, v]), builder),
      in: (c, v) => (ops.push(['in', c, v]), builder),
      ilike: (c, v) => (ops.push(['ilike', c, v]), builder),
      or: (f) => (ops.push(['or', f]), builder),
      order: (c, o) => (ops.push(['order', c, o]), builder),
      limit: (n) => (ops.push(['limit', n]), builder),
      select: (c) => (ops.push(['select', c]), builder),
      maybeSingle: () => Promise.resolve({ data: { id: 1 }, error: null }),
      then: (resolve) => Promise.resolve({ data: [{ id: 1 }], error: null }).then(resolve),
    }
    const client: SupabaseLike = {
      from: (table) => (ops.push(['from', table]), { select: builder.select, update: () => builder, upsert: () => builder }),
    }
    const data = await supabaseExecutor(client).run({
      kind: 'select',
      table: 'activities_for_ai',
      columns: 'id',
      filters: [{ op: 'eq', column: 'athlete_id', value: ATHLETE }],
      order: { column: 'started_at', ascending: false },
      limit: 5,
    })
    expect(data).toEqual([{ id: 1 }])
    expect(ops).toEqual([
      ['from', 'activities_for_ai'],
      ['select', 'id'],
      ['eq', 'athlete_id', ATHLETE],
      ['order', 'started_at', { ascending: false }],
      ['limit', 5],
    ])
  })
})
