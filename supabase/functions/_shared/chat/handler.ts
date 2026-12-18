// HTTP handler of the `chat` edge function, independent of Deno so it runs under Vitest.
// The athlete id always comes from the verified JWT (`authenticate`), never from the body.

import { AiError } from '../ai/errors.ts'
import { silentLogger } from '../ai/logger.ts'
import { encodeSseEvent, parseChatRequest, type ChatEvent, type ThreadSummary } from './contract.ts'
import { toMessageView } from './conversation.ts'
import type { ThreadRow } from './store.ts'
import { runChatTurn, takeChatQuota, transcribeClip, TurnError, type ChatDeps } from './turn.ts'

export const THREAD_LIST_LIMIT = 50
/** Messages returned when a thread is opened. */
export const THREAD_VIEW_LIMIT = 200

export interface ChatHandlerDeps extends ChatDeps {
  /** Verifies `Authorization: Bearer <jwt>` and returns the user id, or null. */
  authenticate(authorization: string | null): Promise<string | null>
  corsHeaders?: Record<string, string>
}

function toSummary(row: ThreadRow): ThreadSummary {
  return { id: row.id, title: row.title, lastMessageAt: row.last_message_at, createdAt: row.created_at }
}

const ERROR_STATUS: Record<string, number> = {
  not_found: 404,
  quota_exceeded: 429,
  busy: 429,
  invalid_audio: 400,
  empty_transcript: 422,
  transcription_failed: 502,
  ai_timeout: 504,
  ai_unavailable: 502,
}

export function createChatHandler(deps: ChatHandlerDeps): (req: Request) => Promise<Response> {
  const cors = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', ...(deps.corsHeaders ?? {}) }
  const logger = deps.logger ?? silentLogger
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })
  const fail = (code: string, message: string, status = ERROR_STATUS[code] ?? 500) => json({ error: code, message }, status)

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return fail('method_not_allowed', 'use POST', 405)

    const athleteId = await deps.authenticate(req.headers.get('authorization')).catch(() => null)
    if (!athleteId) return fail('unauthorized', 'sign in again', 401)

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return fail('bad_request', 'body must be JSON', 400)
    }
    const parsed = parseChatRequest(body)
    if (!parsed.ok) return fail('bad_request', parsed.message, 400)
    const request = parsed.request

    try {
      switch (request.action) {
        case 'list_threads': {
          const threads = await deps.store.listThreads(athleteId, THREAD_LIST_LIMIT)
          return json({ threads: threads.map(toSummary) })
        }
        case 'create_thread': {
          const thread = await deps.store.createThread(athleteId, null)
          return json({ thread: toSummary(thread) }, 201)
        }
        case 'get_thread': {
          const thread = await deps.store.getThread(athleteId, request.threadId)
          if (!thread) return fail('not_found', 'thread not found')
          const messages = await deps.store.recentMessages(athleteId, thread.id, THREAD_VIEW_LIMIT)
          return json({ thread: toSummary(thread), messages: messages.map(toMessageView) })
        }
        case 'delete_thread': {
          const deleted = await deps.store.deleteThread(athleteId, request.threadId)
          return deleted ? json({ deleted: true }) : fail('not_found', 'thread not found')
        }
        case 'transcribe': {
          const profile = await deps.store.loadAthlete(athleteId)
          await takeChatQuota(deps, athleteId, profile?.timezone ?? 'Europe/Madrid')
          const text = await transcribeClip(
            deps,
            { base64: request.audioBase64, mimeType: request.audioMimeType },
            request.locale,
            req.signal,
          )
          if (!text) return fail('empty_transcript', 'nothing was heard in the recording')
          return json({ text })
        }
        case 'send':
          return streamTurn(deps, req, {
            athleteId,
            threadId: request.threadId,
            message: request.message,
            locale: request.locale,
            audio: request.audioBase64 ? { base64: request.audioBase64, mimeType: request.audioMimeType } : undefined,
            retry: request.retry,
          }, cors)
      }
    } catch (error) {
      if (error instanceof TurnError) return fail(error.code, error.message)
      if (error instanceof AiError && error.kind === 'aborted') return fail('aborted', 'request aborted', 499)
      logger.error('chat.request_failed', { action: request.action, error: error instanceof Error ? error.name : 'unknown' })
      return fail('internal', 'something went wrong', 500)
    }
  }
}

function streamTurn(
  deps: ChatHandlerDeps,
  req: Request,
  input: Parameters<typeof runChatTurn>[1],
  cors: Record<string, string>,
): Response {
  const encoder = new TextEncoder()
  const abort = new AbortController()
  const onRequestAbort = () => abort.abort()
  req.signal.addEventListener('abort', onRequestAbort, { once: true })
  let closed = false

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: ChatEvent) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(encodeSseEvent(event)))
        } catch {
          closed = true
        }
      }
      // Not awaited: chunks flow to the reader while the turn runs.
      void runChatTurn(deps, input, emit, abort.signal)
        .catch(() => emit({ type: 'error', code: 'internal', message: 'something went wrong' }))
        .finally(() => {
          req.signal.removeEventListener('abort', onRequestAbort)
          if (closed) return
          closed = true
          try {
            controller.close()
          } catch {
            // already closed by a cancel
          }
        })
    },
    cancel() {
      closed = true
      abort.abort()
    },
  })

  return new Response(body, {
    status: 200,
    headers: {
      ...cors,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

