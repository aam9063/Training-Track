import { useCallback, useEffect, useRef, useState } from 'react'
import { FiList, FiMessageCircle, FiPlus, FiWifiOff, FiX } from 'react-icons/fi'
import { EmptyState, ErrorState, cx } from '../../../shared/ui'
import { useI18n, type MessageKey } from '../../../shared/i18n'
import type { ChatClient } from '../api/chatClient'
import type { DictationEnv } from '../model/dictation'
import type { ChatErrorCode, Proposal, ProposalDecision } from '../model/types'
import { useChat } from '../model/useChat'
import { useOnlineStatus } from '../model/useOnlineStatus'
import { Composer } from './Composer'
import { MessageBubble } from './MessageBubble'
import { ThreadList } from './ThreadList'

export interface ChatScreenProps {
  client: ChatClient
  /** Accept/dismiss of a proposal (plan draft, day change). T10 applies accepted plans. */
  onProposal?: (decision: Exclude<ProposalDecision, 'pending'>, proposal: Proposal) => void
  dictationEnv?: DictationEnv
}

const ERROR_KEYS: Partial<Record<ChatErrorCode, MessageKey>> = {
  quota_exceeded: 'chat.error.quota_exceeded',
  busy: 'chat.error.busy',
  ai_timeout: 'chat.error.ai_timeout',
  ai_unavailable: 'chat.error.ai_unavailable',
  not_found: 'chat.error.not_found',
  unauthorized: 'chat.error.unauthorized',
  network: 'chat.error.network',
  invalid_audio: 'chat.error.invalid_audio',
  empty_transcript: 'chat.error.empty_transcript',
  transcription_failed: 'chat.error.transcription_failed',
}

const RETRYABLE: ReadonlySet<ChatErrorCode> = new Set(['busy', 'ai_timeout', 'ai_unavailable', 'network', 'internal'])

const EXAMPLES: MessageKey[] = ['chat.empty.example1', 'chat.empty.example2', 'chat.empty.example3']

/**
 * Chat tab. Desktop: thread list beside the conversation. Mobile: the list opens as a sheet.
 * Answers stream in with a cursor; tool results render as cards; offline blocks sending.
 */
export function ChatScreen({ client, onProposal, dictationEnv }: ChatScreenProps) {
  const { t, locale } = useI18n()
  const chat = useChat({ client, locale, onProposal })
  const { state } = chat
  const online = useOnlineStatus()
  const [draft, setDraft] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)

  const streaming = state.status === 'streaming'
  const activeThread = state.threads.find((thread) => thread.id === state.activeThreadId)

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [state.messages])

  const send = (text: string) => {
    setNotice(null)
    chat.send(text)
    setDraft('')
  }

  const focusComposer = () => composerRef.current?.querySelector('textarea')?.focus()

  const openThread = (threadId: string) => {
    chat.openThread(threadId)
    setSheetOpen(false)
  }

  const newThread = () => {
    chat.newThread()
    setDraft('')
    setSheetOpen(false)
    focusComposer()
  }

  const deleteThread = (threadId: string) => {
    if (window.confirm(t('chat.confirmDelete'))) chat.deleteThread(threadId)
  }

  const transcribe = useCallback(
    (audio: { base64: string; mimeType: string }) => client.transcribe(audio, locale),
    [client, locale],
  )

  const threadList = (
    <ThreadList
      threads={state.threads}
      status={state.threadsStatus}
      activeThreadId={state.activeThreadId}
      onOpen={openThread}
      onNew={newThread}
      onDelete={deleteThread}
    />
  )

  const error = state.error
  const empty = state.messages.length === 0 && state.threadStatus !== 'loading'

  return (
    <div className="flex h-[calc(100dvh-180px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[420px] lg:h-[calc(100dvh-84px)]">
      <aside className="hidden w-72 shrink-0 flex-col border-r border-line p-4 lg:flex">{threadList}</aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 px-4 pb-2 pt-1 lg:px-6 lg:pt-5">
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold text-ink">
            {activeThread?.title || t('chat.title')}
          </h1>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label={t('chat.openThreads')}
            className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-sunken lg:hidden"
          >
            <FiList className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={newThread}
            aria-label={t('chat.newThread')}
            className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-sunken lg:hidden"
          >
            <FiPlus className="size-5" aria-hidden />
          </button>
        </header>

        {!online ? (
          <p role="status" className="mx-4 mb-2 flex items-center gap-2 rounded-control bg-sunken px-3 py-2 text-sm text-ink-soft lg:mx-6">
            <FiWifiOff className="size-4 shrink-0" aria-hidden />
            {t('chat.offline')}
          </p>
        ) : null}

        <div ref={logRef} role="log" aria-label={t('chat.title')} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 lg:px-6">
          {state.threadStatus === 'loading' ? (
            <p role="status" className="py-6 text-sm text-ink-muted">
              {t('chat.loadingThread')}
            </p>
          ) : null}
          {empty ? (
            <div className="flex flex-col gap-2">
              <EmptyState icon={FiMessageCircle} title={t('chat.empty.title')} description={t('chat.empty.description')} />
              <p className="text-sm font-medium text-ink-soft">{t('chat.empty.examplesLabel')}</p>
              <ul className="flex flex-col gap-2">
                {EXAMPLES.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(t(key))
                        focusComposer()
                      }}
                      className={cx(
                        'min-h-11 w-full rounded-control bg-sunken px-4 py-2.5 text-left text-sm text-ink transition-colors hover:bg-accent-surface',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      )}
                    >
                      {t(key)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-5 py-2">
              {state.messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onDecide={(toolCallId, decision) => {
                    const part = message.parts.find((p) => p.kind === 'proposal' && p.toolCallId === toolCallId)
                    if (part?.kind === 'proposal') chat.decideProposal(message.id, toolCallId, decision, part.proposal)
                  }}
                />
              ))}
            </div>
          )}
          {error ? (
            <div className="pt-2">
              <ErrorState
                title={t('chat.error.title')}
                description={t(ERROR_KEYS[error.code] ?? 'chat.error.generic')}
                onRetry={RETRYABLE.has(error.code) && state.lastSent ? chat.retry : undefined}
                retryLabel={t('common.retry')}
              />
            </div>
          ) : null}
        </div>

        <div ref={composerRef} className="px-3 pb-1 lg:px-6 lg:pb-6">
          {notice ? (
            <p role="status" className="px-2 pb-2 text-sm text-danger">
              {notice}
            </p>
          ) : null}
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={send}
            onStop={chat.stop}
            streaming={streaming}
            sendDisabled={!online}
            transcribe={transcribe}
            dictationEnv={dictationEnv}
            onDictationError={(kind) => setNotice(kind === 'denied' ? t('chat.dictation.denied') : t('chat.dictation.failed'))}
          />
        </div>
      </section>

      {sheetOpen ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => setSheetOpen(false)}
            className="absolute inset-0 bg-ink/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('chat.threads')}
            className="absolute inset-x-0 bottom-0 flex max-h-[75dvh] flex-col gap-3 rounded-t-panel bg-raised p-4 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-overlay"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">{t('chat.threads')}</h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label={t('common.close')}
                className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-sunken"
              >
                <FiX className="size-5" aria-hidden />
              </button>
            </div>
            {threadList}
          </div>
        </div>
      ) : null}
    </div>
  )
}
