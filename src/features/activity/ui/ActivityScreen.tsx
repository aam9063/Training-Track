import { useEffect, useMemo, useState } from 'react'
import { FiChevronLeft, FiMessageSquare } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n, type Locale, type MessageKey } from '../../../shared/i18n'
import { ErrorState, cx } from '../../../shared/ui'
import type { ActivityClient, ActivityDetail, AnalysisOutcome, AnalysisPayload, StreamSeries } from '../api/activityClient'
import { formatClock, type ActivityMetricsView, type NarrativeView, type Split, type ZoneDistribution } from '../model/metrics'
import { downsample, finalStretch, visibleSplits } from '../model/streams'
import { useActivity } from '../model/useActivity'
import { RouteCard } from './RouteCard'
import { StreamChart } from './StreamChart'

export interface ActivityScreenProps {
  client: ActivityClient | null
  athleteId: string | null
  activityId: string | null
  /** Defaults to whether a Mapbox token is configured. */
  mapboxEnabled?: boolean
}

const DRIFT_FLAGS = new Set(['decoupling_high', 'hr_drift'])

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

/** Zone shades from light to dark (Z1 → Z5). */
const ZONE_TONES = ['bg-accent-surface', 'bg-accent/50', 'bg-accent', 'bg-accent-strong', 'bg-forest'] as const

function tag(locale: Locale): string {
  return locale === 'es' ? 'es-ES' : 'en-GB'
}

function decimal(value: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(value)
}

function paceText(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

const outlineLink = cx(
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-line-strong bg-paper px-5 text-base font-semibold text-ink transition-colors hover:bg-sunken',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
)

function Metric({ label, value, unit }: { label: string; value: string | null; unit?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="num text-2xl font-bold text-ink lg:text-3xl">
        {value ?? '—'}
        {value && unit ? <span className="ml-0.5 text-sm font-semibold text-ink-soft">{unit}</span> : null}
      </dd>
    </div>
  )
}

function MetricsStrip({ activity, metrics }: { activity: ActivityDetail; metrics: ActivityMetricsView | null }) {
  const { t, locale } = useI18n()
  const cycling = activity.sport === 'cycling'
  const distanceM = metrics?.distanceM ?? activity.distanceM
  const durationS = metrics?.durationMovingS ?? activity.durationS
  const pace = metrics?.avgPaceSPerKm ?? activity.avgPaceSPerKm
  const speedKmh = durationS && distanceM ? distanceM / 1000 / (durationS / 3600) : null
  const hr = metrics?.avgHr ?? activity.avgHr
  const elevation = metrics?.elevationGainM ?? activity.elevationGainM
  return (
    <dl aria-label={t('activity.metricsTitle')} className="grid grid-cols-3 gap-x-4 gap-y-5 border-y border-line py-5 lg:grid-cols-6 lg:border-t-2 lg:border-t-ink">
      <Metric label={t('activity.distance')} value={distanceM !== null ? decimal(distanceM / 1000, locale) : null} unit="km" />
      <Metric label={t('activity.time')} value={durationS !== null ? formatClock(durationS) : null} />
      {cycling ? (
        <Metric label={t('activity.speed')} value={speedKmh !== null ? decimal(speedKmh, locale) : null} unit="km/h" />
      ) : (
        <Metric label={t('activity.paceShort')} value={pace !== null && pace > 0 ? paceText(pace) : null} unit="/km" />
      )}
      <Metric label={t('activity.avgHr')} value={hr !== null ? String(Math.round(hr)) : null} unit={t('activity.bpmUnit')} />
      <Metric label={t('activity.elevationShort')} value={elevation !== null ? String(Math.round(elevation)) : null} unit="m" />
      <Metric label={t('activity.cadence')} value={activity.cadence !== null ? String(Math.round(activity.cadence)) : null} unit={cycling ? 'rpm' : t('activity.bpmUnit')} />
    </dl>
  )
}

function ReadoutBlocks({ narrative }: { narrative: NarrativeView }) {
  const { t } = useI18n()
  const change = [narrative.nextStep, ...narrative.cautions].filter((item): item is string => Boolean(item))
  const blocks: Array<[string, string[]]> = [
    [t('activity.readout.what'), [narrative.summary]],
    [t('activity.readout.meaning'), narrative.highlights],
    [t('activity.readout.change'), change],
  ]
  return (
    <div className="flex flex-col gap-5">
      {blocks
        .filter(([, items]) => items.length > 0)
        .map(([title, items]) => (
          <div key={title} className="flex flex-col gap-1.5">
            <h3 className="text-sm font-bold text-accent-strong">{title}</h3>
            {items.map((item) => (
              <p key={item} className="text-base leading-relaxed text-ink lg:text-lg">
                {item}
              </p>
            ))}
          </div>
        ))}
    </div>
  )
}

function PayloadBody({ payload, onRetry }: { payload: AnalysisPayload; onRetry: () => void }) {
  const { t } = useI18n()
  if (payload.narrative) return <ReadoutBlocks narrative={payload.narrative} />
  return (
    <div className="flex flex-col items-start gap-3">
      {!payload.metrics ? (
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold text-ink">{t('activity.noDataTitle')}</p>
          <p className="text-base text-ink-soft">{t('activity.noDataDescription')}</p>
        </div>
      ) : (
        <p className="text-base text-ink-soft">{t('activity.analysisUnavailable')}</p>
      )}
      {payload.narrativeError ? <RetryButton onRetry={onRetry} /> : null}
    </div>
  )
}

function RetryButton({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <button type="button" onClick={onRetry} className={cx(outlineLink, 'min-h-11 text-sm')}>
      {t('activity.retry')}
    </button>
  )
}

function Readout({ outcome, loading, onRetry }: { outcome: AnalysisOutcome | null; loading: boolean; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <section aria-label={t('activity.analysisTitle')} className="flex flex-col gap-5 rounded-panel bg-paper p-6 shadow-scene lg:bg-accent-surface lg:p-8 lg:shadow-none">
      <h2 className="text-xl font-bold text-ink">{t('activity.analysisTitle')}</h2>
      {loading ? (
        <div aria-busy="true" aria-label={t('activity.analysisLoading')} className="flex flex-col gap-3">
          <div className="h-4 w-24 animate-pulse rounded-control bg-sunken" />
          <div className="h-16 animate-pulse rounded-control bg-sunken" />
          <div className="h-4 w-28 animate-pulse rounded-control bg-sunken" />
          <div className="h-12 animate-pulse rounded-control bg-sunken" />
        </div>
      ) : outcome === null ? (
        <p className="text-base text-ink-soft">{t('activity.analysisUnavailable')}</p>
      ) : outcome.kind === 'not_eligible' ? (
        <div className="flex flex-col gap-1">
          <p className="text-base font-semibold text-ink">{t('activity.notEligibleTitle')}</p>
          <p className="text-base text-ink-soft">{t('activity.notEligibleDescription')}</p>
        </div>
      ) : outcome.kind === 'quota_exceeded' ? (
        <p className="text-base text-ink-soft">{t('activity.quotaExceeded')}</p>
      ) : outcome.kind === 'error' ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-base text-ink-soft">{t('activity.analysisUnavailable')}</p>
          <RetryButton onRetry={onRetry} />
        </div>
      ) : (
        <PayloadBody payload={outcome.payload} onRetry={onRetry} />
      )}
      {outcome?.kind === 'ok' && outcome.payload.narrative ? (
        <p className="text-sm text-ink-soft">
          <span className="lg:hidden">{t('activity.readout.footnoteShort')}</span>
          <span className="hidden lg:inline">{t('activity.readout.footnote')}</span>
        </p>
      ) : null}
    </section>
  )
}

