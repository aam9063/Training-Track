// OpenAI-compatible client for NaN Builders (https://api.nan.builders/v1).
// Runs on Deno (Edge Functions) and Node (tests): only web-standard APIs (fetch, AbortController,
// FormData, Blob, ReadableStream, TextDecoder). `fetch` is injected so everything is testable
// without a key. The API key lives in a private field: it is sent only in the Authorization
// header, never in a body, a log line or an error message.

import { z } from './deps.ts'
import { AiError } from './errors.ts'
import { createLogger, type Logger } from './logger.ts'
import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  ENDPOINT_TIMEOUTS_MS,
  FEATURE_DEFAULTS,
  NAN_DEFAULT_API_BASE,
  RERANK_MODEL,
  STT_MAX_FILE_BYTES,
  STT_MODEL,
  TTS_MODEL,
  TTS_VOICES,
  type ReasoningEffort,
} from './models.ts'
import { REDACTED, redactText } from './redact.ts'
import { parseSse, readWithIdleTimeout } from './sse.ts'

// ─── Configuration ──────────────────────────────────────────────────────────

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>

export interface EnvSource {
  get(name: string): string | undefined
}

interface RuntimeGlobals {
  Deno?: { env: { get(name: string): string | undefined } }
  process?: { env: Record<string, string | undefined> }
}

/** Reads `Deno.env` on Edge Functions, `process.env` elsewhere. */
export function defaultEnv(): EnvSource {
  const g = globalThis as RuntimeGlobals
  if (g.Deno) {
    const denoEnv = g.Deno.env
    return { get: (name) => denoEnv.get(name) }
  }
  const processEnv = g.process?.env ?? {}
  return { get: (name) => processEnv[name] }
}

export class AiConfig {
  readonly apiBase: string
  readonly #apiKey: string

  constructor(apiBase: string, apiKey: string) {
    this.apiBase = apiBase.replace(/\/+$/, '')
    this.#apiKey = apiKey
  }

  authorizationHeader(): string {
    return `Bearer ${this.#apiKey}`
  }

  /** The key never appears when the config is serialized or logged. */
  toJSON(): { apiBase: string; apiKey: string } {
    return { apiBase: this.apiBase, apiKey: REDACTED }
  }
}

/** Reads `NAN_API_BASE` (optional, defaults to the public endpoint) and `NAN_API_KEY` (required). */
export function loadAiConfig(env: EnvSource = defaultEnv()): AiConfig {
  const apiKey = env.get('NAN_API_KEY')?.trim()
  if (!apiKey) {
    throw new AiError('NAN_API_KEY is not set', { kind: 'config', providerCode: 'missing_api_key' })
  }
  const apiBase = env.get('NAN_API_BASE')?.trim() || NAN_DEFAULT_API_BASE
  if (!/^https?:\/\//.test(apiBase)) {
    throw new AiError('NAN_API_BASE must be an http(s) URL', { kind: 'config', providerCode: 'invalid_api_base' })
  }
  return new AiConfig(apiBase, apiKey)
}

// ─── Request / response types ───────────────────────────────────────────────

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
    strict?: boolean
  }
}

export type ToolChoice = 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } }

export type ResponseFormat =
  | { type: 'text' }
  | { type: 'json_object' }
  | { type: 'json_schema'; json_schema: { name: string; schema: Record<string, unknown>; strict?: boolean } }

export interface ChatRequest {
  messages: ChatMessage[]
  model?: string
  tools?: ToolDefinition[]
  toolChoice?: ToolChoice
  parallelToolCalls?: boolean
  responseFormat?: ResponseFormat
  temperature?: number
  maxTokens?: number
  reasoningEffort?: ReasoningEffort
}

export interface CallOptions {
  /** Per-attempt timeout; for streams it bounds the wait for response headers. */
  timeoutMs?: number
  /** Max silence between SSE chunks (streams only). */
  idleTimeoutMs?: number
  /** Caller cancellation (e.g. the browser closed the chat request). Never retried. */
  signal?: AbortSignal
}

