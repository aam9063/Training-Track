import { DndContext, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekday, parseIso, weekDays } from '../model/dates'
import type { SessionWithState } from '../model/matching'
import { SessionCard } from './SessionCard'

export interface WeekBoardProps {
  anchor: string
  selected: string
  today: string
  byDate: Map<string, SessionWithState[]>
  movingId: string | null
  onSelect: (date: string) => void
  onMove: (sessionId: string, newDate: string) => void
}

function DayColumn({
  iso,
  isSelected,
  isToday,
  sessions,
  today: _today,
  movingId,
  onSelect,
  onMove,
}: {
  iso: string
  isSelected: boolean
  isToday: boolean
  sessions: SessionWithState[]
  today: string
  movingId: string | null
  onSelect: (date: string) => void
  onMove: (sessionId: string, newDate: string) => void
}) {
  const { t, locale } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id: iso })
  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={`${parseIso(iso).getDate()} ${formatWeekday(iso, locale)}`}
      className={cx(
        'flex min-h-40 flex-col gap-2 rounded-nav p-2 transition-colors',
        isSelected ? 'bg-accent-surface' : 'bg-sunken',
        isOver && 'ring-2 ring-accent',
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(iso)}
        className={cx(
          'flex items-center justify-between rounded-control px-1 py-0.5 text-left text-xs font-medium',
          isToday ? 'text-accent-strong' : 'text-ink-soft',
        )}
      >
        <span className="uppercase">{formatWeekday(iso, locale).slice(0, 3)}</span>
        <span className="num font-semibold">{parseIso(iso).getDate()}</span>
      </button>
      {sessions.length === 0 ? (
        <p className="px-1 text-[11px] text-ink-muted">{t('calendar.noSessionsDay')}</p>
      ) : (
        sessions.map((session) => (
          <SessionCard key={session.id} session={session} draggable moving={movingId === session.id} onMove={onMove} />
        ))
      )}
    </div>
  )
}

export function WeekBoard({ anchor, selected, today, byDate, movingId, onSelect, onMove }: WeekBoardProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const days = weekDays(anchor)

  const onDragEnd = (event: DragEndEvent) => {
    const overId = event.over?.id
    const activeId = String(event.active.id)
    if (typeof overId === 'string') onMove(activeId, overId)
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <section className="hidden grid-cols-7 gap-2 md:grid">
        {days.map((iso) => (
          <DayColumn
            key={iso}
            iso={iso}
            isSelected={iso === selected}
            isToday={iso === today}
            sessions={byDate.get(iso) ?? []}
            today={today}
            movingId={movingId}
            onSelect={onSelect}
            onMove={onMove}
          />
        ))}
      </section>
    </DndContext>
  )
}
