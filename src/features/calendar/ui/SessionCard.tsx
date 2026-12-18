import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { FiClock } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import type { SessionWithState } from '../model/matching'

const STATE_TONE: Record<SessionWithState['state'], string> = {
  planned: 'text-ink-soft',
  done: 'text-accent-strong',
  missed: 'text-danger',
  cancelled: 'text-ink-muted line-through',
}

export interface SessionCardProps {
  session: SessionWithState
  draggable?: boolean
  moving?: boolean
  onMove?: (sessionId: string, newDate: string) => void
}

export function SessionCard({ session, draggable = false, moving = false, onMove }: SessionCardProps) {
  const { t } = useI18n()
  const drag = useDraggable({ id: session.id, disabled: !draggable })
  const style = draggable ? { transform: CSS.Translate.toString(drag.transform), opacity: moving ? 0.6 : 1 } : undefined

  const stateLabel =
    session.state === 'done'
      ? t('calendar.done')
      : session.state === 'missed'
        ? t('calendar.missed')
        : session.state === 'cancelled'
          ? t('calendar.cancelled')
          : t('calendar.planned')

  return (
    <article
      ref={draggable ? drag.setNodeRef : undefined}
      {...(draggable ? drag.listeners : {})}
      {...(draggable ? drag.attributes : {})}
      style={style}
      className={cx(
        'flex flex-col gap-1 rounded-control bg-raised p-2.5 text-left shadow-scene',
        draggable && 'cursor-grab touch-none',
        moving && 'opacity-60',
      )}
      aria-busy={moving}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">{session.title}</h4>
        <span className="shrink-0 rounded-control bg-accent-surface px-1.5 py-0.5 text-[11px] font-medium text-accent-strong">
          {session.source === 'ai' ? t('calendar.sessionSourceAi') : t('calendar.sessionSourceLibrary')}
        </span>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-ink-muted">
        <FiClock className="size-3.5" aria-hidden />
        {t('calendar.minutes', { value: session.durationMin })} · {t(`chat.intensity.${session.intensity as 'easy'}`)}
      </p>
      <p className="text-xs text-ink-soft">{session.purpose}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className={cx('text-xs font-medium', STATE_TONE[session.state])}>{stateLabel}</span>
        {session.matchedActivityId ? (
          <Link
            to={`/athlete/activity/${session.matchedActivityId}`}
            className="text-xs font-medium text-accent-strong underline-offset-2 hover:underline"
          >
            {t('calendar.viewAnalysis')}
          </Link>
        ) : null}
      </div>
      {onMove && session.state !== 'cancelled' ? (
        <label className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
          <span>{t('calendar.moveTo')}</span>
          <input
            type="date"
            value={session.date}
            onChange={(event) => {
              if (event.target.value) onMove(session.id, event.target.value)
            }}
            className="rounded-control border border-line bg-surface px-2 py-1 text-xs text-ink focus:border-accent focus:outline-none"
          />
        </label>
      ) : null}
    </article>
  )
}