export interface Usage {
  promptTokens: number
  completionTokens: number
  reasoningTokens: number
}

export interface ChatCompletionResult {
  id: string | null
  /** Model the provider says it served (L4: pin and log it). */
  model: string | null
  content: string | null
  reasoningContent: string | null
  toolCalls: ToolCall[]
  finishReason: string | null
  usage: Usage | null
  /** Non-streamed calls carry `x-nan-truncated-in-reasoning: true` when reasoning ate the budget. */
  truncatedInReasoning: boolean
}

export interface ChatCompletionChunk {
  id: string | null
  model: string | null
  choices: Array<{
    index: number
    delta: {
      role?: string
      content?: string | null
      reasoning_content?: string | null
      tool_calls?: Array<{
        index: number
        id?: string
        type?: string
        function?: { name?: string; arguments?: string }
      }>
    }
    finish_reason: string | null
  }>
  usage: Usage | null
}

export interface EmbedResult {
  embeddings: number[][]
  model: string | null
  usage: { promptTokens: number }
}

export interface TranscribeRequest {
  audio: Blob
  filename?: string
  /** ISO-639-1 hint. Omit to let Whisper detect the language. */
  language?: string
  responseFormat?: 'json' | 'verbose_json'
}

export interface TranscribeResult {
  text: string
  language: string | null
  durationS: number | null
}

export interface SpeakRequest {
  input: string
  voice?: string
  locale?: keyof typeof TTS_VOICES
  format?: 'mp3' | 'wav' | 'opus' | 'flac'
  speed?: number
}

export interface SpeakResult {
  audio: ArrayBuffer
  contentType: string
}

export interface RerankResult {
  results: Array<{ index: number; relevanceScore: number }>
}

// ─── Provider payload schemas (loose: unknown extra fields are ignored) ─────

const UsageSchema = z
  .looseObject({
    prompt_tokens: z.number().int().nonnegative().optional(),
    completion_tokens: z.number().int().nonnegative().optional(),
    completion_tokens_details: z
      .looseObject({ reasoning_tokens: z.number().int().nonnegative().nullish() })
      .nullish(),
  })
  .nullish()

const ToolCallSchema = z.looseObject({
  id: z.string(),
  type: z.literal('function').optional(),
  function: z.looseObject({ name: z.string(), arguments: z.string().default('') }),
})

