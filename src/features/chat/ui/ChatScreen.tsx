import { useCallback, useEffect, useRef, useState } from 'react'
import { FiChevronRight, FiList, FiPlus, FiWifiOff, FiX } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { ErrorState, cx } from '../../../shared/ui'
import { useI18n, type MessageKey } from '../../../shared/i18n'
import type { ChatClient } from '../api/chatClient'
import type { ChatContext, ChatContextClient } from '../api/contextClient'
import { PlanAcceptError, type AcceptPlan } from '../api/planAcceptClient'
import type { DictationEnv } from '../model/dictation'
import type { ChatErrorCode, Proposal, ProposalDecision, UiMessage } from '../model/types'
import { useChat } from '../model/useChat'
import { useOnlineStatus } from '../model/useOnlineStatus'
import { Composer } from './Composer'
import { ContextPanel } from './ContextPanel'
import { MessageBubble } from './MessageBubble'
import { ThreadList } from './ThreadList'
import type { AcceptStatus } from './ToolResultCard'
import { formatDecimal, formatRelative, formatWeekdayLongDay } from './format'

export interface ChatScreenProps {
  client: ChatClient
  /** Accept/dismiss of a proposal (plan draft, day change), after it has been applied. */
  onProposal?: (decision: Exclude<ProposalDecision, 'pending'>, proposal: Proposal) => void
  dictationEnv?: DictationEnv
  /** Side panel + mobile header data. Without it the panel and the session tile are not shown. */
  contextClient?: ChatContextClient | null
  athleteId?: string | null
  /** Adds an accepted plan draft to the calendar (`plan-accept`). Without it the button is disabled. */
  acceptPlan?: AcceptPlan
  /** Local `YYYY-MM-DD` (tests). */
  today?: string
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

function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

const iconButton = cx(
  'flex size-11 shrink-0 items-center justify-center rounded-control text-ink-soft transition-colors hover:bg-sunken hover:text-ink',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
)

/**
 * Chat tab. Desktop: conversation card plus the "what the assistant is reading" card. Mobile: big
 * title with the sync time, the next session tile, then the conversation. Answers stream in with a
 * cursor; tool results render as cards; offline blocks sending.
 */
export function ChatScreen({ client, onProposal, dictationEnv, contextClient = null, athleteId = null, acceptPlan, today: todayProp }: ChatScreenProps) {
  const { t, locale } = useI18n()
  const chat = useChat({ client, locale, onProposal })
  const { state } = chat
  const online = useOnlineStatus()
  const today = todayProp ?? localToday()
  const [draft, setDraft] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [accepting, setAccepting] = useState<Record<string, AcceptStatus>>({})
  const [context, setContext] = useState<{ key: string; status: 'ready' | 'error'; data: ChatContext | null } | null>(null)
  const [contextReload, setContextReload] = useState(0)
  const logRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLDivElement>(null)

  const streaming = state.status === 'streaming'
  const activeThread = state.threads.find((thread) => thread.id === state.activeThreadId)
  const contextKey = `${athleteId ?? ''}:${today}:${contextReload}`

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [state.messages])

  useEffect(() => {
    if (!contextClient || !athleteId) return
    let cancelled = false
    contextClient
      .load(athleteId, today)
      .then((data) => {
        if (!cancelled) setContext({ key: contextKey, status: 'ready', data })
      })
      .catch(() => {
        if (!cancelled) setContext({ key: contextKey, status: 'error', data: null })
      })
    return () => {
      cancelled = true
    }
  }, [contextClient, athleteId, today, contextKey])

  const contextState = context && context.key === contextKey ? context : null
  const contextData = contextState?.data ?? null

  const send = (text: string) => {
    setNotice(null)
    chat.send(text)
    setDraft('')
  }

  const focusComposer = () => composerRef.current?.querySelector<HTMLTextAreaElement>('#chat-composer')?.focus()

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

  const acceptError = (error: unknown): string => {
    if (error instanceof PlanAcceptError) {
      if (error.code === 'invalid_plan') return t('chat.tool.planInvalid')
      if (error.code === 'unauthorized') return t('chat.error.unauthorized')
      if (error.code === 'network') return t('chat.error.network')
    }
    return t('chat.tool.planAcceptFailed')
  }

