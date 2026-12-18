import { Suspense, lazy } from 'react'
import { FiArrowLeft, FiCheckCircle, FiInfo, FiMessageCircle } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { Button, ErrorState } from '../../../shared/ui'
import type { ActivityClient, ActivityDetail } from '../api/activityClient'
import type { AnalysisOutcome, AnalysisPayload } from '../api/activityClient'
import {
  formatBpm,
  formatClock,
  formatDistance,
  formatDuration,
  formatElevation,
  formatLoad,
  formatPace,
  formatWatts,
  type ActivityMetricsView,
  type NarrativeView,
  type ZoneDistribution,
} from '../model/metrics'
import { useActivity } from '../model/useActivity'

const ActivityMap = lazy(() => import('./ActivityMap'))

export interface ActivityScreenProps {
  client: ActivityClient | null
  athleteId: string | null
  activityId: string | null
}

function MetricRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null
  return (
    <div className="flex flex-col gap-0.5 rounded-control bg-raised px-3 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="num text-sm font-semibold text-ink">{value}</dd>
    </div>
  )
}

function MetricsSection({ activity, metrics }: { activity: ActivityDetail; metrics: ActivityMetricsView | null }) {
  const { t } = useI18n()
  const durationS = metrics?.durationMovingS ?? activity.durationS
  const distanceM = metrics?.distanceM ?? activity.distanceM
  const elevation = metrics?.elevationGainM ?? activity.elevationGainM
  const load = metrics?.trainingLoad ?? activity.trainingLoad
  const pace = metrics?.avgPaceSPerKm ?? activity.avgPaceSPerKm
  const items: Array<[string, string | null]> = [
    [t('activity.duration'), formatDuration(durationS)],
    [t('activity.distance'), formatDistance(distanceM)],
    [t('activity.pace'), formatPace(pace)],
    [t('activity.gap'), formatPace(metrics?.gapSPerKm ?? null)],
    [t('activity.avgHr'), formatBpm(metrics?.avgHr ?? activity.avgHr)],
    [t('activity.maxHr'), formatBpm(metrics?.maxHr ?? activity.maxHr)],
    [t('activity.avgPower'), formatWatts(metrics?.avgPowerW ?? activity.avgPowerW)],
    [t('activity.normalizedPower'), formatWatts(metrics?.normalizedPowerW ?? null)],
    [t('activity.elevation'), formatElevation(elevation)],
    [t('activity.load'), formatLoad(load)],
  ]
  return (
    <section aria-label={t('activity.metricsTitle')} className="rounded-panel bg-paper p-4 shadow-scene">
      <h2 className="pb-3 text-sm font-semibold text-ink">{t('activity.metricsTitle')}</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(([label, value]) => (
          <MetricRow key={label} label={label} value={value} />
        ))}
      </dl>
    </section>
  )
}

