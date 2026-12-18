// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { AiConfig, accumulateChatStream, createAiClient, loadAiConfig, type AiClientOptions } from './client.ts'
import { AiError } from './errors.ts'
import { createLogger } from './logger.ts'
import { EMBEDDING_BATCH_SIZE, EMBEDDING_DIMENSIONS } from './models.ts'
import { bodyOf, hangingFetch, headersOf, jsonResponse, mockFetch, streamResponse, type MockStep } from './test-helpers.ts'

const KEY = 'sk-test-0123456789abcdef'
const env = (vars: Record<string, string | undefined>) => ({ get: (name: string) => vars[name] })

function chatBody(overrides: Record<string, unknown> = {}) {
  return {
    id: 'chatcmpl-1',
    model: 'deepseek-v4.1-flash',
    choices: [{ index: 0, message: { role: 'assistant', content: 'Hola' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 12, completion_tokens: 3, completion_tokens_details: { reasoning_tokens: 1 } },
    ...overrides,
  }
}

function setup(steps: MockStep[], options: Partial<AiClientOptions> = {}) {
  const { fetch, calls } = mockFetch(steps)
  const sleep = vi.fn(async (_ms: number) => {})
  const lines: string[] = []
  const client = createAiClient({
    env: env({ NAN_API_KEY: KEY }),
    fetch,
    sleep,
    random: () => 0,
    logger: createLogger({ sink: (_level, line) => lines.push(line) }),
    ...options,
  })
  return { client, calls, sleep, lines }
}

const userMsg = [{ role: 'user' as const, content: 'plan secreto del atleta' }]

describe('configuration', () => {
  it('requires NAN_API_KEY and defaults the base URL', () => {
    expect(() => loadAiConfig(env({}))).toThrowError(AiError)
    try {
      loadAiConfig(env({ NAN_API_KEY: '  ' }))
    } catch (error) {
      expect(error).toMatchObject({ kind: 'config', providerCode: 'missing_api_key' })
    }
    expect(loadAiConfig(env({ NAN_API_KEY: KEY })).apiBase).toBe('https://api.nan.builders/v1')
    expect(loadAiConfig(env({ NAN_API_KEY: KEY, NAN_API_BASE: 'https://proxy.local/v1/' })).apiBase).toBe(
      'https://proxy.local/v1',
    )
  })

  it('never exposes the key when serialized', () => {
    const config = new AiConfig('https://api.nan.builders/v1', KEY)
    expect(JSON.stringify(config)).not.toContain(KEY)
    expect(JSON.stringify({ config })).toContain('[redacted]')
    expect(config.authorizationHeader()).toBe(`Bearer ${KEY}`)
  })
})

describe('chatCompletion request building', () => {
  it('sends the key only in the Authorization header and maps options to the OpenAI body', async () => {
    const { client, calls, lines } = setup([jsonResponse(chatBody(), 200, { 'x-nan-truncated-in-reasoning': 'false' })])
    const result = await client.chatCompletion({
      messages: userMsg,
      tools: [{ type: 'function', function: { name: 'get_wellness', description: 'd', parameters: { type: 'object' } } }],
      toolChoice: 'auto',
      temperature: 0.2,
      maxTokens: 800,
      reasoningEffort: 'none',
    })

    expect(calls).toHaveLength(1)
    const call = calls[0]
    expect(call?.url).toBe('https://api.nan.builders/v1/chat/completions')
    expect(call?.init.method).toBe('POST')
    expect(headersOf(call)).toMatchObject({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' })
    const body = bodyOf(call)
    expect(body).toEqual({
      model: 'deepseek-v4-flash',
      messages: userMsg,
      stream: false,
      temperature: 0.2,
      max_tokens: 800,
      reasoning_effort: 'none',
      tools: [{ type: 'function', function: { name: 'get_wellness', description: 'd', parameters: { type: 'object' } } }],
      tool_choice: 'auto',
    })
    expect(String(call?.init.body)).not.toContain(KEY)

    expect(result).toMatchObject({
      model: 'deepseek-v4.1-flash',
      content: 'Hola',
      finishReason: 'stop',
      usage: { promptTokens: 12, completionTokens: 3, reasoningTokens: 1 },
      truncatedInReasoning: false,
    })
    // Logs carry metadata (served model) but never the key or the message text.
    const logged = lines.join('\n')
    expect(logged).toContain('deepseek-v4.1-flash')
    expect(logged).not.toContain(KEY)
    expect(logged).not.toContain('plan secreto')
  })

  it('parses tool calls and the truncated-in-reasoning header', async () => {
    const { client } = setup([
      jsonResponse(
        chatBody({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_calendar', arguments: '{"from":"2026-12-14"}' } }],
              },
              finish_reason: 'tool_calls',
            },
          ],
        }),
        200,
        { 'x-nan-truncated-in-reasoning': 'true' },
      ),
    ])
    const result = await client.chatCompletion({ messages: userMsg })
    expect(result.toolCalls).toEqual([
      { id: 'call_1', type: 'function', function: { name: 'get_calendar', arguments: '{"from":"2026-12-14"}' } },
    ])
    expect(result.truncatedInReasoning).toBe(true)
  })

  it('sends response_format json_schema without tools', async () => {
    const { client, calls } = setup([jsonResponse(chatBody())])
    const format = { type: 'json_schema' as const, json_schema: { name: 'x', schema: { type: 'object' }, strict: true } }
    await client.chatCompletion({ messages: userMsg, responseFormat: format })
    expect(bodyOf(calls[0]).response_format).toEqual(format)
  })

  it('rejects documented 400 combinations locally, without calling the API', async () => {
    const { client, calls } = setup([jsonResponse(chatBody())])
    await expect(
      client.chatCompletion({
        messages: userMsg,
        tools: [{ type: 'function', function: { name: 't', description: 'd', parameters: {} } }],
        responseFormat: { type: 'json_schema', json_schema: { name: 'x', schema: {} } },
      }),
    ).rejects.toMatchObject({ kind: 'invalid_request', providerCode: 'json_schema_with_tools' })
    await expect(client.chatCompletion({ messages: userMsg, responseFormat: { type: 'json_object' } })).rejects.toMatchObject({
      kind: 'invalid_request',
      providerCode: 'json_object_without_json_word',
    })
    await expect(client.chatCompletion({ messages: [] })).rejects.toMatchObject({ kind: 'invalid_request' })
    expect(calls).toHaveLength(0)
  })
})

describe('retry policy', () => {
  it('retries 429 and 5xx with backoff and honours Retry-After', async () => {
    const { client, calls, sleep } = setup([
      jsonResponse({ error: { message: 'slow down', code: 'rate_limited' } }, 429, { 'retry-after': '2' }),
      jsonResponse({ error: { message: 'upstream' } }, 502),
      jsonResponse(chatBody()),
    ])
    const result = await client.chatCompletion({ messages: userMsg })
    expect(result.content).toBe('Hola')
    expect(calls).toHaveLength(3)
    // random() = 0 → jitter factor 0.5: 500*0.5 = 250, raised to Retry-After 2000; then 1000*0.5 = 500.
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 500])
  })

  it('caps Retry-After', async () => {
    const { client, sleep } = setup([jsonResponse({}, 429, { 'retry-after': '120' }), jsonResponse(chatBody())])
    await client.chatCompletion({ messages: userMsg })
    expect(sleep.mock.calls[0]?.[0]).toBe(10_000)
  })

  it.each([400, 401, 403, 404, 422])('never retries %i', async (status) => {
    const { client, calls, sleep } = setup([
      jsonResponse({ error: { message: 'bad request', type: 'invalid_request_error', code: 'bad_param' } }, status),
      jsonResponse(chatBody()),
    ])
    const error = await client.chatCompletion({ messages: userMsg }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AiError)
    expect(error).toMatchObject({ kind: 'http', status, providerCode: 'bad_param', retryable: false, attempts: 1 })
    expect(calls).toHaveLength(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('gives up after maxRetries + 1 attempts on persistent 5xx', async () => {
    const { client, calls } = setup([jsonResponse({ error: { message: 'down', type: 'server_error' } }, 503)])
    const error = await client.chatCompletion({ messages: userMsg }).catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'http', status: 503, providerCode: 'server_error', retryable: true, attempts: 3 })
    expect(calls).toHaveLength(3)
  })

  it('honours a custom retry budget', async () => {
    const { client, calls } = setup([jsonResponse({}, 500)], { retry: { maxRetries: 0 } })
    await expect(client.chatCompletion({ messages: userMsg })).rejects.toMatchObject({ status: 500, attempts: 1 })
    expect(calls).toHaveLength(1)
  })

  it('retries network errors, then reports them', async () => {
    const ok = setup([new TypeError('fetch failed'), jsonResponse(chatBody())])
    await expect(ok.client.chatCompletion({ messages: userMsg })).resolves.toMatchObject({ content: 'Hola' })
    expect(ok.calls).toHaveLength(2)

    const failing = setup([new TypeError('fetch failed')])
    await expect(failing.client.chatCompletion({ messages: userMsg })).rejects.toMatchObject({
      kind: 'network',
      status: null,
      providerCode: 'network_error',
      attempts: 3,
    })
    expect(failing.calls).toHaveLength(3)
  })

  it('redacts secrets echoed in provider error messages', async () => {
    const { client } = setup([jsonResponse({ error: { message: `invalid key Bearer ${KEY} for ana@example.com` } }, 401)])
    const error = await client.chatCompletion({ messages: userMsg }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AiError)
    expect((error as AiError).message).not.toContain(KEY)
    expect((error as AiError).message).not.toContain('ana@example.com')
  })
})

