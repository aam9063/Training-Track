// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AiConfig, createAiClient } from '../ai/client.ts'
import type { QueryExecutor, QuerySpec } from '../ai/db.ts'
import { silentLogger } from '../ai/logger.ts'
import { CHAT_MESSAGES_PER_DAY } from '../ai/quota.ts'
import { jsonResponse, memoryUsageTable, mockFetch, streamResponse, type MockStep } from '../ai/test-helpers.ts'
import type { ChatEvent } from './contract.ts'
import { createChatHandler } from './handler.ts'
import { memoryChatStore, readSseEvents } from './testing.ts'

const ATHLETE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const ACTIVITY = '33333333-3333-4333-8333-333333333333'
const NOW = new Date('2026-12-18T10:00:00Z')
const TODAY = '2026-12-18'

/** Provider SSE frames (OpenAI format) for a list of chunk payloads. */
function providerStream(frames: unknown[]): Response {
  return streamResponse([...frames.map((f) => `data: ${JSON.stringify(f)}\n\n`), 'data: [DONE]\n\n'])
}

const textFrames = (deltas: string[]) => [
  ...deltas.map((content) => ({ id: 'c2', model: 'deepseek-v4-flash', choices: [{ index: 0, delta: { content }, finish_reason: null }] })),
  { id: 'c2', model: 'deepseek-v4-flash', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
  { id: 'c2', model: 'deepseek-v4-flash', choices: [], usage: { prompt_tokens: 200, completion_tokens: 12 } },
]

const toolFrames = (callId: string, name: string, args: unknown) => {
  const json = JSON.stringify(args)
  return [
    { id: 'c1', model: 'deepseek-v4-flash', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: callId, type: 'function', function: { name, arguments: json.slice(0, 5) } }] }, finish_reason: null }] },
    { id: 'c1', model: 'deepseek-v4-flash', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: json.slice(5) } }] }, finish_reason: 'tool_calls' }] },
    { id: 'c1', model: 'deepseek-v4-flash', choices: [], usage: { prompt_tokens: 150, completion_tokens: 8 } },
  ]
}

interface Setup {
  steps?: MockStep[]
  usage?: Record<string, unknown>[]
  respond?: (spec: QuerySpec) => unknown
}

function setup({ steps = [], usage = [], respond = () => [] }: Setup = {}) {
  const store = memoryChatStore()
  const usageTable = memoryUsageTable(usage)
  const dataSpecs: QuerySpec[] = []
  const db: QueryExecutor = {
    async run(spec) {
      if (spec.table === 'ai_usage') return usageTable.run(spec)
      dataSpecs.push(spec)
      return respond(spec)
    },
  }
  const { fetch, calls } = mockFetch(steps.length > 0 ? steps : [new Error('no AI call expected')])
  const ai = createAiClient({
    config: new AiConfig('https://nan.test/v1', 'test-key'),
    fetch,
    logger: silentLogger,
    retry: { maxRetries: 0 },
  })
  const handler = createChatHandler({
    store,
    db,
    ai: () => ai,
    now: () => NOW,
    logger: silentLogger,
    authenticate: async (header) => (header === 'Bearer athlete-jwt' ? ATHLETE : header === 'Bearer other-jwt' ? OTHER : null),
  })
  const post = (body: unknown, jwt = 'athlete-jwt') =>
    handler(new Request('https://fn.test/chat', { method: 'POST', headers: { authorization: `Bearer ${jwt}` }, body: JSON.stringify(body) }))
  return { store, usageTable, dataSpecs, calls, handler, post }
}

describe('chat handler: request guard', () => {
  it('rejects a request without a valid JWT before touching data', async () => {
    const { handler, store } = setup()
    const res = await handler(new Request('https://fn.test/chat', { method: 'POST', body: JSON.stringify({ action: 'list_threads' }) }))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized', message: 'sign in again' })
    expect(store.threads).toHaveLength(0)
  })

  it('answers the CORS preflight and refuses other methods', async () => {
    const { handler } = setup()
    expect((await handler(new Request('https://fn.test/chat', { method: 'OPTIONS' }))).status).toBe(204)
    expect((await handler(new Request('https://fn.test/chat', { method: 'GET' }))).status).toBe(405)
  })

  it('rejects an empty message and an athlete_id smuggled in the body', async () => {
    const { post, store } = setup()
    const empty = await post({ action: 'send', message: '   ', locale: 'es' })
    expect(empty.status).toBe(400)
    expect(await empty.json()).toEqual({ error: 'bad_request', message: 'message: must not be empty' })
    const smuggled = await post({ action: 'list_threads', athlete_id: OTHER })
    expect(smuggled.status).toBe(400)
    expect(store.threads).toHaveLength(0)
  })
})

