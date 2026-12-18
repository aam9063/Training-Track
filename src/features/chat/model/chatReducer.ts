import type {
  ChatError,
  ChatEvent,
  MessagePart,
  MessageView,
  ProposalDecision,
  ThreadSummary,
  UiMessage,
} from './types'

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface ChatState {
  threads: ThreadSummary[]
  threadsStatus: LoadStatus
  activeThreadId: string | null
  messages: UiMessage[]
  threadStatus: LoadStatus
  /** `streaming` while an answer is being received. */
  status: 'idle' | 'streaming'
  error: ChatError | null
  /** Last sent text, for retry after an error. */
  lastSent: string | null
}

export const initialChatState: ChatState = {
  threads: [],
  threadsStatus: 'idle',
  activeThreadId: null,
  messages: [],
  threadStatus: 'idle',
  status: 'idle',
  error: null,
  lastSent: null,
}

export type ChatAction =
  | { type: 'threads_loading' }
  | { type: 'threads_loaded'; threads: ThreadSummary[] }
  | { type: 'threads_failed' }
  | { type: 'thread_opening'; threadId: string }
  | { type: 'thread_opened'; threadId: string; messages: UiMessage[] }
  | { type: 'thread_failed'; error: ChatError }
  | { type: 'new_thread' }
  | { type: 'thread_deleted'; threadId: string }
  | { type: 'send_started'; userId: string; assistantId: string; text: string; retry: boolean }
  | { type: 'event'; event: ChatEvent }
  | { type: 'stopped' }
  | { type: 'proposal_decided'; messageId: string; toolCallId: string; decision: ProposalDecision }
  | { type: 'error_dismissed' }

function lastIndexOfRole(messages: UiMessage[], role: UiMessage['role']): number {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i]?.role === role) return i
  return -1
}

function updateLastAssistant(messages: UiMessage[], update: (m: UiMessage) => UiMessage): UiMessage[] {
  const index = lastIndexOfRole(messages, 'assistant')
  if (index === -1) return messages
  const next = messages.slice()
  const current = next[index]
  if (current) next[index] = update(current)
  return next
}

function appendText(parts: MessagePart[], text: string): MessagePart[] {
  const last = parts[parts.length - 1]
  if (last?.kind === 'text') return [...parts.slice(0, -1), { kind: 'text', text: last.text + text }]
  return [...parts, { kind: 'text', text }]
}

const hasContent = (m: UiMessage) => m.parts.some((p) => p.kind !== 'text' || p.text.trim() !== '')

function applyEvent(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case 'thread': {
      const existing = state.threads.find((t) => t.id === event.threadId)
      const thread: ThreadSummary = existing
        ? { ...existing, title: event.title ?? existing.title, lastMessageAt: new Date().toISOString() }
        : { id: event.threadId, title: event.title, lastMessageAt: new Date().toISOString(), createdAt: new Date().toISOString() }
      return {
        ...state,
        activeThreadId: event.threadId,
        threads: [thread, ...state.threads.filter((t) => t.id !== event.threadId)],
      }
    }
    case 'transcript': {
      const index = lastIndexOfRole(state.messages, 'user')
      if (index === -1) return state
      const messages = state.messages.slice()
      const user = messages[index]
      if (user) messages[index] = { ...user, parts: [{ kind: 'text', text: event.text }] }
      return { ...state, messages, lastSent: event.text }
    }
    case 'delta':
      return { ...state, messages: updateLastAssistant(state.messages, (m) => ({ ...m, parts: appendText(m.parts, event.text) })) }
    case 'tool_result':
      return {
        ...state,
        messages: updateLastAssistant(state.messages, (m) => ({
          ...m,
          parts: [...m.parts, { kind: 'tool', toolCallId: event.toolCallId, name: event.name, result: event.result }],
        })),
      }
    case 'proposal':
      return {
        ...state,
        messages: updateLastAssistant(state.messages, (m) => ({
          ...m,
          parts: [
            ...m.parts,
            { kind: 'proposal', toolCallId: event.toolCallId, name: event.name, proposal: event.proposal, decision: 'pending' },
          ],
        })),
      }
    case 'usage':
      return state
    case 'done':
      return {
        ...state,
        status: 'idle',
        messages: updateLastAssistant(state.messages, (m) => ({ ...m, id: event.messageId, status: 'done' })),
      }
    case 'error': {
      const last = state.messages[state.messages.length - 1]
      const messages =
        last?.role === 'assistant' && last.status === 'streaming' && !hasContent(last)
          ? state.messages.slice(0, -1)
          : updateLastAssistant(state.messages, (m) => (m.status === 'streaming' ? { ...m, status: 'error' } : m))
      return { ...state, status: 'idle', messages, error: { code: event.code, message: event.message } }
    }
  }
}

