import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekday, formatWeekdayLabel, isSameMonth, monthWeeks, parseIso } from '../model/dates'
import type { ActivitySummary, SessionWithState } from '../model/matching'
import { pillLabel, stateWord } from '../model/sessionView'

export interface MonthGridProps {
  /** `board`: desktop month card with session pills and drag to reschedule. `compact`: mobile grid with dots. */
  variant: 'board' | 'compact'
  anchor: string
  selected: string
  today: string
  byDate: Map<string, SessionWithState[]>
  activitiesById: ReadonlyMap<string, ActivitySummary>
  movingId?: string | null
  onSelect: (date: string) => void
  onMove?: (sessionId: string, newDate: string) => void
}

const PILL_TONE: Record<SessionWithState['state'], string> = {
  done: 'bg-accent-strong text-on-accent',
  planned: 'border border-accent-strong bg-paper text-accent-strong',
  missed: 'border border-terracotta bg-terracotta-surface text-terracotta',
  cancelled: 'border border-line bg-paper text-ink-muted line-through',
}

function dayNumber(iso: string): number {
  return parseIso(iso).getDate()
}

function SessionPill({
  session,
  activity,
  iso,
  moving,
  onSelect,
}: {
  session: SessionWithState
  activity: ActivitySummary | undefined
  iso: string
  moving: boolean
  onSelect: (date: string) => void
}) {
  const { t, locale } = useI18n()
  const movable = session.state === 'planned' || session.state === 'missed'
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({ id: session.id, disabled: !movable })
  const subtitle = pillLabel(session, activity, locale)
  return (
    <button
      type="button"
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => onSelect(iso)}
      aria-label={[session.title, subtitle, stateWord(session.state, t)].filter(Boolean).join(' · ')}
      aria-busy={moving || undefined}
      data-state={session.state}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={cx(
        'flex w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        movable ? 'cursor-grab touch-none' : 'cursor-pointer',
        isDragging && 'z-10 shadow-overlay',
        moving && 'opacity-60',
        PILL_TONE[session.state],
      )}
    >
      <span className="w-full truncate text-sm font-semibold">{session.title}</span>
      {subtitle ? <span className="num w-full truncate text-xs">{subtitle}</span> : null}
    </button>
  )
}

function BoardCell({
  iso,
  inMonth,
  isSelected,
  isToday,
  sessions,
  activitiesById,
  movingId,
  onSelect,
}: {
  iso: string
  inMonth: boolean
  isSelected: boolean
  isToday: boolean
  sessions: SessionWithState[]
  activitiesById: ReadonlyMap<string, ActivitySummary>
  movingId: string | null
  onSelect: (date: string) => void
}) {
  const { locale } = useI18n()
  const { setNodeRef, isOver } = useDroppable({ id: iso })
  return (
    <div
      ref={setNodeRef}
      onClick={() => onSelect(iso)}
      className={cx(
        'flex min-h-28 min-w-0 cursor-pointer flex-col gap-1.5 rounded-nav border p-2 transition-colors',
        isSelected ? 'border-transparent bg-accent-surface ring-2 ring-forest' : 'border-line bg-paper hover:bg-sunken',
        !inMonth && !isSelected && 'bg-sunken/40',
        isOver && 'ring-2 ring-accent',
      )}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          onSelect(iso)
        }}
        aria-pressed={isSelected}
        aria-label={`${dayNumber(iso)} ${formatWeekday(iso, locale)}`}
        className={cx(
          'num self-start rounded-control px-1 text-sm',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          inMonth ? 'text-ink' : 'text-ink-muted',
          isToday && 'font-bold text-accent-strong',
        )}
      >
        {dayNumber(iso)}
      </button>
      {inMonth
        ? sessions.map((session) => (
            <SessionPill
              key={session.id}
              session={session}
              activity={session.matchedActivityId ? activitiesById.get(session.matchedActivityId) : undefined}
              iso={iso}
              moving={movingId === session.id}
              onSelect={onSelect}
            />
          ))
        : null}
    </div>
  )
}

/** Month grid. Weekday labels sit outside the cells; the board variant lets sessions be dragged to another day. */
export function MonthGrid({ variant, anchor, selected, today, byDate, activitiesById, movingId = null, onSelect, onMove }: MonthGridProps) {
  const { t, locale } = useI18n()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor))
  const weeks = monthWeeks(anchor)
  const labels = weeks[0] ?? []

  const onDragEnd = (event: DragEndEvent) => {
    const overId = event.over?.id
    if (typeof overId === 'string' && onMove) onMove(String(event.active.id), overId)
  }

  if (variant === 'compact') {
    return (
      <section aria-label={t('calendar.title')} className="rounded-panel bg-paper p-3 shadow-scene">
        <div aria-hidden className="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-semibold text-ink-soft">
          {labels.map((day) => (
            <span key={day}>{formatWeekdayLabel(day, locale).slice(0, 1)}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {weeks.flat().map((iso) => {
            const sessions = byDate.get(iso) ?? []
            const inMonth = isSameMonth(iso, anchor)
            const isSelected = iso === selected
            return (
              <button
                key={iso}
                type="button"
                onClick={() => onSelect(iso)}
                aria-pressed={isSelected}
                aria-label={`${dayNumber(iso)} ${formatWeekday(iso, locale)}${sessions.length > 0 ? ` · ${t('calendar.sessionsCount', { count: sessions.length })}` : ''}`}
                className={cx(
                  'flex h-12 flex-col items-center justify-center gap-1 rounded-control text-sm transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  isSelected ? 'bg-forest text-on-accent' : inMonth ? 'text-ink hover:bg-sunken' : 'text-ink-muted',
                  iso === today && !isSelected && 'font-bold text-accent-strong',
                )}
              >
                <span className="num font-semibold">{dayNumber(iso)}</span>
                <span className="flex h-1.5 gap-0.5" aria-hidden>
                  {sessions.slice(0, 3).map((session) => (
                    <span
                      key={session.id}
                      className={cx(
                        'size-1.5 rounded-full',
                        session.state === 'missed' ? 'bg-terracotta' : isSelected ? 'bg-accent' : 'bg-accent-strong',
                      )}
                    />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div aria-hidden className="grid grid-cols-7 gap-2.5 px-1 pb-2 text-sm text-ink-soft">
        {labels.map((day) => (
          <span key={day}>{formatWeekdayLabel(day, locale)}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-2.5">
        {weeks.flat().map((iso) => (
          <BoardCell
            key={iso}
            iso={iso}
            inMonth={isSameMonth(iso, anchor)}
            isSelected={iso === selected}
            isToday={iso === today}
            sessions={byDate.get(iso) ?? []}
            activitiesById={activitiesById}
            movingId={movingId}
            onSelect={onSelect}
          />
        ))}
      </div>
    </DndContext>
  )
}