describe('chat handler: send streams SSE events', () => {
  it('emits thread, delta, tool_result, usage and done in order and persists every message', async () => {
    const activity = { id: ACTIVITY, sport: 'running', name: 'Rodaje', started_at: '2026-12-17T07:00:00Z', distance_m: 10000 }
    const { post, store, calls, dataSpecs, usageTable } = setup({
      steps: [
        providerStream(toolFrames('call_1', 'get_activities', { limit: 5 })),
        providerStream(textFrames(['Ayer corriste ', '10 km.'])),
      ],
      respond: (spec) => (spec.table === 'activities_for_ai' ? [activity] : []),
    })

    const res = await post({ action: 'send', message: '¿Qué hice ayer?', locale: 'es' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    const events = await readSseEvents(res)
    const thread = store.threads[0]
    expect(thread?.title).toBe('¿Qué hice ayer?')
    const assistantId = store.messages.at(-1)?.id
    expect(events).toEqual<ChatEvent[]>([
      { type: 'thread', threadId: thread?.id ?? '', title: '¿Qué hice ayer?' },
      { type: 'tool_result', toolCallId: 'call_1', name: 'get_activities', result: { ok: true, data: { activities: [activity] } } },
      { type: 'delta', text: 'Ayer corriste ' },
      { type: 'delta', text: '10 km.' },
      { type: 'usage', tokensIn: 350, tokensOut: 20, model: 'deepseek-v4-flash' },
      { type: 'done', messageId: assistantId ?? '', threadId: thread?.id ?? '' },
    ])

    expect(store.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', '¿Qué hice ayer?'],
      ['assistant', ''],
      ['tool', JSON.stringify({ ok: true, data: { activities: [activity] } })],
      ['assistant', 'Ayer corriste 10 km.'],
    ])
    expect(store.messages[1]?.tool_calls).toEqual([
      { id: 'call_1', type: 'function', function: { name: 'get_activities', arguments: '{"limit":5}' } },
    ])
    expect(store.messages[2]?.tool_results).toEqual({
      tool_call_id: 'call_1',
      name: 'get_activities',
      result: { ok: true, data: { activities: [activity] } },
    })
    expect(store.messages[3]).toMatchObject({ tokens_in: 350, tokens_out: 20, model: 'deepseek-v4-flash' })

    // The tool read the AI view, bound to the authenticated athlete.
    expect(dataSpecs).toHaveLength(1)
    expect(dataSpecs[0]).toMatchObject({ table: 'activities_for_ai' })
    expect(dataSpecs[0]?.kind === 'select' && dataSpecs[0].filters).toContainEqual({ op: 'eq', column: 'athlete_id', value: ATHLETE })

    // Second model call carries the system prompt, the user turn, the call and its result.
    const second = JSON.parse(String(calls[1]?.init.body)) as { messages: Array<{ role: string }>; stream: boolean; tools: unknown[] }
    expect(second.stream).toBe(true)
    expect(second.tools.length).toBeGreaterThan(0)
    expect(second.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool'])

    // One quota unit and the tokens of both rounds.
    expect(usageTable.rows).toEqual([
      expect.objectContaining({ athlete_id: ATHLETE, feature: 'chat', day: TODAY, count: 1, tokens_in: 350, tokens_out: 20 }),
    ])
  })

  it('emits a proposal event and stores it without writing any plan row', async () => {
    const session = '44444444-4444-4444-8444-444444444444'
    const { post, store, dataSpecs } = setup({
      steps: [
        providerStream(toolFrames('call_m', 'move_session', { session_id: session, new_date: '2026-12-20' })),
        providerStream(textFrames(['Te propongo moverla.'])),
      ],
      respond: (spec) =>
        spec.table === 'planned_sessions' ? { id: session, scheduled_date: '2026-12-19', title: 'Series', status: 'planned' } : [],
    })
    const events = await readSseEvents(await post({ action: 'send', message: 'Mueve las series al domingo', locale: 'es' }))
    const proposal = events.find((e) => e.type === 'proposal')
    expect(proposal).toEqual({
      type: 'proposal',
      toolCallId: 'call_m',
      name: 'move_session',
      proposal: {
        type: 'proposal',
        kind: 'move_session',
        applied: false,
        session_id: session,
        title: 'Series',
        from_date: '2026-12-19',
        to_date: '2026-12-20',
        reason: null,
      },
    })
    expect(store.messages.find((m) => m.role === 'tool')?.tool_results?.proposal).toEqual(proposal?.type === 'proposal' ? proposal.proposal : null)
    expect(dataSpecs.every((s) => s.kind === 'select')).toBe(true)
  })

  it('reuses the thread title rule: long first messages are cut to 60 characters', async () => {
    const { post, store } = setup({ steps: [providerStream(textFrames(['Vale.']))] })
    const long = 'Quiero preparar una media maratón en marzo y no sé cuántos días entrenar por semana'
    await readSseEvents(await post({ action: 'send', message: long, locale: 'es' }))
    const title = store.threads[0]?.title ?? ''
    expect(title.length).toBeLessThanOrEqual(60)
    expect(title).toBe('Quiero preparar una media maratón en marzo y no sé cuántos…')
  })

  it('stops with quota_exceeded before persisting or calling the model when the daily limit is used', async () => {
    const { post, store, calls } = setup({
      usage: [{ id: 'u1', athlete_id: ATHLETE, day: TODAY, feature: 'chat', count: CHAT_MESSAGES_PER_DAY, tokens_in: 0, tokens_out: 0 }],
    })
    const events = await readSseEvents(await post({ action: 'send', message: 'Hola', locale: 'es' }))
    expect(events).toEqual([
      { type: 'error', code: 'quota_exceeded', message: `daily chat limit reached (${CHAT_MESSAGES_PER_DAY}); available again on 2026-12-19` },
    ])
    expect(store.threads).toHaveLength(0)
    expect(store.messages).toHaveLength(0)
    expect(calls).toHaveLength(0)
  })

  it('reports a provider failure as one error event and keeps the user message', async () => {
    const { post, store } = setup({ steps: [jsonResponse({ error: { message: 'overloaded' } }, 503)] })
    const events = await readSseEvents(await post({ action: 'send', message: 'Hola', locale: 'es' }))
    expect(events.map((e) => e.type)).toEqual(['thread', 'error'])
    expect(events[1]).toEqual({ type: 'error', code: 'ai_unavailable', message: 'the assistant is not available right now' })
    expect(store.messages.map((m) => m.role)).toEqual(['user'])
  })

  it('does not store the user message twice when the client retries after an error', async () => {
    const { post, store } = setup({ steps: [jsonResponse({ error: 'down' }, 503), providerStream(textFrames(['Hola.']))] })
    const first = await readSseEvents(await post({ action: 'send', message: 'Hola', locale: 'es' }))
    const threadId = first[0]?.type === 'thread' ? first[0].threadId : ''
    const second = await readSseEvents(await post({ action: 'send', threadId, message: 'Hola', locale: 'es', retry: true }))
    expect(second.at(-1)?.type).toBe('done')
    expect(store.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Hola'],
      ['assistant', 'Hola.'],
    ])
  })
})

describe('chat handler: dictation fallback (audio)', () => {
  const clip = btoa('fake-webm-bytes')

  it('transcribes audioBase64 with Whisper and sends the transcript as the user message', async () => {
    const { post, store, calls } = setup({
      steps: [jsonResponse({ text: '  ¿Cómo voy esta semana? ' }), providerStream(textFrames(['Bien.']))],
    })
    const events = await readSseEvents(
      await post({ action: 'send', message: '', locale: 'es', audioBase64: clip, audioMimeType: 'audio/webm;codecs=opus' }),
    )
    expect(events.slice(0, 2)).toEqual([
      { type: 'transcript', text: '¿Cómo voy esta semana?' },
      { type: 'thread', threadId: store.threads[0]?.id ?? '', title: '¿Cómo voy esta semana?' },
    ])
    expect(calls[0]?.url).toBe('https://nan.test/v1/audio/transcriptions')
    const form = calls[0]?.init.body
    expect(form).toBeInstanceOf(FormData)
    if (form instanceof FormData) {
      expect(form.get('model')).toBe('whisper')
      expect(form.get('language')).toBe('es')
      const file = form.get('file')
      expect(file).toBeInstanceOf(Blob)
      if (file instanceof File) expect(file.name).toBe('dictation.webm')
    }
    // Only the text is persisted, never the audio.
    expect(store.messages[0]).toMatchObject({ role: 'user', content: '¿Cómo voy esta semana?' })
    expect(JSON.stringify(store.messages)).not.toContain(clip)
  })

  it('returns an editable transcript through the transcribe action', async () => {
    const { post, usageTable } = setup({ steps: [jsonResponse({ text: 'Rodaje suave mañana' })] })
    const res = await post({ action: 'transcribe', locale: 'en', audioBase64: clip })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ text: 'Rodaje suave mañana' })
    expect(usageTable.rows[0]).toMatchObject({ feature: 'chat', count: 1 })
  })

  it('rejects audio that is not base64 and reports an empty transcript', async () => {
    const bad = setup()
    const badRes = await bad.post({ action: 'transcribe', locale: 'es', audioBase64: '***' })
    expect(badRes.status).toBe(400)
    expect(await badRes.json()).toEqual({ error: 'invalid_audio', message: 'audio is not valid base64' })

    const silent = setup({ steps: [jsonResponse({ text: '   ' })] })
    const events = await readSseEvents(await silent.post({ action: 'send', message: '', locale: 'es', audioBase64: clip }))
    expect(events).toEqual([{ type: 'error', code: 'empty_transcript', message: 'nothing was heard in the recording' }])
    expect(silent.store.messages).toHaveLength(0)
  })
})