function ZonesBar({ distribution }: { distribution: ZoneDistribution }) {
  const { t, locale } = useI18n()
  const zones = [...distribution.zones].sort((a, b) => a.zone - b.zone)
  return (
    <section aria-label={t('activity.zonesHrTitle')} className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-ink">
        <span className="lg:hidden">{t('activity.zonesTitle')}</span>
        <span className="hidden lg:inline">{t('activity.zonesHrTitle')}</span>
      </h2>
      <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-sunken" aria-hidden>
        {zones.map((band, index) => (
          <span key={band.zone} data-zone={band.zone} className={cx('h-full', ZONE_TONES[Math.min(index, ZONE_TONES.length - 1)])} style={{ width: `${Math.max(0, band.pct)}%` }} />
        ))}
      </div>
      <ul className="grid grid-cols-5 gap-1 text-xs text-ink-soft lg:text-sm">
        {zones.map((band) => (
          <li key={band.zone} className="num">
            {t('activity.zonePct', { zone: band.zone, pct: decimal(band.pct, locale, 0) })}
          </li>
        ))}
      </ul>
    </section>
  )
}

function SplitsTable({ splits, cycling }: { splits: Split[]; cycling: boolean }) {
  const { t, locale } = useI18n()
  const rows = visibleSplits(splits)
  const speeds = rows.map((s) => (s.duration_s > 0 ? s.distance_m / s.duration_s : 0)).filter((v) => v > 0)
  const fastest = Math.max(...speeds, 0)
  const slowest = Math.min(...speeds, fastest)
  let cumulative = 0
  const kmOf = new Map<number, string>()
  for (const split of splits) {
    cumulative += split.distance_m
    kmOf.set(split.index, split.partial ? decimal(cumulative / 1000, locale) : String(split.index))
  }
  const lastTwo = new Set(rows.slice(-2).map((s) => s.index))

  return (
    <section aria-label={t('activity.splitsTitle')} className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-ink">{t('activity.splitsTitle')}</h2>
      <table className="w-full text-left text-sm lg:text-base">
        <thead>
          <tr className="border-b border-ink text-sm text-ink-soft">
            <th scope="col" className="w-16 py-2 font-normal">{t('activity.splitKm')}</th>
            <th scope="col" className="py-2 font-normal">{cycling ? t('activity.speed') : t('activity.splitPace')}</th>
            <th scope="col" className="w-20 py-2 font-normal lg:w-32">{t('activity.splitHr')}</th>
            <th scope="col" className="w-20 py-2 font-normal lg:w-32">
              <span className="lg:hidden">{t('activity.splitElevationShort')}</span>
              <span className="hidden lg:inline">{t('activity.splitElevation')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((split) => {
            const speed = split.duration_s > 0 ? split.distance_m / split.duration_s : 0
            const share = fastest > slowest ? 0.45 + (0.55 * (speed - slowest)) / (fastest - slowest) : 0.8
            const emphasis = lastTwo.has(split.index)
            const value = cycling
              ? split.speed_kmh !== null
                ? `${decimal(split.speed_kmh, locale)} km/h`
                : '—'
              : split.pace_s_per_km !== null
                ? paceText(split.pace_s_per_km)
                : '—'
            return (
              <tr key={split.index} data-emphasis={emphasis || undefined} className={cx('num border-b border-line', emphasis ? 'font-bold text-accent-strong lg:text-ink' : 'text-ink')}>
                <td className="py-3">{kmOf.get(split.index) ?? split.index}</td>
                <td className="py-3">
                  <span className="flex items-center gap-3">
                    <span aria-hidden className="hidden h-1.5 w-28 lg:block">
                      <span className={cx('block h-full rounded-full', emphasis ? 'bg-forest' : 'bg-accent/60')} style={{ width: `${Math.round(share * 100)}%` }} />
                    </span>
                    {value}
                  </span>
                </td>
                <td className="py-3">{split.avg_hr !== null ? Math.round(split.avg_hr) : '—'}</td>
                <td className="py-3">{split.elevation_gain_m !== null ? `+${Math.round(split.elevation_gain_m)} m` : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function RpePicker({ value, saving, error, onPick }: { value: number | null; saving: boolean; error: boolean; onPick: (rpe: number) => void }) {
  const { t } = useI18n()
  return (
    <section aria-label={t('activity.rpe.title')} className="flex flex-col gap-3">
      <h2 className="text-lg font-bold text-ink">{t('activity.rpe.title')}</h2>
      <div role="group" aria-label={t('activity.rpe.title')} aria-busy={saving || undefined} className="grid grid-cols-5 gap-2 sm:flex sm:flex-wrap">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((rpe) => (
          <button
            key={rpe}
            type="button"
            aria-pressed={value === rpe}
            onClick={() => onPick(rpe)}
            className={cx(
              'num flex h-14 items-center justify-center rounded-control text-lg font-semibold transition-colors sm:w-14',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              value === rpe ? 'bg-forest text-on-accent' : 'border border-line bg-paper text-ink hover:bg-sunken',
            )}
          >
            {rpe}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-soft">{t('activity.rpe.hint')}</p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {t('activity.rpe.failed')}
        </p>
      ) : null}
    </section>
  )
}

export function ActivityScreen({ client, athleteId, activityId, mapboxEnabled }: ActivityScreenProps) {
  const { t, locale } = useI18n()
  const { state, reload, retryAnalysis } = useActivity(client, athleteId, activityId)
  const [streams, setStreams] = useState<{ key: string; series: StreamSeries | null } | null>(null)
  const [rpe, setRpe] = useState<{ key: string; value: number | null; saving: boolean; error: boolean } | null>(null)
  const mapbox = mapboxEnabled ?? Boolean(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN)

  const activity = state.activity
  const loadedId = state.status === 'ready' && activity ? activity.id : null
  const streamKey = `${athleteId ?? ''}:${loadedId ?? ''}`

  useEffect(() => {
    if (!client?.fetchStreams || !athleteId || !loadedId) return
    let cancelled = false
    client
      .fetchStreams(athleteId, loadedId)
      .catch(() => null)
      .then((series) => {
        if (!cancelled) setStreams({ key: streamKey, series })
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId, loadedId, streamKey])

  const points = useMemo(() => (streams && streams.key === streamKey && streams.series ? downsample(streams.series) : []), [streams, streamKey])

  const backLink = (
    <Link
      to="/athlete/calendar"
      aria-label={t('activity.back')}
      className={cx(
        'inline-flex items-center gap-1.5 self-start text-base font-semibold text-accent-strong',
        'max-lg:min-h-11 max-lg:rounded-full max-lg:bg-paper max-lg:px-4 max-lg:shadow-scene',
        'hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      )}
    >
      <FiChevronLeft className="size-5 lg:hidden" aria-hidden />
      <span className="lg:hidden">{t('activity.backShort')}</span>
      <span className="hidden lg:inline">{t('activity.back')}</span>
    </Link>
  )

  if (state.status === 'loading') {
    return (
      <div className="flex flex-col gap-6 lg:rounded-panel lg:bg-paper lg:p-10 lg:shadow-scene">
        {backLink}
        <div aria-busy="true" aria-label={t('activity.loading')} className="flex flex-col gap-4">
          <div className="h-12 w-72 animate-pulse rounded-control bg-sunken" />
          <div className="h-16 animate-pulse rounded-control bg-sunken" />
          <div className="h-64 animate-pulse rounded-panel bg-sunken" />
        </div>
      </div>
    )
  }

  if (state.status === 'error' || state.status === 'not_found' || !activity) {
    return (
      <div className="flex flex-col gap-6 lg:rounded-panel lg:bg-paper lg:p-10 lg:shadow-scene">
        {backLink}
        <ErrorState title={t('activity.errorTitle')} description={state.error ?? undefined} onRetry={reload} retryLabel={t('activity.retry')} />
      </div>
    )
  }

  const started = new Date(activity.startedAt)
  const validDate = !Number.isNaN(started.getTime())
  const subtitle = [
    validDate
      ? capitalize(
          `${started.toLocaleDateString(tag(locale), { weekday: 'long' })} ${started.toLocaleDateString(tag(locale), { day: 'numeric', month: 'long' })}`,
        )
      : null,
    validDate ? started.toLocaleTimeString(tag(locale), { hour: 'numeric', minute: '2-digit' }) : null,
    activity.source === 'strava_display' ? t('activity.viaStrava') : t('activity.viaIntervals'),
  ]
    .filter(Boolean)
    .join(' · ')
  const metrics = state.analysis?.kind === 'ok' ? state.analysis.payload.metrics : null
  const title = activity.name || t(SPORT_KEYS[activity.sport] ?? 'chat.sport.other')
  const drift = metrics ? metrics.flags.some((flag) => DRIFT_FLAGS.has(flag)) : false
  const stretch = drift ? finalStretch(points) : null
  const askHref = `/athlete/chat?activity=${encodeURIComponent(activity.id)}`
  const currentRpe = rpe && rpe.key === activity.id ? rpe : { key: activity.id, value: activity.rpe, saving: false, error: false }

  const pickRpe = (value: number) => {
    if (!client?.saveRpe || !athleteId || currentRpe.saving) return
    const previous = currentRpe.value
    setRpe({ key: activity.id, value, saving: true, error: false })
    client
      .saveRpe(athleteId, activity.id, value)
      .then(() => setRpe({ key: activity.id, value, saving: false, error: false }))
      .catch(() => setRpe({ key: activity.id, value: previous, saving: false, error: true }))
  }

  return (
    <div className="flex flex-col gap-8 pb-28 lg:rounded-panel lg:bg-paper lg:p-10 lg:pb-10 lg:shadow-scene">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          {backLink}
          <h1 className="text-4xl font-extrabold tracking-tight text-ink lg:text-5xl">{title}</h1>
          <p className="text-base text-ink-soft lg:text-lg">{subtitle}</p>
        </div>
        <Link to={askHref} className={cx(outlineLink, 'hidden shrink-0 lg:inline-flex')}>
          {t('activity.ask')}
        </Link>
      </header>

      <MetricsStrip activity={activity} metrics={metrics} />

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-10">
          <RouteCard polyline={activity.polyline} mapboxEnabled={mapbox} />
          {points.length > 1 ? <StreamChart points={points} stretch={stretch} /> : null}
          {metrics?.splits && metrics.splits.items.length > 0 ? <SplitsTable splits={metrics.splits.items} cycling={activity.sport === 'cycling'} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Readout outcome={state.analysis} loading={state.analysisLoading} onRetry={retryAnalysis} />
          {metrics?.zones.heart_rate ? <ZonesBar distribution={metrics.zones.heart_rate} /> : null}
          {client?.saveRpe ? (
            <div className="border-t border-line pt-6">
              <RpePicker value={currentRpe.value} saving={currentRpe.saving} error={currentRpe.error} onPick={pickRpe} />
            </div>
          ) : null}
        </div>
      </div>

      <Link
        to={askHref}
        className={cx(
          'fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-30 flex min-h-14 items-center justify-center gap-2 rounded-full bg-accent-strong px-6 text-base font-semibold text-on-accent shadow-overlay lg:hidden',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
      >
        <FiMessageSquare className="size-5" aria-hidden />
        {t('activity.ask')}
      </Link>
    </div>
  )
}