  const decide = (message: UiMessage, toolCallId: string, decision: Exclude<ProposalDecision, 'pending'>) => {
    const part = message.parts.find((p) => p.kind === 'proposal' && p.toolCallId === toolCallId)
    if (part?.kind !== 'proposal') return
    const proposal = part.proposal
    if (proposal.kind !== 'plan_draft' || decision !== 'accepted') {
      chat.decideProposal(message.id, toolCallId, decision, proposal)
      return
    }
    if (!acceptPlan || accepting[toolCallId]?.kind === 'saving') return
    setAccepting((current) => ({ ...current, [toolCallId]: { kind: 'saving' } }))
    acceptPlan(proposal.plan)
      .then(() => {
        setAccepting(({ [toolCallId]: _done, ...rest }) => rest)
        chat.decideProposal(message.id, toolCallId, 'accepted', proposal)
        setContextReload((k) => k + 1)
      })
      .catch((error: unknown) => {
        setAccepting((current) => ({ ...current, [toolCallId]: { kind: 'error', message: acceptError(error) } }))
      })
  }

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
  const next = contextData?.nextSession ?? null
  const nextMeta = next
    ? [
        next.distanceM !== null
          ? t('chat.tool.kilometres', { value: formatDecimal(next.distanceM / 1000, locale) })
          : next.durationMin !== null
            ? t('chat.tool.minutes', { value: next.durationMin })
            : null,
        next.purpose,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <div className="flex h-[calc(100dvh-148px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[420px] gap-3 lg:h-[calc(100dvh-24px)]">
      <section className="flex min-w-0 flex-1 flex-col lg:rounded-panel lg:bg-paper lg:shadow-scene">
        <header className="flex items-center gap-2 pb-3 pt-2 lg:hidden">
          <h1 className="min-w-0 flex-1 text-4xl font-extrabold tracking-tight text-ink">{t('chat.title')}</h1>
          {contextData?.lastSyncAt ? (
            <p className="num shrink-0 text-sm text-ink-soft">{t('chat.syncedAgo', { ago: formatRelative(contextData.lastSyncAt, locale) })}</p>
          ) : null}
          <button type="button" onClick={() => setSheetOpen(true)} aria-label={t('chat.openThreads')} className={iconButton}>
            <FiList className="size-5" aria-hidden />
          </button>
          <button type="button" onClick={newThread} aria-label={t('chat.newThread')} className={iconButton}>
            <FiPlus className="size-5" aria-hidden />
          </button>
        </header>

        <header className="hidden items-center gap-3 border-b border-line px-10 py-5 lg:flex">
          <h2 className="min-w-0 flex-1 truncate text-xl font-semibold text-ink">{activeThread?.title || t('chat.title')}</h2>
          <button type="button" onClick={() => setSheetOpen(true)} aria-label={t('chat.openThreads')} className={iconButton}>
            <FiList className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={newThread}
            className={cx(
              'inline-flex min-h-11 items-center rounded-control border border-line-strong bg-paper px-5 text-sm font-semibold text-ink transition-colors hover:bg-sunken',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            )}
          >
            {t('chat.newThread')}
          </button>
        </header>

        {!online ? (
          <p role="status" className="mb-2 flex items-center gap-2 rounded-control bg-sunken px-3 py-2 text-sm text-ink-soft lg:mx-10 lg:mt-4">
            <FiWifiOff className="size-4 shrink-0" aria-hidden />
            {t('chat.offline')}
          </p>
        ) : null}

        <div ref={logRef} role="log" aria-label={t('chat.title')} className="min-h-0 flex-1 overflow-y-auto pb-4 lg:px-24 lg:py-8">
          {next ? (
            <Link
              to="/athlete/calendar"
              className={cx(
                'mb-6 flex items-center gap-3 rounded-nav bg-forest px-5 py-4 text-on-accent lg:hidden',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm text-ink-muted">
                  {next.date === today
                    ? t('chat.nextSession.today', { day: formatWeekdayLongDay(next.date, locale) })
                    : t('chat.nextSession.upcoming', { day: formatWeekdayLongDay(next.date, locale) })}
                </span>
                <span className="truncate text-xl font-bold">{next.title}</span>
                {nextMeta ? <span className="num truncate text-sm text-on-accent/70">{nextMeta}</span> : null}
              </span>
              <FiChevronRight className="size-6 shrink-0" aria-hidden />
            </Link>
          ) : null}

          {state.threadStatus === 'loading' ? (
            <p role="status" className="py-6 text-sm text-ink-muted">
              {t('chat.loadingThread')}
            </p>
          ) : null}
          {empty ? (
            <div className="flex flex-col gap-4 py-2">
              <h2 className="text-2xl font-bold text-ink">{t('chat.empty.title')}</h2>
              <p className="max-w-prose text-base leading-relaxed text-ink-soft">{t('chat.empty.description')}</p>
              <p className="sr-only">{t('chat.empty.examplesLabel')}</p>
              <ul className="flex flex-wrap gap-2">
                {EXAMPLES.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(t(key))
                        focusComposer()
                      }}
                      className={cx(
                        'min-h-11 rounded-full bg-accent-surface px-5 py-2.5 text-left text-sm font-semibold text-accent-strong transition-colors hover:bg-sunken',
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
            <div className="flex flex-col gap-6 py-2">
              {state.messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onDecide={(toolCallId, decision) => decide(message, toolCallId, decision)}
                  canAcceptPlan={acceptPlan !== undefined && online}
                  acceptStatus={(toolCallId) => accepting[toolCallId] ?? null}
                  onChangeRequest={focusComposer}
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

        <div ref={composerRef} className="pb-1 lg:border-t lg:border-line lg:px-20 lg:pb-6 lg:pt-5">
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

      {contextClient && athleteId ? (
        <ContextPanel
          className="hidden w-80 shrink-0 lg:flex xl:w-96"
          context={contextData}
          status={contextState ? contextState.status : 'loading'}
          today={today}
        />
      ) : null}

      {sheetOpen ? (
        <div className="fixed inset-0 z-[60]">
          <button type="button" aria-label={t('common.close')} onClick={() => setSheetOpen(false)} className="absolute inset-0 bg-ink/40" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('chat.threads')}
            className={cx(
              'absolute inset-x-0 bottom-0 flex max-h-[75dvh] flex-col gap-3 rounded-t-panel bg-paper p-5 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-overlay',
              'lg:inset-y-3 lg:left-auto lg:right-3 lg:max-h-none lg:w-96 lg:rounded-panel lg:pb-5',
            )}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-ink">{t('chat.threads')}</h2>
              <button type="button" onClick={() => setSheetOpen(false)} aria-label={t('common.close')} className={iconButton}>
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