describe('chat handler: threads are scoped to the authenticated athlete', () => {
  it('lists, opens and deletes only the caller own threads', async () => {
    const { post, store } = setup()
    const created = await post({ action: 'create_thread' })
    expect(created.status).toBe(201)
    const { thread } = (await created.json()) as { thread: { id: string; title: string | null } }
    expect(thread.title).toBeNull()

    const otherThread = await store.createThread(OTHER, 'Privado')
    await store.insertMessage(OTHER, { threadId: otherThread.id, role: 'user', content: 'secreto' })

    const list = (await (await post({ action: 'list_threads' })).json()) as { threads: Array<{ id: string }> }
    expect(list.threads.map((t) => t.id)).toEqual([thread.id])

    const peek = await post({ action: 'get_thread', threadId: otherThread.id })
    expect(peek.status).toBe(404)
    expect(await peek.json()).toEqual({ error: 'not_found', message: 'thread not found' })

    const remove = await post({ action: 'delete_thread', threadId: otherThread.id })
    expect(remove.status).toBe(404)
    expect(store.threads.some((t) => t.id === otherThread.id)).toBe(true)

    expect((await post({ action: 'delete_thread', threadId: thread.id })).status).toBe(200)
    expect(store.threads.map((t) => t.athlete_id)).toEqual([OTHER])
  })

  it('refuses to send into another athlete thread without consuming quota', async () => {
    const { post, store, usageTable } = setup()
    const otherThread = await store.createThread(OTHER, 'Privado')
    const events = await readSseEvents(await post({ action: 'send', threadId: otherThread.id, message: 'Hola', locale: 'es' }))
    expect(events).toEqual([{ type: 'error', code: 'not_found', message: 'thread not found' }])
    expect(store.messages).toHaveLength(0)
    expect(usageTable.rows).toHaveLength(0)
  })

  it('returns stored messages with tool results when a thread is opened', async () => {
    const { post, store } = setup()
    const t = await store.createThread(ATHLETE, 'Semana')
    await store.insertMessage(ATHLETE, { threadId: t.id, role: 'user', content: 'Hola' })
    await store.insertMessage(ATHLETE, {
      threadId: t.id,
      role: 'tool',
      content: '{}',
      toolResults: { tool_call_id: 'c1', name: 'get_wellness', result: { ok: true, data: { profile: null } } },
    })
    const body = (await (await post({ action: 'get_thread', threadId: t.id })).json()) as {
      messages: Array<{ role: string; content: string; tool?: unknown }>
    }
    expect(body.messages.map((m) => m.role)).toEqual(['user', 'tool'])
    expect(body.messages[1]?.tool).toEqual({ toolCallId: 'c1', name: 'get_wellness', result: { ok: true, data: { profile: null } } })
  })
})
