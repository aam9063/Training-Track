import { FiActivity, FiAlertTriangle, FiArrowRight, FiBookOpen, FiCalendar, FiCheck, FiClipboard } from 'react-icons/fi'
import type { ComponentType, ReactNode } from 'react'
import { Button } from '../../../shared/ui'
import { useI18n, type MessageKey } from '../../../shared/i18n'
import { toToolView, type ActivityChip, type SessionCard } from '../model/toolViews'
import type { MessagePart, ProposalDecision } from '../model/types'
import { formatDay, formatKm, formatMinutes } from './format'

type ToolPart = Extract<MessagePart, { kind: 'tool' | 'proposal' }>

export interface ToolResultCardProps {
  part: ToolPart
  /** Accept or dismiss a proposal. The card only reports the choice; the caller applies it. */
  onDecide?: (decision: Exclude<ProposalDecision, 'pending'>) => void
}

const MAX_ROWS = 5

const SPORT_KEYS: Record<string, MessageKey> = {
  running: 'chat.sport.running',
  cycling: 'chat.sport.cycling',
  swimming: 'chat.sport.swimming',
  strength: 'chat.sport.strength',
  mobility: 'chat.sport.mobility',
  triathlon: 'chat.sport.triathlon',
  walking: 'chat.sport.walking',
  hiking: 'chat.sport.hiking',
}

const INTENSITY_KEYS: Record<string, MessageKey> = {
  recovery: 'chat.intensity.recovery',
  easy: 'chat.intensity.easy',
  moderate: 'chat.intensity.moderate',
  hard: 'chat.intensity.hard',
  very_hard: 'chat.intensity.very_hard',
}

function useLabels() {
  const { t, locale } = useI18n()
  return {
    t,
    locale,
    sport: (sport: string | null) => (sport ? t(SPORT_KEYS[sport] ?? 'chat.sport.other') : ''),
    intensity: (value: string | null) => {
      const key = value ? INTENSITY_KEYS[value] : undefined
      return key ? t(key) : ''
    },
  }
}

function CardShell({
  icon: Icon,
  title,
  kind,
  children,
}: {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  title: string
  kind: string
  children: ReactNode
}) {
  return (
    <section data-card={kind} aria-label={title} className="flex flex-col gap-2 rounded-nav bg-sunken p-3">
      <header className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
        <Icon className="size-4 text-accent" aria-hidden />
        <span>{title}</span>
      </header>
      {children}
    </section>
  )
}

function Meta({ items }: { items: Array<string | null | false | undefined> }) {
  const shown = items.filter((item): item is string => Boolean(item))
  return shown.length > 0 ? <p className="text-xs text-ink-muted">{shown.join(' · ')}</p> : null
}

