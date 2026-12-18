// Turns stored messages into the model conversation and into the `get_thread` view.

import type { ChatMessage, ToolCall } from '../ai/client.ts'
import { estimateTokens } from '../ai/models.ts'
import type { MessageView } from './contract.ts'
import type { StoredMessage } from './store.ts'

/** Stored messages loaded as context for one turn. */
export const HISTORY_LIMIT = 24
/** Tool output from earlier turns is cut to this many characters in the context. */
export const OLD_TOOL_CONTENT_CHARS = 4_000
/** Title of a thread = its first message, cut to this length. */
export const TITLE_MAX_CHARS = 60

/** Thread title from the first user message: whitespace collapsed, cut at a word, <= 60 chars. */
export function autoTitle(message: string): string {
  const clean = message.replace(/\s+/g, ' ').trim()
  if (clean.length <= TITLE_MAX_CHARS) return clean
  const cut = clean.slice(0, TITLE_MAX_CHARS - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const base = lastSpace >= TITLE_MAX_CHARS / 2 ? cut.slice(0, lastSpace) : cut
  return `${base.replace(/[\s.,;:!?-]+$/u, '')}…`
}

function storedToolContent(message: StoredMessage): string {
  const result = message.tool_results?.result
  if (!result) return message.content
  const payload = message.tool_results?.proposal ? { ...result, proposal: message.tool_results.proposal } : result
  return JSON.stringify(payload)
}

/**
 * Converts stored rows (oldest first) into model messages. The window starts at a user message;
 * tool messages without their assistant call, and assistant calls whose results are missing, are
 * dropped so the provider never receives an unpaired tool call.
 */
export function historyToMessages(history: readonly StoredMessage[], maxInputTokens: number): ChatMessage[] {
  const start = history.findIndex((m) => m.role === 'user')
  const window = start === -1 ? [] : history.slice(start)
  const answered = new Set(window.filter((m) => m.role === 'tool').map((m) => m.tool_results?.tool_call_id))
  const out: ChatMessage[] = []
  let openCalls = new Set<string>()
  window.forEach((message, index) => {
    const isLatest = index === window.length - 1
    if (message.role === 'user') {
      openCalls = new Set()
      out.push({ role: 'user', content: message.content })
    } else if (message.role === 'assistant') {
      const calls: ToolCall[] = (message.tool_calls ?? []).filter((c) => answered.has(c.id))
      openCalls = new Set(calls.map((c) => c.id))
      if (calls.length > 0) out.push({ role: 'assistant', content: message.content || null, tool_calls: calls })
      else if (message.content) out.push({ role: 'assistant', content: message.content })
    } else {
      const id = message.tool_results?.tool_call_id
      if (!id || !openCalls.has(id)) return
      const content = storedToolContent(message)
      out.push({
        role: 'tool',
        tool_call_id: id,
        content: isLatest || content.length <= OLD_TOOL_CONTENT_CHARS ? content : `${content.slice(0, OLD_TOOL_CONTENT_CHARS)}…`,
      })
    }
  })
  return trimToBudget(out, maxInputTokens)
}

/** Drops whole turns from the start until the estimate fits; always keeps the last turn. */
function trimToBudget(messages: ChatMessage[], maxInputTokens: number): ChatMessage[] {
  const size = (m: ChatMessage) => estimateTokens(typeof m.content === 'string' ? m.content : '') +
    (m.role === 'assistant' && m.tool_calls ? estimateTokens(JSON.stringify(m.tool_calls)) : 0)
  let total = messages.reduce((sum, m) => sum + size(m), 0)
  let start = 0
  while (total > maxInputTokens) {
    const next = messages.findIndex((m, i) => i > start && m.role === 'user')
    if (next === -1) break
    for (let i = start; i < next; i++) {
      const message = messages[i]
      if (message) total -= size(message)
    }
    start = next
  }
  return messages.slice(start)
}

export function toMessageView(message: StoredMessage): MessageView {
  const view: MessageView = { id: message.id, role: message.role, content: message.content, createdAt: message.created_at }
  const tool = message.tool_results
  if (message.role === 'tool' && tool) {
    view.tool = {
      toolCallId: tool.tool_call_id,
      name: tool.name,
      result: tool.result,
      ...(tool.proposal ? { proposal: tool.proposal } : {}),
    }
  }
  return view
}
