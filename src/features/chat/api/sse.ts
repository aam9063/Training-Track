import type { ChatErrorCode, ChatEvent, Proposal, ToolResultPayload } from '../model/types'

/**
 * Incremental Server-Sent Events decoder. Text may arrive split anywhere (inside a line, between
 * `\r` and `\n`, between two events); `push` returns the `data` payload of every complete event.
 */
export function createSseDecoder() {
  let buffer = ''
  let data: string[] = []

  const takeLine = (line: string, out: string[]) => {
    if (line === '') {
      if (data.length > 0) out.push(data.join('\n'))
      data = []
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') data.push(value)
  }

  return {
    push(chunk: string): string[] {
      buffer += chunk
      const out: string[] = []
      for (;;) {
        const match = /\r\n|\r|\n/.exec(buffer)
        if (!match) break
        // A lone `\r` at the very end may be the first half of `\r\n`: wait for more text.
        if (match[0] === '\r' && match.index === buffer.length - 1) break
        takeLine(buffer.slice(0, match.index), out)
        buffer = buffer.slice(match.index + match[0].length)
      }
      return out
    },
    /** Ends the stream: a trailing event without its blank line still counts. */
    flush(): string[] {
      const out: string[] = []
      if (buffer !== '') takeLine(buffer.replace(/\r$/, ''), out)
      buffer = ''
      takeLine('', out)
      return out
    },
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function toolResult(value: unknown): ToolResultPayload | null {
  if (!isRecord(value)) return null
  if (value.ok === true) return { ok: true, data: value.data }
  if (value.ok === false && isRecord(value.error)) {
    return { ok: false, error: { code: String(value.error.code ?? ''), message: String(value.error.message ?? '') } }
  }
  return null
}

function proposal(value: unknown): Proposal | null {
  if (!isRecord(value) || value.type !== 'proposal') return null
  if (value.kind === 'plan_draft' && isRecord(value.plan) && Array.isArray(value.plan.sessions)) {
    return value as Proposal
  }
  if (value.kind === 'move_session' && typeof value.session_id === 'string') return value as Proposal
  return null
}

/** Parses one `data` payload into a typed event; unknown or malformed payloads return null. */
export function parseChatEvent(payload: string): ChatEvent | null {
  let raw: unknown
  try {
    raw = JSON.parse(payload)
  } catch {
    return null
  }
  if (!isRecord(raw)) return null
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  switch (raw.type) {
    case 'thread': {
      const threadId = str(raw.threadId)
      return threadId ? { type: 'thread', threadId, title: str(raw.title) } : null
    }
    case 'transcript':
    case 'delta': {
      const text = str(raw.text)
      return text === null ? null : { type: raw.type, text }
    }
    case 'tool_result': {
      const result = toolResult(raw.result)
      const name = str(raw.name)
      return result && name ? { type: 'tool_result', toolCallId: str(raw.toolCallId) ?? name, name, result } : null
    }
    case 'proposal': {
      const p = proposal(raw.proposal)
      const name = str(raw.name)
      return p && name ? { type: 'proposal', toolCallId: str(raw.toolCallId) ?? name, name, proposal: p } : null
    }
    case 'usage':
      return {
        type: 'usage',
        tokensIn: Number(raw.tokensIn ?? 0),
        tokensOut: Number(raw.tokensOut ?? 0),
        model: str(raw.model),
      }
    case 'done': {
      const messageId = str(raw.messageId)
      const threadId = str(raw.threadId)
      return messageId && threadId ? { type: 'done', messageId, threadId } : null
    }
    case 'error':
      return { type: 'error', code: errorCode(raw.code), message: str(raw.message) ?? '' }
    default:
      return null
  }
}

const ERROR_CODES: readonly ChatErrorCode[] = [
  'not_found',
  'quota_exceeded',
  'busy',
  'invalid_audio',
  'transcription_failed',
  'empty_transcript',
  'ai_timeout',
  'ai_unavailable',
  'internal',
  'unauthorized',
  'bad_request',
  'network',
]

function isErrorCode(value: unknown): value is ChatErrorCode {
  return ERROR_CODES.some((code) => code === value)
}

/** Known error code, or `internal` for anything else. */
export function errorCode(value: unknown): ChatErrorCode {
  return isErrorCode(value) ? value : 'internal'
}
