import { useCallback, useEffect, useReducer, useRef } from 'react'
import { ChatApiError, type ChatClient } from '../api/chatClient'
import { chatReducer, foldThreadMessages, initialChatState, type ChatState } from './chatReducer'
import type { ChatError, Proposal, ProposalDecision } from './types'

export interface UseChatOptions {
  client: ChatClient
  locale: 'es' | 'en'
  /** Called when the athlete accepts or dismisses a proposal (T10 applies accepted plans). */
  onProposal?: (decision: Exclude<ProposalDecision, 'pending'>, proposal: Proposal) => void
}

export interface UseChat {
  state: ChatState
  send: (text: string) => void
  stop: () => void
  retry: () => void
  openThread: (threadId: string) => void
  newThread: () => void
  deleteThread: (threadId: string) => void
  decideProposal: (messageId: string, toolCallId: string, decision: Exclude<ProposalDecision, 'pending'>, proposal: Proposal) => void
  dismissError: () => void
}

function toChatError(error: unknown): ChatError {
  if (error instanceof ChatApiError) return { code: error.code, message: error.message }
  return { code: 'network', message: error instanceof Error ? error.message : 'network error' }
}

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

let localId = 0
const nextLocalId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(localId++).toString(36)}`

/** Chat state machine bound to a ChatClient: threads, streaming answers, stop and retry. */
export function useChat({ client, locale, onProposal }: UseChatOptions): UseChat {
  const [state, dispatch] = useReducer(chatReducer, initialChatState)
  const stateRef = useRef(state)
  const streamRef = useRef<AbortController | null>(null)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    let cancelled = false
    dispatch({ type: 'threads_loading' })
    client
      .listThreads()
      .then((threads) => {
        if (!cancelled) dispatch({ type: 'threads_loaded', threads })
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: 'threads_failed' })
      })
    return () => {
      cancelled = true
      streamRef.current?.abort()
    }
  }, [client])

  const run = useCallback(
    (text: string, options: { retry: boolean }) => {
      if (streamRef.current) return
      const controller = new AbortController()
      streamRef.current = controller
      let finished = false
      dispatch({ type: 'send_started', userId: nextLocalId('user'), assistantId: nextLocalId('assistant'), text, retry: options.retry })
      client
        .send(
          { threadId: stateRef.current.activeThreadId, message: text, locale, retry: options.retry },
          {
            signal: controller.signal,
            onEvent: (event) => {
              if (controller.signal.aborted) return
              if (event.type === 'done' || event.type === 'error') finished = true
              dispatch({ type: 'event', event })
            },
          },
        )
        .then(() => {
          // A stream that ends without `done` or `error` was cut off.
          if (!controller.signal.aborted && !finished) {
            dispatch({ type: 'event', event: { type: 'error', code: 'network', message: 'the stream ended early' } })
          }
        })
        .catch((error: unknown) => {
          if (isAbort(error) || controller.signal.aborted) return
          finished = true
          const { code, message } = toChatError(error)
          dispatch({ type: 'event', event: { type: 'error', code, message } })
        })
        .finally(() => {
          if (streamRef.current === controller) streamRef.current = null
        })
    },
    [client, locale],
  )

  const send = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (trimmed) run(trimmed, { retry: false })
    },
    [run],
  )

  const stop = useCallback(() => {
    if (!streamRef.current) return
    streamRef.current.abort()
    streamRef.current = null
    dispatch({ type: 'stopped' })
  }, [])

  const retry = useCallback(() => {
    const text = stateRef.current.lastSent
    if (text) run(text, { retry: true })
  }, [run])

  const openThread = useCallback(
    (threadId: string) => {
      streamRef.current?.abort()
      streamRef.current = null
      dispatch({ type: 'thread_opening', threadId })
      client
        .getThread(threadId)
        .then(({ messages }) => dispatch({ type: 'thread_opened', threadId, messages: foldThreadMessages(messages) }))
        .catch((error: unknown) => dispatch({ type: 'thread_failed', error: toChatError(error) }))
    },
    [client],
  )

  const newThread = useCallback(() => {
    streamRef.current?.abort()
    streamRef.current = null
    dispatch({ type: 'new_thread' })
  }, [])

  const deleteThread = useCallback(
    (threadId: string) => {
      client
        .deleteThread(threadId)
        .then(() => dispatch({ type: 'thread_deleted', threadId }))
        .catch((error: unknown) => dispatch({ type: 'event', event: { type: 'error', ...toChatError(error) } }))
    },
    [client],
  )

  const decideProposal = useCallback<UseChat['decideProposal']>(
    (messageId, toolCallId, decision, proposal) => {
      dispatch({ type: 'proposal_decided', messageId, toolCallId, decision })
      onProposal?.(decision, proposal)
    },
    [onProposal],
  )

  const dismissError = useCallback(() => dispatch({ type: 'error_dismissed' }), [])

  return { state, send, stop, retry, openThread, newThread, deleteThread, decideProposal, dismissError }
}