const ChatResponseSchema = z.looseObject({
  id: z.string().nullish(),
  model: z.string().nullish(),
  choices: z
    .array(
      z.looseObject({
        message: z.looseObject({
          content: z.string().nullish(),
          reasoning_content: z.string().nullish(),
          tool_calls: z.array(ToolCallSchema).nullish(),
        }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: UsageSchema,
})

const ChunkSchema = z.looseObject({
  id: z.string().nullish(),
  model: z.string().nullish(),
  choices: z
    .array(
      z.looseObject({
        index: z.number().int().default(0),
        delta: z
          .looseObject({
            role: z.string().optional(),
            content: z.string().nullish(),
            reasoning_content: z.string().nullish(),
            tool_calls: z
              .array(
                z.looseObject({
                  index: z.number().int().default(0),
                  id: z.string().optional(),
                  type: z.string().optional(),
                  function: z.looseObject({ name: z.string().optional(), arguments: z.string().optional() }).optional(),
                }),
              )
              .optional(),
          })
          .default({}),
        finish_reason: z.string().nullish(),
      }),
    )
    .default([]),
  usage: UsageSchema,
})

const ProviderErrorSchema = z.looseObject({
  error: z
    .union([
      z.string(),
      z.looseObject({
        message: z.string().optional(),
        code: z.union([z.string(), z.number()]).nullish(),
        type: z.string().nullish(),
      }),
    ])
    .optional(),
  message: z.string().optional(),
})

const EmbeddingsResponseSchema = z.looseObject({
  model: z.string().nullish(),
  data: z.array(z.looseObject({ index: z.number().int(), embedding: z.array(z.number()) })),
  usage: z.looseObject({ prompt_tokens: z.number().int().nonnegative().optional() }).nullish(),
})

const TranscriptionSchema = z.looseObject({
  text: z.string(),
  language: z.string().nullish(),
  duration: z.number().nullish(),
})

const RerankSchema = z.looseObject({
  results: z.array(z.looseObject({ index: z.number().int(), relevance_score: z.number() })),
})

function toUsage(raw: z.infer<typeof UsageSchema>): Usage | null {
  if (!raw) return null
  return {
    promptTokens: raw.prompt_tokens ?? 0,
    completionTokens: raw.completion_tokens ?? 0,
    reasoningTokens: raw.completion_tokens_details?.reasoning_tokens ?? 0,
  }
}

// ─── Request building (exported for tests and callers that log metadata) ────

export function validateChatRequest(req: ChatRequest): void {
  if (req.messages.length === 0) {
    throw new AiError('messages must not be empty', { kind: 'invalid_request', providerCode: 'empty_messages' })
  }
  const format = req.responseFormat
  // [docs] deepseek-v4-flash rejects json_schema together with tools with a 400.
  if (format?.type === 'json_schema' && req.tools && req.tools.length > 0) {
    throw new AiError(
      'response_format json_schema cannot be combined with tools on deepseek-v4-flash; force one function tool instead',
      { kind: 'invalid_request', providerCode: 'json_schema_with_tools' },
    )
  }
  // [docs] json_object is rejected with a 400 unless the prompt contains the word JSON.
  if (format?.type === 'json_object') {
    const mentionsJson = req.messages.some((m) => typeof m.content === 'string' && /\bJSON\b/i.test(m.content))
    if (!mentionsJson) {
      throw new AiError('json_object requires the word JSON in the prompt', {
        kind: 'invalid_request',
        providerCode: 'json_object_without_json_word',
      })
    }
  }
}

export function buildChatBody(req: ChatRequest, stream: boolean): Record<string, unknown> {
  validateChatRequest(req)
  const defaults = FEATURE_DEFAULTS.chat
  const body: Record<string, unknown> = {
    model: req.model ?? defaults.model,
    messages: req.messages,
    stream,
  }
  if (req.temperature !== undefined) body.temperature = req.temperature
  if (req.maxTokens !== undefined) body.max_tokens = req.maxTokens
  if (req.reasoningEffort !== undefined) body.reasoning_effort = req.reasoningEffort
  if (req.tools && req.tools.length > 0) {
    body.tools = req.tools
    if (req.toolChoice !== undefined) body.tool_choice = req.toolChoice
    if (req.parallelToolCalls !== undefined) body.parallel_tool_calls = req.parallelToolCalls
  }
  if (req.responseFormat) body.response_format = req.responseFormat
  // [docs] without this flag streamed frames carry no token counts (needed for ai_usage).
  if (stream) body.stream_options = { include_usage: true }
  return body
}

// ─── Retry policy ───────────────────────────────────────────────────────────

export interface RetryPolicy {
  /** Retries after the first attempt (total attempts = maxRetries + 1). */
  maxRetries: number
  baseDelayMs: number
  maxDelayMs: number
  /** Upper bound applied to a provider `Retry-After`. */
  retryAfterCapMs: number
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 2,
  baseDelayMs: 500,
  maxDelayMs: 4_000,
  retryAfterCapMs: 10_000,
}

/** Only rate limits and server errors are retried; every other 4xx is a client bug. */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500
}

function parseRetryAfterMs(header: string | null, nowMs: number): number | null {
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const date = Date.parse(header)
  return Number.isNaN(date) ? null : Math.max(0, date - nowMs)
}

export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>

const defaultSleep: SleepFn = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AiError('request aborted by caller', { kind: 'aborted' }))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new AiError('request aborted by caller', { kind: 'aborted' }))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })

// ─── Client ─────────────────────────────────────────────────────────────────

