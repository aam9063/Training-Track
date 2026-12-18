import { useI18n } from '../../../shared/i18n'
import { linePoints, type ChartPoint } from '../model/streams'

export interface StreamChartProps {
  points: ChartPoint[]
  /** Final stretch to shade (decoupling / HR drift flagged by the analysis), or null. */
  stretch: { km: number; hrChangePct: number } | null
}

const WIDTH = 600
const HEIGHT = 160
const BAND_START = 0.8

function formatSigned(value: number, locale: 'es' | 'en'): string {
  const rounded = Math.round(value)
  const text = new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-GB').format(Math.abs(rounded))
  return `${rounded >= 0 ? '+' : '−'}${text}`
}

/** "Ritmo y frecuencia cardíaca": speed (ink) and heart rate (green) lines, each on its own hidden scale. */
export function StreamChart({ points, stretch }: StreamChartProps) {
  const { t, locale } = useI18n()
  const speed = linePoints(points, 'speed', WIDTH, HEIGHT)
  const hr = linePoints(points, 'hr', WIDTH, HEIGHT)
  if (!speed && !hr) return null
  const km = stretch ? Math.max(1, Math.round(stretch.km)) : 0
  const bandLabel = stretch ? t('activity.chart.band', { km, pct: formatSigned(stretch.hrChangePct, locale) }) : null

  return (
    <section aria-label={t('activity.chart.title')} className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-ink">{t('activity.chart.title')}</h2>
      <div className="relative">
        {bandLabel ? (
          <p className="absolute right-0 top-0 hidden w-1/5 truncate px-2 py-1 text-xs text-ink-soft lg:block" style={{ width: `${(1 - BAND_START) * 100}%` }}>
            {bandLabel}
          </p>
        ) : null}
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={bandLabel ?? t('activity.chart.title')} className="h-40 w-full lg:h-48">
          {stretch ? (
            <rect x={WIDTH * BAND_START} y="0" width={WIDTH * (1 - BAND_START)} height={HEIGHT} className="text-sunken" fill="currentColor" />
          ) : null}
          {[0.25, 0.5, 0.75].map((y) => (
            <line key={y} x1="0" x2={WIDTH} y1={HEIGHT * y} y2={HEIGHT * y} className="text-line" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {speed ? (
            <polyline data-series="pace" points={speed} fill="none" className="text-ink" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : null}
          {hr ? (
            <polyline data-series="hr" points={hr} fill="none" className="text-accent-strong" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : null}
        </svg>
      </div>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-soft">
        {speed ? (
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-ink" />
            {t('activity.chart.pace')}
          </li>
        ) : null}
        {hr ? (
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-accent-strong" />
            <span className="lg:hidden">{t('activity.chart.hrShort')}</span>
            <span className="hidden lg:inline">{t('activity.chart.hr')}</span>
          </li>
        ) : null}
        {stretch ? <li className="lg:hidden">{t('activity.chart.bandLegend', { km })}</li> : null}
      </ul>
    </section>
  )
}