function ActivityChips({ activities }: { activities: ActivityChip[] }) {
  const { t, locale, sport } = useLabels()
  return (
    <ul className="flex flex-wrap gap-2">
      {activities.slice(0, MAX_ROWS).map((a) => (
        <li key={a.id} data-chip="activity" className="flex min-w-0 items-center gap-2 rounded-control bg-surface px-3 py-2 text-sm text-ink">
          <FiActivity className="size-4 shrink-0 text-accent" aria-hidden />
          <span className="truncate font-medium">{a.name ?? sport(a.sport)}</span>
          <span className="num shrink-0 text-xs text-ink-muted">
            {[
              formatDay(a.startedAt, locale),
              a.distanceM !== null ? t('chat.tool.kilometres', { value: formatKm(a.distanceM, locale) }) : null,
              a.distanceM === null && a.durationS !== null ? t('chat.tool.minutes', { value: formatMinutes(a.durationS) }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </li>
      ))}
      {activities.length > MAX_ROWS ? (
        <li className="self-center text-xs text-ink-muted">{t('chat.tool.moreSessions', { count: activities.length - MAX_ROWS })}</li>
      ) : null}
    </ul>
  )
}

function SessionRows({ sessions }: { sessions: SessionCard[] }) {
  const { t, locale, sport, intensity } = useLabels()
  return (
    <ul className="flex flex-col gap-1.5">
      {sessions.slice(0, MAX_ROWS).map((s) => (
        <li key={`${s.id}-${s.date ?? ''}`} data-chip="session" className="rounded-control bg-surface px-3 py-2">
          <p className="text-sm font-medium text-ink">{s.title}</p>
          <Meta
            items={[
              s.date ? formatDay(s.date, locale) : null,
              sport(s.sport),
              s.durationMin !== null ? t('chat.tool.minutes', { value: s.durationMin }) : null,
              intensity(s.intensity),
            ]}
          />
        </li>
      ))}
      {sessions.length > MAX_ROWS ? (
        <li className="px-1 text-xs text-ink-muted">{t('chat.tool.moreSessions', { count: sessions.length - MAX_ROWS })}</li>
      ) : null}
    </ul>
  )
}

function Decision({ decision, onDecide }: { decision: ProposalDecision; onDecide?: ToolResultCardProps['onDecide'] }) {
  const { t } = useI18n()
  if (decision !== 'pending') {
    return (
      <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-accent-strong">
        <FiCheck className="size-4" aria-hidden />
        {decision === 'accepted' ? t('chat.tool.accepted') : t('chat.tool.dismissed')}
      </p>
    )
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => onDecide?.('accepted')}>
        {t('chat.tool.accept')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => onDecide?.('dismissed')}>
        {t('chat.tool.dismiss')}
      </Button>
    </div>
  )
}

const TOOL_TITLES: Record<string, MessageKey> = {
  get_activities: 'chat.tool.activities',
  get_activity: 'chat.tool.activity',
  get_calendar: 'chat.tool.calendar',
  search_library: 'chat.tool.library',
}

/** Renders a tool result (activity chips, session cards) or a proposal (plan draft, day change). */
export function ToolResultCard({ part, onDecide }: ToolResultCardProps) {
  const { t, locale, sport } = useLabels()

  if (part.kind === 'proposal') {
    const proposal = part.proposal
    if (proposal.kind === 'plan_draft') {
      const plan = proposal.plan
      const sessions: SessionCard[] = plan.sessions.map((s, i) => ({
        id: `${s.library_session_id}-${i}`,
        title: s.title,
        sport: s.sport,
        date: s.date,
        durationMin: s.duration_min,
        intensity: s.intensity,
        status: null,
      }))
      return (
        <CardShell icon={FiClipboard} title={t('chat.tool.planDraft')} kind="plan_draft">
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold text-ink">{plan.title}</p>
            <Meta
              items={[
                sport(plan.sport),
                t('chat.tool.planRange', { from: formatDay(plan.start_date, locale), to: formatDay(plan.end_date, locale) }),
                t('chat.tool.sessionsCount', { count: plan.sessions.length }),
              ]}
            />
            <p className="line-clamp-3 text-sm text-ink-soft">{plan.summary}</p>
          </div>
          <SessionRows sessions={sessions} />
          <Decision decision={part.decision} onDecide={onDecide} />
        </CardShell>
      )
    }
    return (
      <CardShell icon={FiCalendar} title={t('chat.tool.moveSession')} kind="move_session">
        <p className="text-sm font-medium text-ink">{proposal.title}</p>
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="sr-only">
            {t('chat.tool.moveRange', { from: formatDay(proposal.from_date, locale), to: formatDay(proposal.to_date, locale) })}
          </span>
          <span aria-hidden="true">{formatDay(proposal.from_date, locale)}</span>
          <FiArrowRight className="size-4 text-accent" aria-hidden />
          <span aria-hidden="true">{formatDay(proposal.to_date, locale)}</span>
        </p>
        {proposal.reason ? <p className="text-xs text-ink-muted">{proposal.reason}</p> : null}
        <Decision decision={part.decision} onDecide={onDecide} />
      </CardShell>
    )
  }

  const view = toToolView(part.name, part.result)
  switch (view.kind) {
    case 'hidden':
      return null
    case 'failed':
      return (
        <p data-card="failed" className="flex items-center gap-2 text-xs text-ink-muted">
          <FiAlertTriangle className="size-4 text-danger" aria-hidden />
          {t('chat.tool.failed')}
        </p>
      )
    case 'activity_chip':
      return (
        <CardShell icon={FiActivity} title={t(TOOL_TITLES[part.name] ?? 'chat.tool.activities')} kind="activity_chip">
          {view.activities.length > 0 ? (
            <ActivityChips activities={view.activities} />
          ) : (
            <p className="text-sm text-ink-muted">{t('chat.tool.noActivities')}</p>
          )}
        </CardShell>
      )
    case 'session_card':
      return (
        <CardShell
          icon={part.name === 'search_library' ? FiBookOpen : FiCalendar}
          title={t(TOOL_TITLES[part.name] ?? 'chat.tool.calendar')}
          kind="session_card"
        >
          {view.sessions.length > 0 ? <SessionRows sessions={view.sessions} /> : null}
          {view.activities.length > 0 ? <ActivityChips activities={view.activities} /> : null}
          {view.sessions.length === 0 && view.activities.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('chat.tool.noSessions')}</p>
          ) : null}
        </CardShell>
      )
  }
}