export interface AiClientOptions {
  /** Defaults to `loadAiConfig(env)`. */
  config?: AiConfig
  env?: EnvSource
  /** Defaults to the global fetch. Inject a mock in tests. */
  fetch?: FetchLike
  retry?: Partial<RetryPolicy>
  logger?: Logger
  sleep?: SleepFn
  /** 0 <= random() < 1, used for backoff jitter. */
  random?: () => number
  now?: () => number
}

interface SendSpec {
  endpoint: string
  model: string
  timeoutMs: number
  signal?: AbortSignal
  stream: boolean
  build: () => { body: BodyInit; headers: Record<string, string> }
}

interface SendResult {
  response: Response
  attempts: number
  /** Aborts the request when the timer fires; call `release` once the body is consumed. */
  controller: AbortController
  timedOut: () => boolean
  release: () => void
}

export interface AiClient {
  readonly config: AiConfig
  chatCompletion(req: ChatRequest, options?: CallOptions): Promise<ChatCompletionResult>
  streamChatCompletion(req: ChatRequest, options?: CallOptions): AsyncGenerator<ChatCompletionChunk>
  embed(input: string | string[], options?: CallOptions & { model?: string }): Promise<EmbedResult>
  rerank(query: string, documents: string[], options?: CallOptions & { model?: string }): Promise<RerankResult>
  transcribe(req: TranscribeRequest, options?: CallOptions): Promise<TranscribeResult>
  speak(req: SpeakRequest, options?: CallOptions): Promise<SpeakResult>
}

