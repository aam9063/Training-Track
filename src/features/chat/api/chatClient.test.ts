// @vitest-environment node
import { ChatApiError, createChatClient } from './chatClient'
import { createSseDecoder, parseChatEvent } from './sse'
import type { ChatEvent } from '../model/types'

const encoder = new TextEncoder()

/** Response whose body arrives as the given byte chunks. */
function streamOf(chunks: Uint8Array[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function clientWith(respond: (body: Record<string, unknown>, init: RequestInit) => Response | Promise<Response>) {
  const requests: Array<{ url: string; init: RequestInit; body: Record<string, unknown> }> = []
  const client = createChatClient({
    endpoint: 'https://sb.test/functions/v1/chat',
    apiKey: 'anon',
    getAccessToken: async () => 'jwt-1',
    fetch: async (input, init = {}) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      requests.push({ url: String(input), init, body })
      return respond(body, init)
    },
  })
  return { client, requests }
}

const events: ChatEvent[] = [
  { type: 'thread', threadId: 't1', title: 'Hola' },
  { type: 'delta', text: 'Corriste 10 km ' },
  { type: 'delta', text: 'ayer, ¡bien! ñ' },
  { type: 'done', messageId: 'm1', threadId: 't1' },
]
const wire = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')

describe('createSseDecoder', () => {
  it('handles events split across chunks, CRLF line endings, comments and multi-line data', () => {
    const decoder = createSseDecoder()
    expect(decoder.push(': keep-alive\r\ndata: {"a"')).toEqual([])
    expect(decoder.push(':1}\r')).toEqual([])
    expect(decoder.push('\n\r\ndata: line1\ndata: line2\n')).toEqual(['{"a":1}'])
    expect(decoder.push('\n')).toEqual(['line1\nline2'])
    expect(decoder.push('data: tail')).toEqual([])
    expect(decoder.flush()).toEqual(['tail'])
  })

  it('ignores malformed or unknown payloads', () => {
    expect(parseChatEvent('not json')).toBeNull()
    expect(parseChatEvent('{"type":"mystery"}')).toBeNull()
    expect(parseChatEvent('{"type":"error","code":"weird","message":"x"}')).toEqual({ type: 'error', code: 'internal', message: 'x' })
  })
})

describe('chatClient.send', () => {
  it('posts the JWT, apikey and body, then dispatches every event in order', async () => {
    const { client, requests } = clientWith(() => streamOf([encoder.encode(wire)]))
    const seen: ChatEvent[] = []
    await client.send({ threadId: 't1', message: 'Hola', locale: 'es' }, { onEvent: (e) => seen.push(e) })
    expect(seen).toEqual(events)
    expect(requests[0]?.url).toBe('https://sb.test/functions/v1/chat')
    expect(requests[0]?.init.headers).toMatchObject({ Authorization: 'Bearer jwt-1', apikey: 'anon' })
    expect(requests[0]?.body).toEqual({ action: 'send', message: 'Hola', locale: 'es', threadId: 't1' })
  })

  it('reassembles events cut at every byte, including inside multi-byte characters', async () => {
    const bytes = encoder.encode(wire)
    const chunks = Array.from(bytes, (byte) => Uint8Array.of(byte))
    const { client } = clientWith(() => streamOf(chunks))
    const seen: ChatEvent[] = []
    await client.send({ threadId: null, message: 'Hola', locale: 'es' }, { onEvent: (e) => seen.push(e) })
    expect(seen).toEqual(events)
  })

  it('maps HTTP errors to typed ChatApiError codes', async () => {
    const unauthorized = clientWith(() => new Response(JSON.stringify({ error: 'unauthorized', message: 'sign in again' }), { status: 401 }))
    await expect(unauthorized.client.send({ threadId: null, message: 'x', locale: 'es' }, { onEvent: () => {} })).rejects.toMatchObject({
      code: 'unauthorized',
      status: 401,
    })
    const quota = clientWith(() => new Response(JSON.stringify({ error: 'quota_exceeded', message: 'limit' }), { status: 429 }))
    await expect(quota.client.transcribe({ base64: 'AAAA', mimeType: 'audio/webm' }, 'es')).rejects.toBeInstanceOf(ChatApiError)
    await expect(quota.client.transcribe({ base64: 'AAAA', mimeType: 'audio/webm' }, 'es')).rejects.toMatchObject({ code: 'quota_exceeded' })
  })

  it('rejects with an AbortError when the caller aborts mid-stream', async () => {
    const controller = new AbortController()
    const { client } = clientWith((_body, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(encoder.encode(`data: ${JSON.stringify(events[1])}\n\n`))
          init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')))
        },
      })
      return new Response(body, { status: 200 })
    })
    const seen: ChatEvent[] = []
    const pending = client.send(
      { threadId: null, message: 'x', locale: 'es' },
      {
        signal: controller.signal,
        onEvent: (e) => {
          seen.push(e)
          controller.abort()
        },
      },
    )
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(seen).toEqual([events[1]])
  })

  it('refuses to call the function without a session', async () => {
    const client = createChatClient({ endpoint: 'x', getAccessToken: async () => null, fetch: async () => new Response('{}') })
    await expect(client.listThreads()).rejects.toMatchObject({ code: 'unauthorized' })
  })
})

describe('chatClient thread actions', () => {
  it('parses threads and stored messages with tool results', async () => {
    const { client, requests } = clientWith((body) => {
      if (body.action === 'list_threads') {
        return Response.json({ threads: [{ id: 't1', title: 'Semana', lastMessageAt: '2026-12-18', createdAt: '2026-12-17' }] })
      }
      return Response.json({
        thread: { id: 't1', title: 'Semana', lastMessageAt: null, createdAt: '2026-12-17' },
        messages: [
          { id: 'm1', role: 'user', content: 'Hola', createdAt: '1' },
          { id: 'm2', role: 'tool', content: '{}', createdAt: '2', tool: { toolCallId: 'c1', name: 'get_wellness', result: { ok: true, data: {} } } },
          { id: 'bad', role: 'system', content: 'x', createdAt: '3' },
        ],
      })
    })
    expect(await client.listThreads()).toEqual([{ id: 't1', title: 'Semana', lastMessageAt: '2026-12-18', createdAt: '2026-12-17' }])
    const opened = await client.getThread('t1')
    expect(requests[1]?.body).toEqual({ action: 'get_thread', threadId: 't1' })
    expect(opened.messages).toEqual([
      { id: 'm1', role: 'user', content: 'Hola', createdAt: '1' },
      { id: 'm2', role: 'tool', content: '{}', createdAt: '2', tool: { toolCallId: 'c1', name: 'get_wellness', result: { ok: true, data: {} } } },
    ])
  })
})
