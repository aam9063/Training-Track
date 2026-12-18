import { useMemo } from 'react'
import { cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import { libraryNamesOf } from '../model/toolViews'
import type { ProposalDecision, UiMessage } from '../model/types'
import { ToolResultCard, type AcceptStatus } from './ToolResultCard'

export interface MessageBubbleProps {
  message: UiMessage
  onDecide?: (toolCallId: string, decision: Exclude<ProposalDecision, 'pending'>) => void
  /** Plan drafts can be added to the calendar (the accept call is wired). */
  canAcceptPlan?: boolean
  acceptStatus?: (toolCallId: string) => AcceptStatus | null
  onChangeRequest?: () => void
}

/**
 * One message. The athlete's messages are dark forest bubbles on the right; answers are plain
 * paragraphs with their tool cards inline. A streaming answer ends in a cursor.
 */
export function MessageBubble({ message, onDecide, canAcceptPlan = false, acceptStatus, onChangeRequest }: MessageBubbleProps) {
  const { t } = useI18n()
  const isUser = message.role === 'user'
  const streaming = message.status === 'streaming'
  const libraryNames = useMemo(() => libraryNamesOf(message.parts), [message.parts])

  if (isUser) {
    const text = message.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')
    return (
      <article data-role="user" className="flex justify-end">
        <h3 className="sr-only">{t('chat.you')}</h3>
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-nav bg-forest px-5 py-3.5 text-base leading-relaxed text-on-accent lg:max-w-[70%]">
          {text}
        </p>
      </article>
    )
  }

  return (
    <article data-role="assistant" aria-busy={streaming || undefined} className="flex flex-col gap-4">
      <h3 className="sr-only">{t('chat.assistant')}</h3>
      {message.parts.map((part, index) =>
        part.kind === 'text' ? (
          <p key={`text-${index}`} className="whitespace-pre-wrap break-words text-base leading-relaxed text-ink lg:text-lg">
            {part.text}
          </p>
        ) : (
          <ToolResultCard
            key={`${part.kind}-${part.toolCallId}-${index}`}
            part={part}
            onDecide={part.kind === 'proposal' ? (decision) => onDecide?.(part.toolCallId, decision) : undefined}
            canAcceptPlan={canAcceptPlan}
            acceptStatus={part.kind === 'proposal' ? (acceptStatus?.(part.toolCallId) ?? null) : null}
            onChangeRequest={onChangeRequest}
            libraryNames={libraryNames}
          />
        ),
      )}
      {streaming ? (
        <span
          data-testid="stream-cursor"
          aria-hidden="true"
          className={cx('inline-block h-5 w-2 rounded-sm bg-accent motion-safe:animate-pulse')}
        />
      ) : null}
      {message.status === 'stopped' ? <p className="text-sm text-ink-muted">{t('chat.stopped')}</p> : null}
    </article>
  )
}