export function createAiClient(options: AiClientOptions = {}): AiClient {
  const config = options.config ?? loadAiConfig(options.env)
  const fetchFn: FetchLike = options.fetch ?? ((input, init) => fetch(input, init))
  const policy: RetryPolicy = { ...DEFAULT_RETRY_POLICY, ...options.retry }
  const logger = options.logger ?? createLogger({ base: { module: 'ai' } })
  const sleep = options.sleep ?? defaultSleep
  const random = options.random ?? Math.random
  const now = options.now ?? Date.now

  const backoffMs = (retryIndex: number, retryAfterMs: number | null): number => {
    const exp = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** retryIndex)
    const jittered = Math.round(exp * (0.5 + random() / 2))
    if (retryAfterMs === null) return jittered
    return Math.max(jittered, Math.min(retryAfterMs, policy.retryAfterCapMs))
  }

  async function readProviderError(response: Response, endpoint: string, attempts: number): Promise<AiError> {
    let text = ''
    try {
      text = (await response.text()).slice(0, 4_000)
    } catch {
      text = ''
    }
    let providerCode: string | null = null
    let providerMessage = response.statusText || 'request failed'
    try {
      const parsed = ProviderErrorSchema.safeParse(JSON.parse(text))
      if (parsed.success) {
        const err = parsed.data.error
        if (typeof err === 'string') providerMessage = err
        else if (err) {
          providerMessage = err.message ?? providerMessage
          providerCode = err.code === undefined || err.code === null ? (err.type ?? null) : String(err.code)
        } else if (parsed.data.message) providerMessage = parsed.data.message
      }
    } catch {
      if (text) providerMessage = text
    }
    return new AiError(`NaN API ${response.status} on ${endpoint}: ${redactText(providerMessage).slice(0, 300)}`, {
      kind: 'http',
      status: response.status,
      providerCode,
      retryable: isRetryableStatus(response.status),
      attempts,
    })
  }

  async function send(spec: SendSpec): Promise<SendResult> {
    const url = `${config.apiBase}${spec.endpoint}`
    const started = now()
    let lastError: AiError | null = null

    for (let attempt = 1; attempt <= policy.maxRetries + 1; attempt++) {
      if (spec.signal?.aborted) {
        throw new AiError('request aborted by caller', { kind: 'aborted', attempts: attempt - 1 })
      }
      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, spec.timeoutMs)
      const onCallerAbort = () => controller.abort()
      spec.signal?.addEventListener('abort', onCallerAbort, { once: true })
      const release = () => {
        clearTimeout(timer)
        spec.signal?.removeEventListener('abort', onCallerAbort)
      }

      const { body, headers } = spec.build()
      let response: Response
      try {
        response = await fetchFn(url, {
          method: 'POST',
          headers: { Authorization: config.authorizationHeader(), ...headers },
          body,
          signal: controller.signal,
        })
      } catch (cause) {
        release()
        if (timedOut) {
          logger.warn('ai.timeout', { endpoint: spec.endpoint, model: spec.model, attempt, timeout_ms: spec.timeoutMs })
          throw new AiError(`NaN API timed out after ${spec.timeoutMs} ms on ${spec.endpoint}`, {
            kind: 'timeout',
            providerCode: 'timeout',
            attempts: attempt,
            cause,
          })
        }
        if (spec.signal?.aborted) {
          throw new AiError('request aborted by caller', { kind: 'aborted', attempts: attempt, cause })
        }
        lastError = new AiError(`network error calling NaN API on ${spec.endpoint}`, {
          kind: 'network',
          providerCode: 'network_error',
          retryable: true,
          attempts: attempt,
          cause,
        })
        if (attempt > policy.maxRetries) break
        const delay = backoffMs(attempt - 1, null)
        logger.warn('ai.retry', { endpoint: spec.endpoint, reason: 'network', attempt, delay_ms: delay })
        await sleep(delay, spec.signal)
        continue
      }

      if (response.ok) {
        if (spec.stream) clearTimeout(timer) // the idle timeout takes over while streaming
        return { response, attempts: attempt, controller, timedOut: () => timedOut, release }
      }

      release()
      const error = await readProviderError(response, spec.endpoint, attempt)
      if (!isRetryableStatus(response.status) || attempt > policy.maxRetries) {
        logger.error('ai.request_failed', {
          endpoint: spec.endpoint,
          model: spec.model,
          status: response.status,
          provider_code: error.providerCode,
          attempts: attempt,
          duration_ms: now() - started,
        })
        throw error
      }
      lastError = error
      const delay = backoffMs(attempt - 1, parseRetryAfterMs(response.headers.get('retry-after'), now()))
      logger.warn('ai.retry', { endpoint: spec.endpoint, status: response.status, attempt, delay_ms: delay })
      await sleep(delay, spec.signal)
    }

    const final = lastError ?? new AiError('NaN API request failed', { kind: 'network' })
    logger.error('ai.request_failed', {
      endpoint: spec.endpoint,
      model: spec.model,
      status: final.status,
      provider_code: final.providerCode,
      attempts: final.attempts,
      duration_ms: now() - started,
    })
    throw final
  }

  async function readJson(result: SendResult, spec: SendSpec): Promise<unknown> {
    try {
      return await result.response.json()
    } catch (cause) {
      if (result.timedOut()) {
        throw new AiError(`NaN API timed out after ${spec.timeoutMs} ms on ${spec.endpoint}`, {
          kind: 'timeout',
          providerCode: 'timeout',
          attempts: result.attempts,
          cause,
        })
      }
      throw new AiError(`NaN API returned a non-JSON body on ${spec.endpoint}`, {
        kind: 'parse',
        status: result.response.status,
        attempts: result.attempts,
        cause,
      })
    } finally {
      result.release()
    }
  }

  function parseOrThrow<T>(schema: z.ZodType<T>, raw: unknown, endpoint: string, result: SendResult): T {
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      throw new AiError(`NaN API returned an unexpected payload on ${endpoint}`, {
        kind: 'parse',
        status: result.response.status,
        providerCode: 'unexpected_payload',
        attempts: result.attempts,
      })
    }
    return parsed.data
  }

  const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' }

  return {
    config,

    async chatCompletion(req, callOptions = {}) {
      const body = buildChatBody(req, false)
      const model = String(body.model)
      const spec: SendSpec = {
        endpoint: '/chat/completions',
        model,
        timeoutMs: callOptions.timeoutMs ?? FEATURE_DEFAULTS.chat.timeoutMs,
        signal: callOptions.signal,
        stream: false,
        build: () => ({ body: JSON.stringify(body), headers: jsonHeaders }),
      }
      const started = now()
      const result = await send(spec)
      const data = parseOrThrow(ChatResponseSchema, await readJson(result, spec), spec.endpoint, result)
      const choice = data.choices[0]
      const usage = toUsage(data.usage)
      const out: ChatCompletionResult = {
        id: data.id ?? null,
        model: data.model ?? null,
        content: choice?.message.content ?? null,
        reasoningContent: choice?.message.reasoning_content ?? null,
        toolCalls: (choice?.message.tool_calls ?? []).map((call) => ({
          id: call.id,
          type: 'function' as const,
          function: { name: call.function.name, arguments: call.function.arguments },
        })),
        finishReason: choice?.finish_reason ?? null,
        usage,
        truncatedInReasoning: result.response.headers.get('x-nan-truncated-in-reasoning') === 'true',
      }
      logger.info('ai.request', {
        endpoint: spec.endpoint,
        model,
        served_model: out.model,
        status: result.response.status,
        attempts: result.attempts,
        duration_ms: now() - started,
        finish_reason: out.finishReason,
        tokens_in: usage?.promptTokens ?? null,
        tokens_out: usage?.completionTokens ?? null,
      })
      return out
    },

    async *streamChatCompletion(req, callOptions = {}) {
      const body = buildChatBody(req, true)
      const model = String(body.model)
      const spec: SendSpec = {
        endpoint: '/chat/completions',
        model,
        timeoutMs: callOptions.timeoutMs ?? FEATURE_DEFAULTS.chat.timeoutMs,
        signal: callOptions.signal,
        stream: true,
        build: () => ({
          body: JSON.stringify(body),
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        }),
      }
      const started = now()
      const result = await send(spec)
      const stream = result.response.body
      if (!stream) {
        result.release()
        throw new AiError('NaN API returned an empty stream', { kind: 'parse', attempts: result.attempts })
      }
      const idleMs = callOptions.idleTimeoutMs ?? ENDPOINT_TIMEOUTS_MS.streamIdle
      let servedModel: string | null = null
      let usage: Usage | null = null
      let completed = false
      try {
        const bytes = readWithIdleTimeout(stream, idleMs, () => {
          result.controller.abort()
          return new AiError(`NaN stream idle for ${idleMs} ms`, {
            kind: 'timeout',
            providerCode: 'stream_idle_timeout',
            attempts: result.attempts,
          })
        })
        for await (const event of parseSse(bytes)) {
          if (event.data === '[DONE]') {
            completed = true
            break
          }
          let raw: unknown
          try {
            raw = JSON.parse(event.data)
          } catch (cause) {
            throw new AiError('NaN stream sent a non-JSON frame', { kind: 'parse', attempts: result.attempts, cause })
          }
          const providerError = ProviderErrorSchema.safeParse(raw)
          if (providerError.success && providerError.data.error !== undefined) {
            const err = providerError.data.error
            const message = typeof err === 'string' ? err : (err.message ?? 'stream error')
            const code = typeof err === 'string' ? null : err.code === undefined || err.code === null ? (err.type ?? null) : String(err.code)
            throw new AiError(`NaN stream error: ${redactText(message).slice(0, 300)}`, {
              kind: 'http',
              status: result.response.status,
              providerCode: code,
              attempts: result.attempts,
            })
          }
          const chunk = parseOrThrow(ChunkSchema, raw, spec.endpoint, result)
          servedModel = chunk.model ?? servedModel
          const chunkUsage = toUsage(chunk.usage)
          if (chunkUsage) usage = chunkUsage
          yield {
            id: chunk.id ?? null,
            model: chunk.model ?? null,
            choices: chunk.choices.map((choice) => ({
              index: choice.index,
              delta: {
                ...(choice.delta.role !== undefined ? { role: choice.delta.role } : {}),
                ...(choice.delta.content !== undefined ? { content: choice.delta.content } : {}),
                ...(choice.delta.reasoning_content !== undefined
                  ? { reasoning_content: choice.delta.reasoning_content }
                  : {}),
                ...(choice.delta.tool_calls !== undefined ? { tool_calls: choice.delta.tool_calls } : {}),
              },
              finish_reason: choice.finish_reason ?? null,
            })),
            usage: chunkUsage,
          }
        }
        completed = true
      } finally {
        result.release()
        if (!completed) result.controller.abort()
        logger.info('ai.stream', {
          endpoint: spec.endpoint,
          model,
          served_model: servedModel,
          attempts: result.attempts,
          completed,
          duration_ms: now() - started,
          tokens_in: usage?.promptTokens ?? null,
          tokens_out: usage?.completionTokens ?? null,
        })
      }
    },

    async embed(input, callOptions = {}) {
      const inputs = typeof input === 'string' ? [input] : input
      if (inputs.length === 0) return { embeddings: [], model: null, usage: { promptTokens: 0 } }
      const model = callOptions.model ?? EMBEDDING_MODEL
      const embeddings: number[][] = []
      let promptTokens = 0
      let servedModel: string | null = null
      for (let offset = 0; offset < inputs.length; offset += EMBEDDING_BATCH_SIZE) {
        const batch = inputs.slice(offset, offset + EMBEDDING_BATCH_SIZE)
        const spec: SendSpec = {
          endpoint: '/embeddings',
          model,
          timeoutMs: callOptions.timeoutMs ?? ENDPOINT_TIMEOUTS_MS.embeddings,
          signal: callOptions.signal,
          stream: false,
          build: () => ({
            body: JSON.stringify({ model, input: batch, encoding_format: 'float' }),
            headers: jsonHeaders,
          }),
        }
        const result = await send(spec)
        const data = parseOrThrow(EmbeddingsResponseSchema, await readJson(result, spec), spec.endpoint, result)
        if (data.data.length !== batch.length) {
          throw new AiError(`expected ${batch.length} embeddings, got ${data.data.length}`, {
            kind: 'parse',
            providerCode: 'embedding_count_mismatch',
            attempts: result.attempts,
          })
        }
        const ordered = [...data.data].sort((a, b) => a.index - b.index)
        for (const item of ordered) {
          if (model === EMBEDDING_MODEL && item.embedding.length !== EMBEDDING_DIMENSIONS) {
            throw new AiError(`expected ${EMBEDDING_DIMENSIONS}-dim embeddings, got ${item.embedding.length}`, {
              kind: 'parse',
              providerCode: 'embedding_dimension_mismatch',
              attempts: result.attempts,
            })
          }
          embeddings.push(item.embedding)
        }
        promptTokens += data.usage?.prompt_tokens ?? 0
        servedModel = data.model ?? servedModel
      }
      logger.info('ai.request', { endpoint: '/embeddings', model, served_model: servedModel, inputs: inputs.length })
      return { embeddings, model: servedModel, usage: { promptTokens } }
    },

    async rerank(query, documents, callOptions = {}) {
      if (documents.length === 0) return { results: [] }
      const model = callOptions.model ?? RERANK_MODEL
      const spec: SendSpec = {
        endpoint: '/rerank',
        model,
        timeoutMs: callOptions.timeoutMs ?? ENDPOINT_TIMEOUTS_MS.rerank,
        signal: callOptions.signal,
        stream: false,
        build: () => ({ body: JSON.stringify({ model, query, documents }), headers: jsonHeaders }),
      }
      const result = await send(spec)
      const data = parseOrThrow(RerankSchema, await readJson(result, spec), spec.endpoint, result)
      return {
        results: data.results
          .map((r) => ({ index: r.index, relevanceScore: r.relevance_score }))
          .sort((a, b) => b.relevanceScore - a.relevanceScore),
      }
    },

    async transcribe(req, callOptions = {}) {
      if (req.audio.size === 0) {
        throw new AiError('audio is empty', { kind: 'invalid_request', providerCode: 'empty_audio' })
      }
      if (req.audio.size > STT_MAX_FILE_BYTES) {
        throw new AiError('audio exceeds the 25 MB transcription limit', {
          kind: 'invalid_request',
          providerCode: 'audio_too_large',
        })
      }
      const spec: SendSpec = {
        endpoint: '/audio/transcriptions',
        model: STT_MODEL,
        timeoutMs: callOptions.timeoutMs ?? ENDPOINT_TIMEOUTS_MS.transcription,
        signal: callOptions.signal,
        stream: false,
        build: () => {
          const form = new FormData()
          form.append('model', STT_MODEL)
          form.append('file', req.audio, req.filename ?? 'audio.webm')
          if (req.language) form.append('language', req.language)
          form.append('response_format', req.responseFormat ?? 'json')
          // No Content-Type: fetch sets the multipart boundary itself.
          return { body: form, headers: { Accept: 'application/json' } }
        },
      }
      const result = await send(spec)
      const data = parseOrThrow(TranscriptionSchema, await readJson(result, spec), spec.endpoint, result)
      return { text: data.text, language: data.language ?? null, durationS: data.duration ?? null }
    },

    async speak(req, callOptions = {}) {
      if (!req.input.trim()) {
        throw new AiError('input is empty', { kind: 'invalid_request', providerCode: 'empty_input' })
      }
      const voice = req.voice ?? TTS_VOICES[req.locale ?? 'es']
      const format = req.format ?? 'mp3'
      const spec: SendSpec = {
        endpoint: '/audio/speech',
        model: TTS_MODEL,
        timeoutMs: callOptions.timeoutMs ?? ENDPOINT_TIMEOUTS_MS.speech,
        signal: callOptions.signal,
        stream: false,
        build: () => ({
          body: JSON.stringify({
            model: TTS_MODEL,
            input: req.input,
            voice,
            response_format: format,
            ...(req.speed !== undefined ? { speed: req.speed } : {}),
          }),
          headers: { 'Content-Type': 'application/json' },
        }),
      }
      const result = await send(spec)
      try {
        const audio = await result.response.arrayBuffer()
        return { audio, contentType: result.response.headers.get('content-type') ?? `audio/${format}` }
      } catch (cause) {
        throw new AiError('could not read speech audio', {
          kind: result.timedOut() ? 'timeout' : 'parse',
          attempts: result.attempts,
          cause,
        })
      } finally {
        result.release()
      }
    },
  }
}