/** Removes the failed exchange at the end (user message + empty or failed answer) before a retry. */
function dropFailedTail(messages: UiMessage[]): UiMessage[] {
  let end = messages.length
  const last = messages[end - 1]
  if (last?.role === 'assistant' && (last.status === 'error' || !hasContent(last))) end--
  if (messages[end - 1]?.role === 'user') end--
  return messages.slice(0, end)
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'threads_loading':
      return { ...state, threadsStatus: 'loading' }
    case 'threads_loaded':
      return { ...state, threadsStatus: 'ready', threads: action.threads }
    case 'threads_failed':
      return { ...state, threadsStatus: 'error' }
    case 'thread_opening':
      return { ...state, activeThreadId: action.threadId, messages: [], threadStatus: 'loading', status: 'idle', error: null, lastSent: null }
    case 'thread_opened':
      if (state.activeThreadId !== action.threadId) return state
      return { ...state, messages: action.messages, threadStatus: 'ready' }
    case 'thread_failed':
      return { ...state, threadStatus: 'error', error: action.error }
    case 'new_thread':
      return { ...state, activeThreadId: null, messages: [], threadStatus: 'idle', status: 'idle', error: null, lastSent: null }
    case 'thread_deleted': {
      const threads = state.threads.filter((t) => t.id !== action.threadId)
      if (state.activeThreadId !== action.threadId) return { ...state, threads }
      return { ...state, threads, activeThreadId: null, messages: [], threadStatus: 'idle', error: null, lastSent: null }
    }
    case 'send_started': {
      const base = action.retry ? dropFailedTail(state.messages) : state.messages
      return {
        ...state,
        status: 'streaming',
        error: null,
        lastSent: action.text,
        messages: [
          ...base,
          { id: action.userId, role: 'user', parts: [{ kind: 'text', text: action.text }], status: 'done' },
          { id: action.assistantId, role: 'assistant', parts: [], status: 'streaming' },
        ],
      }
    }
    case 'event':
      return applyEvent(state, action.event)
    case 'stopped':
      return {
        ...state,
        status: 'idle',
        messages: updateLastAssistant(state.messages, (m) => (m.status === 'streaming' ? { ...m, status: 'stopped' } : m)),
      }
    case 'proposal_decided':
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.id !== action.messageId
            ? m
            : {
                ...m,
                parts: m.parts.map((p) =>
                  p.kind === 'proposal' && p.toolCallId === action.toolCallId ? { ...p, decision: action.decision } : p,
                ),
              },
        ),
      }
    case 'error_dismissed':
      return { ...state, error: null }
  }
}

/** Folds stored messages into bubbles: each run of assistant/tool rows after a user row is one answer. */
export function foldThreadMessages(views: MessageView[]): UiMessage[] {
  const out: UiMessage[] = []
  let answer: UiMessage | null = null
  for (const view of views) {
    if (view.role === 'user') {
      answer = null
      out.push({ id: view.id, role: 'user', parts: [{ kind: 'text', text: view.content }], status: 'done' })
      continue
    }
    if (!answer) {
      answer = { id: view.id, role: 'assistant', parts: [], status: 'done' }
      out.push(answer)
    }
    if (view.role === 'assistant') {
      if (view.content) {
        const joiner = answer.parts[answer.parts.length - 1]?.kind === 'text' ? '\n\n' : ''
        answer.parts = appendText(answer.parts, joiner + view.content)
      }
      answer.id = view.id
    } else if (view.tool) {
      answer.parts = [...answer.parts, { kind: 'tool', toolCallId: view.tool.toolCallId, name: view.tool.name, result: view.tool.result }]
      if (view.tool.proposal) {
        answer.parts = [
          ...answer.parts,
          { kind: 'proposal', toolCallId: view.tool.toolCallId, name: view.tool.name, proposal: view.tool.proposal, decision: 'pending' },
        ]
      }
    }
  }
  return out
}
