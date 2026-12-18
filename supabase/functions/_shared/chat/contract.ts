// Wire contract of the `chat` edge function: request bodies (validated with zod) and the SSE
// events streamed back for `action: 'send'`. The browser mirrors these types in
// src/features/chat/model/types.ts; keep both in sync.

import { z } from '../ai/deps.ts'
import type { Proposal, ToolResult } from '../ai/tools.ts'

export const MAX_MESSAGE_CHARS = 4_000
/** ~9 MB of audio once decoded; Whisper accepts 25 MB but a dictation clip is far smaller. */
export const MAX_AUDIO_BASE64_CHARS = 12_000_000

export const LocaleSchema = z.enum(['es', 'en'])
const ThreadId = z.uuid()
const AudioMimeType = z.string().regex(/^audio\/[a-z0-9.+-]+(;.*)?$/i).max(100)

export const SendRequestSchema = z.strictObject({
  action: z.literal('send'),
  threadId: ThreadId.optional(),
  message: z.string().max(MAX_MESSAGE_CHARS).default(''),
  locale: LocaleSchema,
  audioBase64: z.string().min(1).max(MAX_AUDIO_BASE64_CHARS).optional(),
  audioMimeType: AudioMimeType.optional(),
  /** Resend after an error: reuses the last stored user message when it has the same text. */
  retry: z.boolean().optional(),
})

export const ChatRequestSchema = z.discriminatedUnion('action', [
  SendRequestSchema,
  z.strictObject({ action: z.literal('create_thread') }),
  z.strictObject({ action: z.literal('list_threads') }),
  z.strictObject({ action: z.literal('get_thread'), threadId: ThreadId }),
  z.strictObject({ action: z.literal('delete_thread'), threadId: ThreadId }),
  z.strictObject({
    action: z.literal('transcribe'),
    locale: LocaleSchema,
    audioBase64: z.string().min(1).max(MAX_AUDIO_BASE64_CHARS),
    audioMimeType: AudioMimeType.optional(),
  }),
])

export type ChatRequest = z.infer<typeof ChatRequestSchema>
export type SendRequest = z.infer<typeof SendRequestSchema>

export type ParsedRequest = { ok: true; request: ChatRequest } | { ok: false; message: string }

/** Validates a request body. A `send` needs a non-blank message or an audio clip. */
export function parseChatRequest(body: unknown): ParsedRequest {
  const parsed = ChatRequestSchema.safeParse(body)
  if (!parsed.success) {
    const message = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ')
    return { ok: false, message }
  }
  const request = parsed.data
  if (request.action === 'send' && request.message.trim() === '' && !request.audioBase64) {
    return { ok: false, message: 'message: must not be empty' }
  }
  return { ok: true, request }
}

export interface ThreadSummary {
  id: string
  title: string | null
  lastMessageAt: string | null
  createdAt: string
}

/** Tool outcome without the proposal (proposals travel in their own event). */
export type ToolResultPayload =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: string; message: string } }

export function toToolResultPayload(result: ToolResult): ToolResultPayload {
  return result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error }
}

/** One stored message as returned by `get_thread` (role `tool` carries its tool result). */
export interface MessageView {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  createdAt: string
  tool?: { toolCallId: string; name: string; result: ToolResultPayload; proposal?: Proposal }
}

export type ChatErrorCode =
  | 'not_found'
  | 'quota_exceeded'
  | 'busy'
  | 'invalid_audio'
  | 'transcription_failed'
  | 'empty_transcript'
  | 'ai_timeout'
  | 'ai_unavailable'
  | 'internal'

/** Events of the `send` stream, one JSON object per SSE `data:` line, in this order:
 * thread → transcript? → (delta | tool_result | proposal)* → usage → done, or error at any point. */
export type ChatEvent =
  | { type: 'thread'; threadId: string; title: string | null }
  | { type: 'transcript'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'tool_result'; toolCallId: string; name: string; result: ToolResultPayload }
  | { type: 'proposal'; toolCallId: string; name: string; proposal: Proposal }
  | { type: 'usage'; tokensIn: number; tokensOut: number; model: string | null }
  | { type: 'done'; messageId: string; threadId: string }
  | { type: 'error'; code: ChatErrorCode; message: string }

export function encodeSseEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`
}