// ─── Stream accumulation ────────────────────────────────────────────────────

/** Folds streamed chunks into one result (content, reasoning, tool calls by index, usage). */
export async function accumulateChatStream(
  chunks: AsyncIterable<ChatCompletionChunk>,
  onDelta?: (text: string) => void,
): Promise<ChatCompletionResult> {
  let id: string | null = null
  let model: string | null = null
  let content = ''
  let reasoning = ''
  let finishReason: string | null = null
  let usage: Usage | null = null
  const calls = new Map<number, { id: string; name: string; arguments: string }>()

  for await (const chunk of chunks) {
    id = chunk.id ?? id
    model = chunk.model ?? model
    if (chunk.usage) usage = chunk.usage
    for (const choice of chunk.choices) {
      if (choice.index !== 0) continue
      const delta = choice.delta
      if (delta.content) {
        content += delta.content
        onDelta?.(delta.content)
      }
      if (delta.reasoning_content) reasoning += delta.reasoning_content
      for (const part of delta.tool_calls ?? []) {
        const current = calls.get(part.index) ?? { id: '', name: '', arguments: '' }
        if (part.id) current.id = part.id
        if (part.function?.name) current.name += part.function.name
        if (part.function?.arguments) current.arguments += part.function.arguments
        calls.set(part.index, current)
      }
      if (choice.finish_reason) finishReason = choice.finish_reason
    }
  }

  return {
    id,
    model,
    content: content.length > 0 ? content : null,
    reasoningContent: reasoning.length > 0 ? reasoning : null,
    toolCalls: [...calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => ({ id: call.id, type: 'function' as const, function: { name: call.name, arguments: call.arguments } })),
    finishReason,
    usage,
    truncatedInReasoning: false,
  }
}
