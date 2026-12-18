import { FiPlus, FiTrash2 } from 'react-icons/fi'
import { Button, cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import type { LoadStatus } from '../model/chatReducer'
import type { ThreadSummary } from '../model/types'

export interface ThreadListProps {
  threads: ThreadSummary[]
  status: LoadStatus
  activeThreadId: string | null
  onOpen: (threadId: string) => void
  onNew: () => void
  onDelete: (threadId: string) => void
}

/** Conversation list: new conversation on top, then threads by last activity. */
export function ThreadList({ threads, status, activeThreadId, onOpen, onNew, onDelete }: ThreadListProps) {
  const { t } = useI18n()
  return (
    <nav aria-label={t('chat.threads')} className="flex min-h-0 flex-1 flex-col gap-3">
      <Button variant="secondary" onClick={onNew} leadingIcon={<FiPlus className="size-4" aria-hidden />} className="w-full">
        {t('chat.newThread')}
      </Button>
      {status === 'loading' && threads.length === 0 ? <p className="px-2 text-sm text-ink-muted">{t('common.loading')}</p> : null}
      {status === 'error' ? <p className="px-2 text-sm text-ink-muted">{t('chat.threadsFailed')}</p> : null}
      {status === 'ready' && threads.length === 0 ? <p className="px-2 text-sm text-ink-muted">{t('chat.noThreads')}</p> : null}
      <ul className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {threads.map((thread) => {
          const title = thread.title || t('chat.untitled')
          const active = thread.id === activeThreadId
          return (
            <li key={thread.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(thread.id)}
                aria-current={active ? 'true' : undefined}
                className={cx(
                  'min-h-11 min-w-0 flex-1 truncate rounded-control px-3 py-2 text-left text-sm transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  active ? 'bg-accent-surface font-medium text-accent-strong' : 'text-ink-soft hover:bg-sunken hover:text-ink',
                )}
              >
                {title}
              </button>
              <button
                type="button"
                onClick={() => onDelete(thread.id)}
                aria-label={t('chat.deleteThread', { title })}
                className={cx(
                  'flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-danger-surface hover:text-danger',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                )}
              >
                <FiTrash2 className="size-4" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
