import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import type { ChatContext } from '../api/contextClient'
import { formatDayMonth, formatDecimal, weeksUntil } from './format'

export interface ContextPanelProps {
  context: ChatContext | null
  status: 'loading' | 'ready' | 'error'
  today: string
  className?: string
}

/** Desktop side card "Lo que el asistente está leyendo": the data the assistant grounds on. */
export function ContextPanel({ context, status, today, className }: ContextPanelProps) {
  const { t, locale } = useI18n()

  const runs = context?.last7.runs ?? 0
  const strength = context?.last7.strength ?? 0
  const weekMeta = [
    runs > 0 ? (runs === 1 ? t('chat.context.runsOne') : t('chat.context.runsMany', { count: runs })) : null,
    strength > 0 ? (strength === 1 ? t('chat.context.strengthOne') : t('chat.context.strengthMany', { count: strength })) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const hr = context
    ? [
        context.thresholdHr !== null ? t('chat.context.threshold', { value: context.thresholdHr }) : null,
        context.hrMax !== null ? t('chat.context.max', { value: context.hrMax }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  const goalDate = context?.goal?.date ?? null
  const weeksLeft = goalDate ? weeksUntil(goalDate, today) : 0

  return (
    <aside aria-label={t('chat.context.title')} className={cx('flex-col gap-6 overflow-y-auto rounded-panel bg-paper p-7 shadow-scene', className)}>
      <h2 className="text-lg font-semibold text-ink">{t('chat.context.title')}</h2>
      {status === 'loading' ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <div className="h-16 animate-pulse rounded-control bg-sunken" />
          <div className="h-12 animate-pulse rounded-control bg-sunken" />
          <div className="h-10 animate-pulse rounded-control bg-sunken" />
        </div>
      ) : status === 'error' || !context ? (
        <p className="text-sm text-ink-soft">{t('chat.context.failed')}</p>
      ) : (
        <>
          <dl className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">{t('chat.context.last7')}</dt>
              <dd className="num text-4xl font-bold text-ink">{t('chat.tool.kilometres', { value: formatDecimal(context.last7.distanceKm, locale) })}</dd>
              <dd className="text-sm text-ink-soft">{weekMeta || t('chat.context.noActivities')}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">{t('chat.context.goal')}</dt>
              {context.goal ? (
                <>
                  <dd className="text-lg font-semibold text-ink">{context.goal.name}</dd>
                  {goalDate ? (
                    <dd className="num text-sm text-ink-soft">
                      {[formatDayMonth(goalDate, locale), weeksLeft > 0 ? t('chat.context.weeksLeft', { count: weeksLeft }) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  ) : null}
                </>
              ) : (
                <dd className="text-sm text-ink-soft">{t('chat.context.noGoal')}</dd>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">{t('chat.context.hrZones')}</dt>
              <dd className="num text-sm text-ink">{hr || t('chat.context.noHr')}</dd>
            </div>
          </dl>
          {!context.hasWellness ? (
            <div className="flex flex-col gap-3 border-t border-line pt-6">
              <p className="text-sm leading-relaxed text-ink-soft">
                {context.intervalsConnected ? t('chat.context.noWellnessConnected') : t('chat.context.noWellness')}
              </p>
              {!context.intervalsConnected ? (
                <Link to="/athlete/profile" className="text-sm font-semibold text-accent-strong underline underline-offset-2 hover:text-accent-hover">
                  {t('chat.context.connect')}
                </Link>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </aside>
  )
}