function ZoneRow({ distribution, title }: { distribution: ZoneDistribution; title: string }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
      <ul className="flex flex-col gap-1">
        {distribution.zones.map((band) => (
          <li key={band.zone} className="grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-2 text-xs text-ink-soft">
            <span className="num font-semibold text-ink">{t('activity.zoneLabel', { zone: band.zone })}</span>
            <span className="h-2 overflow-hidden rounded-control bg-sunken" aria-hidden>
              <span className="block h-full rounded-control bg-accent" style={{ width: `${Math.min(100, Math.max(0, band.pct))}%` }} />
            </span>
            <span className="num text-right">{formatClock(band.seconds)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ZonesSection({ metrics }: { metrics: ActivityMetricsView | null }) {
  const { t } = useI18n()
  if (!metrics) return null
  const { heart_rate, power, pace } = metrics.zones
  if (!heart_rate && !power && !pace) return null
  return (
    <section aria-label={t('activity.zonesTitle')} className="flex flex-col gap-4 rounded-panel bg-paper p-4 shadow-scene">
      <h2 className="text-sm font-semibold text-ink">{t('activity.zonesTitle')}</h2>
      {heart_rate ? <ZoneRow distribution={heart_rate} title={t('activity.zonesHr')} /> : null}
      {power ? <ZoneRow distribution={power} title={t('activity.zonesPower')} /> : null}
      {pace ? <ZoneRow distribution={pace} title={t('activity.zonesPace')} /> : null}
    </section>
  )
}

function SplitsSection({ metrics }: { metrics: ActivityMetricsView | null }) {
  const { t } = useI18n()
  const splits = metrics?.splits
  if (!splits || splits.items.length === 0) return null
  return (
    <section aria-label={t('activity.splitsTitle')} className="rounded-panel bg-paper p-4 shadow-scene">
      <h2 className="pb-3 text-sm font-semibold text-ink">{t('activity.splitsTitle')}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-ink-soft">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-ink-muted">
              <th scope="col" className="py-1 pr-2 font-medium">{t('activity.splitKm')}</th>
              <th scope="col" className="py-1 pr-2 font-medium">{t('activity.splitTime')}</th>
              <th scope="col" className="py-1 pr-2 font-medium">{t('activity.splitPace')}</th>
              <th scope="col" className="py-1 font-medium">{t('activity.splitHr')}</th>
            </tr>
          </thead>
          <tbody>
            {splits.items.map((split) => (
              <tr key={split.index} className="border-t border-line">
                <td className="num py-1.5 pr-2 font-semibold text-ink">{split.index}</td>
                <td className="num py-1.5 pr-2">{formatClock(split.duration_s)}</td>
                <td className="num py-1.5 pr-2">{formatPace(split.pace_s_per_km) ?? '—'}</td>
                <td className="num py-1.5">{formatBpm(split.avg_hr) ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function NarrativeBody({ narrative }: { narrative: NarrativeView }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm leading-relaxed text-ink">{narrative.summary}</p>
      {narrative.highlights.length > 0 ? (
        <div>
          <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('activity.highlights')}</h3>
          <ul className="flex flex-col gap-1">
            {narrative.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-ink-soft">
                <FiCheckCircle className="mt-0.5 size-4 shrink-0 text-accent-strong" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {narrative.cautions.length > 0 ? (
        <div>
          <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('activity.cautions')}</h3>
          <ul className="flex flex-col gap-1">
            {narrative.cautions.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-ink-soft">
                <FiInfo className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {narrative.nextStep ? (
        <p className="rounded-control bg-accent-surface px-3 py-2 text-sm text-accent-strong">
          <span className="font-semibold">{t('activity.nextStep')}: </span>
          {narrative.nextStep}
        </p>
      ) : null}
    </div>
  )
}

function AnalysisCard({
  outcome,
  payload,
  loading,
  onRetry,
}: {
  outcome: AnalysisOutcome | null
  payload: AnalysisPayload | null
  loading: boolean
  onRetry: () => void
}) {
  const { t } = useI18n()
  return (
    <section aria-label={t('activity.analysisTitle')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <FiMessageCircle className="size-4 text-accent-strong" aria-hidden />
        {t('activity.analysisTitle')}
      </h2>
      {loading ? (
        <p className="text-sm text-ink-muted">{t('activity.analysisLoading')}</p>
      ) : outcome === null ? (
        <p className="text-sm text-ink-muted">{t('activity.analysisUnavailable')}</p>
      ) : outcome.kind === 'not_eligible' ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-ink">{t('activity.notEligibleTitle')}</p>
          <p className="text-sm text-ink-soft">{t('activity.notEligibleDescription')}</p>
        </div>
      ) : outcome.kind === 'quota_exceeded' ? (
        <p className="text-sm text-ink-soft">{t('activity.quotaExceeded')}</p>
      ) : outcome.kind === 'error' ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-ink-soft">{t('activity.analysisUnavailable')}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            {t('activity.retry')}
          </Button>
        </div>
      ) : payload ? (
        <PayloadBody payload={payload} onRetry={onRetry} />
      ) : null}
      <p className="text-[11px] text-ink-muted">{t('activity.footerNote')}</p>
    </section>
  )
}

function PayloadBody({ payload, onRetry }: { payload: AnalysisPayload; onRetry: () => void }) {
  const { t } = useI18n()
  if (payload.narrative) return <NarrativeBody narrative={payload.narrative} />
  return (
    <div className="flex flex-col items-start gap-2">
      {!payload.metrics ? (
        <div>
          <p className="text-sm font-semibold text-ink">{t('activity.noDataTitle')}</p>
          <p className="text-sm text-ink-soft">{t('activity.noDataDescription')}</p>
        </div>
      ) : (
        <p className="text-sm text-ink-soft">{t('activity.analysisUnavailable')}</p>
      )}
      {payload.narrativeError ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('activity.retry')}
        </Button>
      ) : null}
    </div>
  )
}

export function ActivityScreen({ client, athleteId, activityId }: ActivityScreenProps) {
  const { t, locale } = useI18n()
  const { state, reload, retryAnalysis } = useActivity(client, athleteId, activityId)

  const backLink = (
    <Link to="/athlete/calendar" className="flex items-center gap-1.5 text-sm font-medium text-accent-strong hover:underline">
      <FiArrowLeft className="size-4" aria-hidden />
      {t('activity.back')}
    </Link>
  )

  if (state.status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        {backLink}
        <div aria-busy="true" aria-label={t('activity.loading')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
          <div className="h-20 animate-pulse rounded-control bg-sunken" />
          <div className="h-40 animate-pulse rounded-control bg-sunken" />
        </div>
      </div>
    )
  }

  if (state.status === 'error' || state.status === 'not_found' || !state.activity) {
    return (
      <div className="flex flex-col gap-4">
        {backLink}
        <ErrorState title={t('activity.errorTitle')} description={state.error ?? undefined} onRetry={reload} retryLabel={t('activity.retry')} />
      </div>
    )
  }

  const activity = state.activity
  const dateLabel = new Date(activity.startedAt).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
  const metrics = state.analysis?.kind === 'ok' ? state.analysis.payload.metrics : null
  const hasMetrics = metrics !== null
  const title = activity.name || t(`chat.sport.${activity.sport as 'running'}`)

  return (
    <div className="flex flex-col gap-4">
      {backLink}
      <header className="flex flex-col gap-1 rounded-panel bg-paper p-4 shadow-scene">
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        <p className="text-sm capitalize text-ink-soft">{dateLabel}</p>
      </header>

      {activity.polyline ? (
        <Suspense fallback={null}>
          <ActivityMap polyline={activity.polyline} title={t('activity.mapTitle')} />
        </Suspense>
      ) : null}

      {hasMetrics || state.analysis?.kind === 'not_eligible' || state.analysis?.kind === 'error' || state.analysisLoading ? (
        <MetricsSection activity={activity} metrics={metrics} />
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <NarrativeCard
            outcome={state.analysis}
            loading={state.analysisLoading}
            onRetry={retryAnalysis}
          />
        </div>
        <div className="flex flex-col gap-4">
          <ZonesSection metrics={metrics} />
          <SplitsSection metrics={metrics} />
        </div>
      </div>
    </div>
  )
}

function NarrativeCard(props: { outcome: AnalysisOutcome | null; loading: boolean; onRetry: () => void }) {
  return <AnalysisCard {...props} payload={props.outcome?.kind === 'ok' ? props.outcome.payload : null} />
}
