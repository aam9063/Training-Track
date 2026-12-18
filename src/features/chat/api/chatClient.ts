import type { ChatErrorCode, ChatEvent, MessageView, SendInput, ThreadSummary } from '../model/types'
import { createSseDecoder, errorCode, parseChatEvent } from './sse'

export class ChatApiError extends Error {
  readonly code: ChatErrorCode
  readonly status: number
  constructor(code: ChatErrorCode, message: string, status: number) {
    super(message)
    this.name = 'ChatApiError'
    this.code = code
    this.status = status
  }
}

export interface ChatClientOptions {
  /** `<SUPABASE_URL>/functions/v1/chat` */
  endpoint: string
  /** Current Supabase access token (JWT), or null when signed out. */
  getAccessToken: () => Promise<string | null>
  /** Supabase anon key, sent as `apikey` like supabase-js does. */
  apiKey?: string
  fetch?: typeof fetch
}

export interface SendOptions {
  signal?: AbortSignal
  onEvent: (event: ChatEvent) => void
  /** Dictation fallback: audio clip sent instead of typed text. */
  audio?: { base64: string; mimeType: string }
}

export interface ChatClient {
  listThreads(): Promise<ThreadSummary[]>
  createThread(): Promise<ThreadSummary>
  getThread(threadId: string): Promise<{ thread: ThreadSummary; messages: MessageView[] }>
  deleteThread(threadId: string): Promise<void>
  transcribe(audio: { base64: string; mimeType: string }, locale: 'es' | 'en', signal?: AbortSignal): Promise<string>
  /** Streams one answer. Resolves when the stream ends; rejects with an AbortError when aborted. */
  send(input: SendInput, options: SendOptions): Promise<void>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function errorFrom(response: Response): Promise<ChatApiError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  const code: ChatErrorCode =
    response.status === 401 ? 'unauthorized' : response.status === 400 ? 'bad_request' : errorCode(isRecord(body) ? body.error : null)
  const message = isRecord(body) && typeof body.message === 'string' ? body.message : response.statusText
  return new ChatApiError(code, message, response.status)
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** Client for the `chat` edge function; every call carries the user's JWT. */
export function createChatClient(options: ChatClientOptions): ChatClient {
  const fetchFn = options.fetch ?? ((input, init) => fetch(input, init))

  async function post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const token = await options.getAccessToken()
    if (!token) throw new ChatApiError('unauthorized', 'not signed in', 401)
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    if (options.apiKey) headers.apikey = options.apiKey
    let response: Response
    try {
      response = await fetchFn(options.endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal })
    } catch (error) {
      if (isAbort(error)) throw error
      throw new ChatApiError('network', 'network error', 0)
    }
    if (!response.ok) throw await errorFrom(response)
    return response
  }

  async function postJson(body: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const response = await post(body, signal)
    const data: unknown = await response.json()
    if (!isRecord(data)) throw new ChatApiError('internal', 'unexpected response', response.status)
    return data
  }

  const toThread = (value: unknown): ThreadSummary => {
    if (!isRecord(value) || typeof value.id !== 'string') throw new ChatApiError('internal', 'unexpected thread', 200)
    return {
      id: value.id,
      title: typeof value.title === 'string' ? value.title : null,
      lastMessageAt: typeof value.lastMessageAt === 'string' ? value.lastMessageAt : null,
      createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    }
  }

  const toMessage = (value: unknown): MessageView | null => {
    if (!isRecord(value) || typeof value.id !== 'string') return null
    const role = value.role
    if (role !== 'user' && role !== 'assistant' && role !== 'tool') return null
    const view: MessageView = {
      id: value.id,
      role,
      content: typeof value.content === 'string' ? value.content : '',
      createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
    }
    if (role === 'tool' && isRecord(value.tool)) {
      const event = parseChatEvent(JSON.stringify({ type: 'tool_result', ...value.tool }))
      const proposalEvent = value.tool.proposal
        ? parseChatEvent(JSON.stringify({ type: 'proposal', ...value.tool }))
        : null
      if (event?.type === 'tool_result') {
        view.tool = { toolCallId: event.toolCallId, name: event.name, result: event.result }
        if (proposalEvent?.type === 'proposal') view.tool.proposal = proposalEvent.proposal
      }
    }
    return view
  }

  return {
    async listThreads() {
      const data = await postJson({ action: 'list_threads' })
      return Array.isArray(data.threads) ? data.threads.map(toThread) : []
    },
    async createThread() {
      return toThread((await postJson({ action: 'create_thread' })).thread)
    },
    async getThread(threadId) {
      const data = await postJson({ action: 'get_thread', threadId })
      const messages = Array.isArray(data.messages) ? data.messages.map(toMessage) : []
      return { thread: toThread(data.thread), messages: messages.filter((m): m is MessageView => m !== null) }
    },
    async deleteThread(threadId) {
      await postJson({ action: 'delete_thread', threadId })
    },
    async transcribe(audio, locale, signal) {
      const data = await postJson(
        { action: 'transcribe', locale, audioBase64: audio.base64, audioMimeType: audio.mimeType },
        signal,
      )
      return typeof data.text === 'string' ? data.text : ''
    },
    async send(input, { signal, onEvent, audio }) {
      const body: Record<string, unknown> = { action: 'send', message: input.message, locale: input.locale }
      if (input.threadId) body.threadId = input.threadId
      if (input.retry) body.retry = true
      if (audio) {
        body.audioBase64 = audio.base64
        body.audioMimeType = audio.mimeType
      }
      const response = await post(body, signal)
      if (!response.body) throw new ChatApiError('internal', 'empty stream', response.status)
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      const sse = createSseDecoder()
      const dispatch = (payloads: string[]) => {
        for (const payload of payloads) {
          const event = parseChatEvent(payload)
          if (event) onEvent(event)
        }
      }
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          dispatch(sse.push(decoder.decode(value, { stream: true })))
        }
        dispatch(sse.push(decoder.decode()))
        dispatch(sse.flush())
      } catch (error) {
        if (isAbort(error) || signal?.aborted) throw new DOMException('aborted', 'AbortError')
        throw new ChatApiError('network', 'the stream was interrupted', 0)
      } finally {
        reader.releaseLock()
      }
    },
  }
}