describe('timeouts and cancellation', () => {
  it('aborts after timeoutMs and does not retry', async () => {
    const fetchSpy = vi.fn(hangingFetch())
    const client = createAiClient({ env: env({ NAN_API_KEY: KEY }), fetch: fetchSpy, sleep: async () => {}, logger: createLogger({ sink: () => {} }) })
    const error = await client.chatCompletion({ messages: userMsg }, { timeoutMs: 20 }).catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'timeout', providerCode: 'timeout', attempts: 1 })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const signal = fetchSpy.mock.calls[0]?.[1].signal
    expect(signal?.aborted).toBe(true)
  })

  it('maps a caller abort to kind aborted', async () => {
    const client = createAiClient({ env: env({ NAN_API_KEY: KEY }), fetch: hangingFetch(), logger: createLogger({ sink: () => {} }) })
    const controller = new AbortController()
    const pending = client.chatCompletion({ messages: userMsg }, { signal: controller.signal, timeoutMs: 5_000 })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ kind: 'aborted' })
  })
})

describe('streaming', () => {
  const frames = [
    ': keep-alive\n\n',
    'data: {"id":"c1","model":"deepseek-v4.1-flash","choices":[{"index":0,"delta":{"role":"assistant","content":"Ho"},"finish_reason":null}]}\r\n\r\n',
    'data: {"id":"c1","choices":[{"index":0,"delta":{"content":"la"},"finish_reason":null}]}\n',
    '\ndata: {"id":"c1","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_9","type":"function","function":{"name":"get_cal',
    'endar","arguments":"{\\"from\\":"}}]},"finish_reason":null}]}\n\n',
    'data: {"id":"c1","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"2026-12-14\\"}"}}]},"finish_reason":"tool_calls"}]}\n\n',
    'data: {"id":"c1","choices":[],"usage":{"prompt_tokens":40,"completion_tokens":9}}\n\n',
    'data: [DONE]\n\n',
  ]

  it('requests SSE with usage and yields parsed chunks across split frames', async () => {
    const { client, calls } = setup([streamResponse(frames)])
    const deltas: string[] = []
    const result = await accumulateChatStream(client.streamChatCompletion({ messages: userMsg }), (d) => deltas.push(d))

    expect(bodyOf(calls[0])).toMatchObject({ stream: true, stream_options: { include_usage: true } })
    expect(headersOf(calls[0]).Accept).toBe('text/event-stream')
    expect(deltas).toEqual(['Ho', 'la'])
    expect(result).toMatchObject({
      model: 'deepseek-v4.1-flash',
      content: 'Hola',
      finishReason: 'tool_calls',
      usage: { promptTokens: 40, completionTokens: 9, reasoningTokens: 0 },
      toolCalls: [{ id: 'call_9', type: 'function', function: { name: 'get_calendar', arguments: '{"from":"2026-12-14"}' } }],
    })
  })

  it('throws a typed error on an error frame', async () => {
    const { client } = setup([
      streamResponse([
        'data: {"choices":[{"index":0,"delta":{"content":"a"}}]}\n\n',
        'data: {"error":{"message":"overloaded","code":"overloaded"}}\n\n',
      ]),
    ])
    await expect(accumulateChatStream(client.streamChatCompletion({ messages: userMsg }))).rejects.toMatchObject({
      kind: 'http',
      providerCode: 'overloaded',
    })
  })

  it('aborts a stream that goes idle', async () => {
    const { client } = setup([streamResponse(['data: {"choices":[{"index":0,"delta":{"content":"a"}}]}\n\n'], { hangAfter: true })])
    await expect(
      accumulateChatStream(client.streamChatCompletion({ messages: userMsg }, { idleTimeoutMs: 20 })),
    ).rejects.toMatchObject({ kind: 'timeout', providerCode: 'stream_idle_timeout' })
  })

  it('retries a 503 before the stream starts', async () => {
    const { client, calls } = setup([jsonResponse({}, 503), streamResponse(['data: {"choices":[{"index":0,"delta":{"content":"ok"}}]}\n\n', 'data: [DONE]\n\n'])])
    const result = await accumulateChatStream(client.streamChatCompletion({ messages: userMsg }))
    expect(result.content).toBe('ok')
    expect(calls).toHaveLength(2)
  })
})

