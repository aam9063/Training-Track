import { FiAlertTriangle, FiArrowRight, FiCheck } from 'react-icons/fi'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../shared/ui'
import { useI18n, type MessageKey } from '../../../shared/i18n'
import { firstWeekSessions, librarySessionIds, planWeeks, sessionValue, totalKm } from '../model/planView'
import { toToolView, type ActivityChip, type SessionCard } from '../model/toolViews'
import type { MessagePart, PlanDraft, ProposalDecision } from '../model/types'
import { formatClock, formatDay, formatDecimal, formatKm, formatWeekdayDay, formatWeekdayShort } from './format'

type ToolPart = Extract<MessagePart, { kind: 'tool' | 'proposal' }>

/** Progress of accepting a plan draft (`saving`) or the error text of the last attempt. */
export type AcceptStatus = { kind: 'saving' } | { kind: 'error'; message: string }

export interface ToolResultCardProps {
  part: ToolPart
  /** Accept or dismiss a proposal. The card only reports the choice; the caller applies it. */
  onDecide?: (decision: Exclude<ProposalDecision, 'pending'>) => void
  /** Plan drafts: whether accepting is wired (the button stays disabled otherwise). */
  canAcceptPlan?: boolean
  acceptStatus?: AcceptStatus | null
  /** Plan drafts: "Cambiar algo" hands the turn back to the composer. */
  onChangeRequest?: () => void
  /** Library session names seen in the same answer, by id, for the "taken from" caption. */
  libraryNames?: ReadonlyMap<string, string>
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

const buttonBase = cx(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)
const primaryButton = cx(buttonBase, 'bg-accent-strong text-on-accent hover:bg-accent-hover')
const outlineButton = cx(buttonBase, 'border border-line-strong bg-paper text-ink hover:bg-sunken')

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

function Card({ kind, label, children, className }: { kind: string; label: string; children: ReactNode; className?: string }) {
  return (
    <section data-card={kind} aria-label={label} className={cx('overflow-hidden rounded-nav border border-line bg-paper', className)}>
      {children}
    </section>
  )
}

/** Small route line drawn on the mint tile of an activity chip (decorative). */
function RouteGlyph() {
  return (
    <svg viewBox="0 0 56 40" aria-hidden="true" className="h-8 w-11 text-accent-strong">
      <path d="M4 34 C 12 6, 22 34, 30 20 S 44 4, 52 8" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}

function ActivityChips({ activities }: { activities: ActivityChip[] }) {
  const { t, locale, sport } = useLabels()
  return (
    <ul className="flex flex-col gap-2">
      {activities.slice(0, MAX_ROWS).map((a) => {
        const title = [a.name ?? sport(a.sport), a.startedAt ? formatWeekdayDay(a.startedAt, locale) : null].filter(Boolean).join(' · ')
        const meta = [
          a.distanceM !== null ? t('chat.tool.kilometres', { value: formatKm(a.distanceM, locale) }) : null,
          a.durationS !== null ? formatClock(a.durationS) : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <li key={a.id} data-chip="activity">
            <Link
              to={`/athlete/activity/${a.id}`}
              className={cx(
                'flex items-center gap-4 rounded-nav border border-line bg-paper p-3 transition-colors hover:bg-sunken',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              )}
            >
              <span className="flex size-14 shrink-0 items-center justify-center rounded-control bg-accent-surface">
                <RouteGlyph />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-base font-semibold text-ink">{title}</span>
                {meta ? <span className="num text-sm text-ink-soft">{meta}</span> : null}
              </span>
            </Link>
          </li>
        )
      })}
      {activities.length > MAX_ROWS ? (
        <li className="px-1 text-sm text-ink-muted">{t('chat.tool.moreSessions', { count: activities.length - MAX_ROWS })}</li>
      ) : null}
    </ul>
  )
}

function SessionRows({ sessions }: { sessions: SessionCard[] }) {
  const { t, locale, sport, intensity } = useLabels()
  return (
    <ul className="divide-y divide-line">
      {sessions.slice(0, MAX_ROWS).map((s) => (
        <li key={`${s.id}-${s.date ?? ''}`} data-chip="session" className="flex items-baseline gap-4 px-4 py-3">
          {s.date ? <span className="w-12 shrink-0 text-sm text-ink-soft">{formatWeekdayShort(s.date, locale)}</span> : null}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-medium text-ink">{s.title}</span>
            <span className="text-xs text-ink-muted">{[sport(s.sport), intensity(s.intensity)].filter(Boolean).join(' · ')}</span>
          </span>
          {s.durationMin !== null ? (
            <span className="num shrink-0 text-sm text-ink-soft">{t('chat.tool.minutes', { value: s.durationMin })}</span>
          ) : null}
        </li>
      ))}
      {sessions.length > MAX_ROWS ? (
        <li className="px-4 py-2 text-sm text-ink-muted">{t('chat.tool.moreSessions', { count: sessions.length - MAX_ROWS })}</li>
      ) : null}
    </ul>
  )
}

function PlanDraftCard({
  plan,
  decision,
  onDecide,
  canAccept,
  status,
  onChangeRequest,
  libraryNames,
}: {
  plan: PlanDraft
  decision: ProposalDecision
  onDecide?: ToolResultCardProps['onDecide']
  canAccept: boolean
  status: AcceptStatus | null
  onChangeRequest?: () => void
  libraryNames?: ReadonlyMap<string, string>
}) {
  const { t, locale } = useLabels()
  const week = firstWeekSessions(plan)
  const rows = week.length > 0 ? week : plan.sessions.slice(0, 7)
  const km = totalKm(rows)
  const weeks = planWeeks(plan)
  const names = libraryNames
    ? librarySessionIds(plan)
        .map((id) => libraryNames.get(id))
        .filter((name): name is string => Boolean(name))
    : []
  const headerMeta = [
    km !== null ? t('chat.tool.kilometres', { value: formatDecimal(km, locale) }) : null,
    t('chat.tool.sessionsCount', { count: rows.length }),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex flex-col gap-3">
      <Card kind="plan_draft" label={t('chat.tool.planDraft')}>
        <header className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
          <h4 className="text-base font-semibold text-ink">{t('chat.tool.firstWeek')}</h4>
          <span className="num shrink-0 text-sm text-ink-soft">{headerMeta}</span>
        </header>
        <p className="sr-only">
          {plan.title} · {t('chat.tool.planRange', { from: formatDay(plan.start_date, locale), to: formatDay(plan.end_date, locale) })}
        </p>
        <ul className="divide-y divide-line">
          {rows.map((session, index) => {
            const value = sessionValue(session)
            return (
              <li key={`${session.date}-${session.library_session_id}-${index}`} className="flex items-baseline gap-4 px-4 py-3 sm:px-6">
                <span className="w-12 shrink-0 text-sm text-ink-soft">{formatWeekdayShort(session.date, locale)}</span>
                <span className="min-w-0 flex-1 text-sm text-ink">{session.title}</span>
                {value ? (
                  <span className="num shrink-0 text-sm text-ink-soft">
                    {value.unit === 'km'
                      ? t('chat.tool.kilometres', { value: formatDecimal(value.value, locale) })
                      : t('chat.tool.minutes', { value: value.value })}
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
        <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-sunken px-4 py-4 sm:px-6">
          {decision === 'accepted' ? (
            <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-accent-strong">
              <span className="flex items-center gap-1.5">
                <FiCheck className="size-4" aria-hidden />
                {t('chat.tool.planAdded')}
              </span>
              <Link to="/athlete/calendar" className="underline underline-offset-2 hover:text-accent-hover">
                {t('chat.tool.openCalendar')}
              </Link>
            </p>
          ) : decision === 'dismissed' ? (
            <p role="status" className="text-sm font-medium text-ink-soft">
              {t('chat.tool.dismissed')}
            </p>
          ) : (
            <>
              <button
                type="button"
                className={primaryButton}
                disabled={!canAccept || status?.kind === 'saving'}
                aria-busy={status?.kind === 'saving' || undefined}
                onClick={() => onDecide?.('accepted')}
              >
                {status?.kind === 'saving' ? t('chat.tool.planAdding') : t('chat.tool.planAccept', { weeks })}
              </button>
              <button type="button" className={outlineButton} onClick={onChangeRequest}>
                {t('chat.tool.planChange')}
              </button>
              {status?.kind === 'error' ? (
                <p role="alert" className="w-full text-sm text-danger">
                  {status.message}
                </p>
              ) : null}
            </>
          )}
        </footer>
      </Card>
      {names.length > 0 ? (
        <p className="text-sm text-ink-soft">{t('chat.tool.librarySource', { names: names.map((name) => `«${name}»`).join(', ') })}</p>
      ) : null}
    </div>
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
      <button type="button" className={primaryButton} onClick={() => onDecide?.('accepted')}>
        {t('chat.tool.accept')}
      </button>
      <button type="button" className={outlineButton} onClick={() => onDecide?.('dismissed')}>
        {t('chat.tool.dismiss')}
      </button>
    </div>
  )
}

const TOOL_TITLES: Record<string, MessageKey> = {
  get_activities: 'chat.tool.activities',
  get_activity: 'chat.tool.activity',
  get_calendar: 'chat.tool.calendar',
  search_library: 'chat.tool.library',
}

/** Renders a tool result (activity chips, session rows) or a proposal (plan draft, day change). */
export function ToolResultCard({ part, onDecide, canAcceptPlan = false, acceptStatus = null, onChangeRequest, libraryNames }: ToolResultCardProps) {
  const { t, locale } = useLabels()

  if (part.kind === 'proposal') {
    const proposal = part.proposal
    if (proposal.kind === 'plan_draft') {
      return (
        <PlanDraftCard
          plan={proposal.plan}
          decision={part.decision}
          onDecide={onDecide}
          canAccept={canAcceptPlan}
          status={acceptStatus}
          onChangeRequest={onChangeRequest}
          libraryNames={libraryNames}
        />
      )
    }
    return (
      <Card kind="move_session" label={t('chat.tool.moveSession')} className="flex flex-col gap-3 p-4">
        <h4 className="text-xs font-semibold text-ink-soft">{t('chat.tool.moveSession')}</h4>
        <p className="text-base font-semibold text-ink">{proposal.title}</p>
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="sr-only">
            {t('chat.tool.moveRange', { from: formatDay(proposal.from_date, locale), to: formatDay(proposal.to_date, locale) })}
          </span>
          <span aria-hidden="true">{formatDay(proposal.from_date, locale)}</span>
          <FiArrowRight className="size-4 text-accent-strong" aria-hidden />
          <span aria-hidden="true">{formatDay(proposal.to_date, locale)}</span>
        </p>
        {proposal.reason ? <p className="text-sm text-ink-muted">{proposal.reason}</p> : null}
        <Decision decision={part.decision} onDecide={onDecide} />
      </Card>
    )
  }

  const view = toToolView(part.name, part.result)
  switch (view.kind) {
    case 'hidden':
      return null
    case 'failed':
      return (
        <p data-card="failed" className="flex items-center gap-2 text-sm text-ink-muted">
          <FiAlertTriangle className="size-4 text-danger" aria-hidden />
          {t('chat.tool.failed')}
        </p>
      )
    case 'activity_chip':
      return (
        <section data-card="activity_chip" aria-label={t(TOOL_TITLES[part.name] ?? 'chat.tool.activities')}>
          {view.activities.length > 0 ? (
            <ActivityChips activities={view.activities} />
          ) : (
            <p className="text-sm text-ink-muted">{t('chat.tool.noActivities')}</p>
          )}
        </section>
      )
    case 'session_card':
      return (
        <Card kind="session_card" label={t(TOOL_TITLES[part.name] ?? 'chat.tool.calendar')}>
          <h4 className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">{t(TOOL_TITLES[part.name] ?? 'chat.tool.calendar')}</h4>
          {view.sessions.length > 0 ? <SessionRows sessions={view.sessions} /> : null}
          {view.activities.length > 0 ? (
            <div className="p-3">
              <ActivityChips activities={view.activities} />
            </div>
          ) : null}
          {view.sessions.length === 0 && view.activities.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink-muted">{t('chat.tool.noSessions')}</p>
          ) : null}
        </Card>
      )
  }
}
