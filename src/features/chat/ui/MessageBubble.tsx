import { cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import type { ProposalDecision, UiMessage } from '../model/types'
import { ToolResultCard } from './ToolResultCard'

export interface MessageBubbleProps {
  message: UiMessage
  onDecide?: (toolCallId: string, decision: Exclude<ProposalDecision, 'pending'>) => void
}

/**
 * One message. The athlete's messages sit on the right on the accent-surface tile; answers sit on
 * the left on the plain surface with their tool cards inline. A streaming answer ends in a cursor.
 */
export function MessageBubble({ message, onDecide }: MessageBubbleProps) {
  const { t } = useI18n()
  const isUser = message.role === 'user'
  const streaming = message.status === 'streaming'

  if (isUser) {
    const text = message.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')
    return (
      <article data-role="user" className="flex justify-end">
        <h3 className="sr-only">{t('chat.you')}</h3>
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-panel bg-accent-surface px-4 py-2.5 text-base text-ink">
          {text}
        </p>
      </article>
    )
  }

  return (
    <article data-role="assistant" aria-busy={streaming || undefined} className="flex max-w-[92%] flex-col gap-2">
      <h3 className="text-xs font-semibold text-ink-muted">{t('chat.assistant')}</h3>
      {message.parts.map((part, index) =>
        part.kind === 'text' ? (
          <p key={`text-${index}`} className="whitespace-pre-wrap break-words text-base leading-relaxed text-ink">
            {part.text}
          </p>
        ) : (
          <ToolResultCard
            key={`${part.kind}-${part.toolCallId}-${index}`}
            part={part}
            onDecide={part.kind === 'proposal' ? (decision) => onDecide?.(part.toolCallId, decision) : undefined}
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
      {message.status === 'stopped' ? <p className="text-xs text-ink-muted">{t('chat.stopped')}</p> : null}
    </article>
  )
}