describe('embeddings, rerank, speech', () => {
  const vector = (seed: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, () => seed)

  it('batches inputs and keeps input order', async () => {
    const respond: MockStep = async (_url, init) => {
      const input = (JSON.parse(String(init.body)) as { input: string[] }).input
      const data = input.map((text, index) => ({ index, embedding: vector(Number(text)) })).reverse()
      return jsonResponse({ model: 'qwen3-embedding', data, usage: { prompt_tokens: input.length } })
    }
    const { client, calls } = setup([respond])
    const inputs = Array.from({ length: EMBEDDING_BATCH_SIZE + 1 }, (_, i) => String(i))
    const result = await client.embed(inputs)

    expect(calls).toHaveLength(2)
    expect(calls[0]?.url).toBe('https://api.nan.builders/v1/embeddings')
    expect(bodyOf(calls[0])).toEqual({ model: 'qwen3-embedding', input: inputs.slice(0, EMBEDDING_BATCH_SIZE), encoding_format: 'float' })
    expect(result.embeddings.map((e) => e[0])).toEqual(inputs.map(Number))
    expect(result.usage.promptTokens).toBe(inputs.length)
  })

  it('rejects vectors that do not fit halfvec(4096)', async () => {
    const { client } = setup([jsonResponse({ data: [{ index: 0, embedding: [0.1, 0.2] }] })])
    await expect(client.embed('hola')).rejects.toMatchObject({ kind: 'parse', providerCode: 'embedding_dimension_mismatch' })
  })

  it('reranks with the documented payload', async () => {
    const { client, calls } = setup([
      jsonResponse({ results: [{ index: 1, relevance_score: 0.2 }, { index: 0, relevance_score: 0.9 }] }),
    ])
    const result = await client.rerank('q', ['a', 'b'])
    expect(bodyOf(calls[0])).toEqual({ model: 'rerank', query: 'q', documents: ['a', 'b'] })
    expect(result.results).toEqual([
      { index: 0, relevanceScore: 0.9 },
      { index: 1, relevanceScore: 0.2 },
    ])
  })

  it('transcribes audio as multipart without a manual Content-Type', async () => {
    const { client, calls } = setup([jsonResponse({ text: 'hola', language: 'es', duration: 1.5 })])
    const result = await client.transcribe({ audio: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }) })
    const call = calls[0]
    expect(call?.url).toBe('https://api.nan.builders/v1/audio/transcriptions')
    expect(headersOf(call)['Content-Type']).toBeUndefined()
    expect(headersOf(call).Authorization).toBe(`Bearer ${KEY}`)
    const form = call?.init.body as FormData
    expect(form.get('model')).toBe('whisper')
    expect(form.get('response_format')).toBe('json')
    expect(form.get('language')).toBeNull() // auto-detect
    expect(form.get('file')).toBeInstanceOf(Blob)
    expect(result).toEqual({ text: 'hola', language: 'es', durationS: 1.5 })
  })

  it('rejects audio over 25 MB locally', async () => {
    const { client, calls } = setup([jsonResponse({ text: '' })])
    const big = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)])
    await expect(client.transcribe({ audio: big })).rejects.toMatchObject({ kind: 'invalid_request', providerCode: 'audio_too_large' })
    expect(calls).toHaveLength(0)
  })

  it('synthesizes speech with the locale voice', async () => {
    const { client, calls } = setup([new Response(new Uint8Array([9, 9]), { headers: { 'content-type': 'audio/mpeg' } })])
    const result = await client.speak({ input: 'Hola', locale: 'es' })
    expect(bodyOf(calls[0])).toEqual({ model: 'kokoro', input: 'Hola', voice: 'ef_dora', response_format: 'mp3' })
    expect(result.contentType).toBe('audio/mpeg')
    expect(result.audio.byteLength).toBe(2)
  })
})
