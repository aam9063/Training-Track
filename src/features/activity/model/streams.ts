// Pure helpers for the pace/HR chart and the splits table: downsampling, the polyline geometry of
// each series and the heart-rate change over the final stretch.

import type { StreamSeries } from '../api/activityClient'
import type { Split } from './metrics'

export interface ChartPoint {
  x: number
  speed: number | null
  hr: number | null
}

const finite = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value)

function mean(values: number[]): number | null {
  const ok = values.filter((v) => finite(v) && v > 0)
  return ok.length > 0 ? ok.reduce((a, b) => a + b, 0) / ok.length : null
}

/** Averages the streams into at most `buckets` points along distance (or time when distance is missing). */
export function downsample(series: StreamSeries, buckets = 200): ChartPoint[] {
  const length = Math.max(series.velocityMps.length, series.heartrate.length)
  if (length < 2) return []
  const axis = series.distanceM.length === length && series.distanceM.some((d) => finite(d) && d > 0) ? series.distanceM : series.timeS
  const size = Math.max(1, Math.ceil(length / buckets))
  const points: ChartPoint[] = []
  for (let start = 0; start < length; start += size) {
    const end = Math.min(length, start + size)
    const xs = axis.slice(start, end).filter(finite)
    const x = xs.length > 0 ? xs[xs.length - 1] ?? start : end
    points.push({ x, speed: mean(series.velocityMps.slice(start, end)), hr: mean(series.heartrate.slice(start, end)) })
  }
  return points
}

/** SVG polyline `points` for one series scaled into the box; values outside the 2–98 % band are clamped. */
export function linePoints(points: readonly ChartPoint[], key: 'speed' | 'hr', width: number, height: number, pad = 0.12): string {
  const values = points.map((p) => p[key]).filter((v): v is number => v !== null)
  if (values.length < 2 || points.length < 2) return ''
  const sorted = [...values].sort((a, b) => a - b)
  const lo = sorted[Math.floor(sorted.length * 0.02)] ?? sorted[0] ?? 0
  const hi = sorted[Math.ceil(sorted.length * 0.98) - 1] ?? sorted[sorted.length - 1] ?? 1
  const span = hi - lo || 1
  const first = points[0]?.x ?? 0
  const last = points[points.length - 1]?.x ?? 1
  const xSpan = last - first || 1
  return points
    .filter((p) => p[key] !== null)
    .map((p) => {
      const value = Math.min(hi, Math.max(lo, p[key] ?? lo))
      const x = ((p.x - first) / xSpan) * width
      const y = height - (pad + ((value - lo) / span) * (1 - 2 * pad)) * height
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

/** Heart-rate change of the final `share` of the activity against the rest, and the distance it covers. */
export function finalStretch(points: readonly ChartPoint[], share = 0.2): { km: number; hrChangePct: number } | null {
  if (points.length < 5) return null
  const split = Math.floor(points.length * (1 - share))
  const before = mean(points.slice(0, split).map((p) => p.hr ?? Number.NaN))
  const after = mean(points.slice(split).map((p) => p.hr ?? Number.NaN))
  if (before === null || after === null) return null
  const first = points[split]?.x ?? 0
  const last = points[points.length - 1]?.x ?? 0
  return { km: Math.max(0, (last - first) / 1000), hrChangePct: ((after - before) / before) * 100 }
}

/** Splits shown in the table: the first, every 5th and the last two. */
export function visibleSplits(items: readonly Split[]): Split[] {
  const last = items.length - 1
  return items.filter((split, index) => index === 0 || split.index % 5 === 0 || index >= last - 1)
}
