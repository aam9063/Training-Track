import { Suspense, lazy, useMemo } from 'react'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { decodePolyline, routePath } from '../model/route'

const ActivityMap = lazy(() => import('./ActivityMap'))

export interface RouteCardProps {
  polyline: string | null
  /** Mapbox is used when a token is configured; otherwise the route is drawn as a line. */
  mapboxEnabled: boolean
  className?: string
}

const WIDTH = 600
const HEIGHT = 300
const DECORATIVE = 'M70 250 C 130 140, 170 110, 230 120 S 320 170, 370 140 S 450 60, 500 110 S 560 190, 520 70'

/** Mint route card: the Mapbox map, or the decoded route (or a decorative line) drawn in SVG. */
export function RouteCard({ polyline, mapboxEnabled, className }: RouteCardProps) {
  const { t } = useI18n()
  const path = useMemo(() => (polyline ? routePath(decodePolyline(polyline), WIDTH, HEIGHT, 40) : null), [polyline])

  if (polyline && mapboxEnabled) {
    return (
      <div className={cx('overflow-hidden rounded-panel bg-accent-surface', className)}>
        <Suspense fallback={<div className="h-64 lg:h-96" />}>
          <ActivityMap polyline={polyline} title={t('activity.mapTitle')} />
        </Suspense>
      </div>
    )
  }

  const d = path?.d ?? DECORATIVE
  const start = path?.start ?? [70, 250]
  const end = path?.end ?? [520, 70]
  return (
    <figure
      aria-label={path ? t('activity.mapTitle') : t('activity.mapUnavailable')}
      data-route={path ? 'decoded' : 'decorative'}
      className={cx('overflow-hidden rounded-panel bg-accent-surface', className)}
    >
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true" className="h-64 w-full lg:h-96">
        <g className="text-line-strong" stroke="currentColor" fill="none" strokeWidth="1" opacity="0.6">
          <path d="M0 90 C 150 60, 300 120, 600 80" />
          <path d="M0 200 C 200 170, 380 230, 600 190" />
          <path d="M130 0 C 110 120, 150 200, 140 300" />
          <path d="M440 0 C 460 100, 420 220, 450 300" />
        </g>
        <path d={d} fill="none" className="text-accent-strong" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={start[0]} cy={start[1]} r="9" className="text-forest" fill="currentColor" />
        <circle cx={end[0]} cy={end[1]} r="9" className="text-forest" fill="none" stroke="currentColor" strokeWidth="4" />
      </svg>
    </figure>
  )
}
