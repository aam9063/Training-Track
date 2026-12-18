// Deterministic activity metrics (S8: numbers are computed in code; the LLM only explains them).
// Pure module: no I/O, web-standard JS only, so it runs on Deno (Edge Functions) and Node (Vitest).
//
// Definitions (bump METRICS_VERSION whenever one of them changes a value):
//   * Timeline: streams are resampled to 1 Hz by holding each sample until the next one. A gap
//     longer than MAX_SAMPLE_GAP_S between two samples is a pause and adds no seconds, so every
//     "seconds" figure below is moving time. Distance and altitude are interpolated linearly.
//   * HR zones: 5-zone model on % of HR max: Z1 < 60 %, Z2 60-70 %, Z3 70-80 %, Z4 80-90 %,
//     Z5 >= 90 % (lower bound inclusive; Z1 also holds time below 50 % so zones add up to the
//     time with heart rate).
//   * Power zones: Coggan 7 zones on % of FTP: < 55, 55-75, 75-90, 90-105, 105-120, 120-150, >= 150.
//   * Pace zones (running only): speed as % of threshold speed (1000 / threshold pace):
//     Z1 < 78 %, Z2 78-88 %, Z3 88-94 %, Z4 94-101 %, Z5 >= 101 % (Friel run zones, rounded).
//     Seconds slower than MIN_MOVING_SPEED_MPS are not counted.
//   * Aerobic decoupling (Friel Pa:HR / Pw:HR): moving seconds with HR and output are split in two
//     halves by time; efficiency = avg output / avg HR per half;
//     decoupling % = (EF1 - EF2) / EF1 * 100. Output is power when the power stream covers at least
//     half of the HR seconds, otherwise speed. Needs MIN_DECOUPLING_S of data.
//   * HR drift % = (avg HR 2nd half - avg HR 1st half) / avg HR 1st half * 100 (same halves).
//   * Splits: every 1 km (5 km for cycling); last partial split kept when >= MIN_PARTIAL_SPLIT_M.
//   * Halves for negative split: moving time to cover the first half of the distance vs the rest;
//     diff % = (second - first) / first * 100, negative split when diff <= -NEGATIVE_SPLIT_MIN_PCT.
//   * Elevation gain: altitude stream with ELEVATION_HYSTERESIS_M hysteresis; activity value otherwise.
//   * Normalized power: 4th root of the mean of the 4th power of the 30 s rolling average power.
//   * Grade adjusted pace: speed scaled by Minetti's energy cost of running on the local grade
//     (C(i) / C(0), grade over +-GRADE_HALF_WINDOW_S seconds, clamped to +-45 %), averaged.
//   * Training load: power TSS (cycling, FTP + power) -> rTSS via trainingLoadCore (running,
//     threshold pace) -> intervals.icu training_load -> trainingLoadCore duration estimate.

import { calculateIntensityFactor, tssForActivity } from '../trainingLoadCore.js'

export const METRICS_VERSION = 'activity_metrics@2026-12-19.1'

export const MAX_SAMPLE_GAP_S = 30
export const MAX_TIMELINE_S = 48 * 3600
export const MIN_MOVING_SPEED_MPS = 0.5
export const MIN_DECOUPLING_S = 20 * 60
export const MIN_PARTIAL_SPLIT_M = 100
export const ELEVATION_HYSTERESIS_M = 3
export const GRADE_HALF_WINDOW_S = 5
export const DECOUPLING_HIGH_PCT = 5
export const HR_DRIFT_PCT = 5
/** Second half of the distance must be this much (%) faster to count as a negative split. */
export const NEGATIVE_SPLIT_MIN_PCT = 1
/** Output may rise at most this much (%) between halves for an HR rise to count as drift. */
export const HR_DRIFT_MAX_OUTPUT_RISE_PCT = 2

export const HR_ZONE_BOUNDS_PCT = [60, 70, 80, 90] as const
export const POWER_ZONE_BOUNDS_PCT = [55, 75, 90, 105, 120, 150] as const
export const PACE_ZONE_BOUNDS_PCT = [78, 88, 94, 101] as const

// ─── Inputs ─────────────────────────────────────────────────────────────────

type Num = number | string | null | undefined

/** Row of activities_for_ai (only the columns used here). Numeric columns may arrive as strings. */
export interface ActivityInput {
  id: string
  sport: string
  started_at: string
  duration_s?: Num
  distance_m?: Num
  elevation_gain_m?: Num
  avg_hr?: Num
  max_hr?: Num
  avg_power_w?: Num
  avg_speed_mps?: Num
  training_load?: Num
}

/** Row of activity_streams_for_ai (arrays may hold nulls). */
export interface StreamsInput {
  time_s?: readonly (number | null)[] | null
  distance_m?: readonly (number | null)[] | null
  heartrate?: readonly (number | null)[] | null
  power_w?: readonly (number | null)[] | null
  velocity_mps?: readonly (number | null)[] | null
  altitude_m?: readonly (number | null)[] | null
}

export interface AthleteThresholds {
  hrMax: number | null
  ftpW: number | null
  runThresholdPaceSPerKm: number | null
}

// ─── Output ─────────────────────────────────────────────────────────────────

export type MetricFlag =
  | 'no_streams'
  | 'no_heartrate'
  | 'missing_hr_max'
  | 'decoupling_high'
  | 'hr_drift'
  | 'negative_split'

export interface ZoneBand {
  zone: number
  /** Inclusive lower value in `unit` (null = open). */
  min: number | null
  /** Exclusive upper value in `unit` (null = open). */
  max: number | null
  seconds: number
  pct: number
}

export interface ZoneDistribution {
  model: 'hr_max_5' | 'coggan_7' | 'threshold_pace_5'
  unit: 'bpm' | 'W' | 's_per_km'
  reference: number
  total_s: number
  zones: ZoneBand[]
}

export interface DecouplingHalf {
  avg_hr: number
  avg_output: number
  efficiency: number
}

export interface Decoupling {
  basis: 'power' | 'speed'
  output_unit: 'W' | 'm_per_s'
  first_half: DecouplingHalf
  second_half: DecouplingHalf
  decoupling_pct: number
  hr_drift_pct: number
}

export interface Split {
  index: number
  distance_m: number
  duration_s: number
  pace_s_per_km: number | null
  speed_kmh: number | null
  avg_hr: number | null
  avg_power_w: number | null
  elevation_gain_m: number | null
  partial: boolean
}

export interface TrainingLoad {
  value: number | null
  method: 'power_tss' | 'rtss' | 'provider' | 'duration_estimate' | null
  intensity_factor: number | null
  provider_value: number | null
}

export interface ActivityMetrics {
  version: string
  sport: string
  started_at: string
  duration: { elapsed_s: number | null; moving_s: number | null }
  distance_m: number | null
  speed: { avg_kmh: number | null; avg_pace_s_per_km: number | null; gap_s_per_km: number | null }
  heart_rate: { avg_bpm: number | null; max_bpm: number | null }
  power: { avg_w: number | null; max_w: number | null; normalized_w: number | null; variability_index: number | null }
  elevation_gain_m: number | null
  elevation_source: 'streams' | 'activity' | null
  zones: { heart_rate: ZoneDistribution | null; power: ZoneDistribution | null; pace: ZoneDistribution | null }
  decoupling: Decoupling | null
  halves: { first_half_s: number; second_half_s: number; diff_pct: number } | null
  splits: { unit_m: number; items: Split[] }
  training_load: TrainingLoad
  data: { has_streams: boolean; has_heartrate: boolean; has_power: boolean; has_speed: boolean; has_altitude: boolean; has_distance: boolean }
  flags: MetricFlag[]
}

// ─── Helpers ────────────────────────────────────────────────────────────────

export function toNumber(value: Num): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

const round = (value: number, digits = 1): number => {
  const f = 10 ** digits
  return Math.round(value * f) / f
}
const roundOrNull = (value: number | null, digits = 1): number | null => (value === null ? null : round(value, digits))

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

function max(values: readonly number[]): number | null {
  let best: number | null = null
  for (const v of values) if (best === null || v > best) best = v
  return best
}

function present(arr: readonly (number | null)[] | null | undefined): arr is readonly (number | null)[] {
  return Array.isArray(arr) && arr.some((v) => typeof v === 'number' && Number.isFinite(v))
}

function at(arr: readonly (number | null)[] | null | undefined, i: number): number | null {
  const v = arr?.[i]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// ─── Timeline (1 Hz, moving seconds only) ───────────────────────────────────

export interface Second {
  hr: number | null
  power: number | null
  speed: number | null
  dist: number | null
  alt: number | null
}

const lerp = (a: number | null, b: number | null, f: number): number | null =>
  a === null ? null : b === null ? a : a + (b - a) * f

/** Resamples the streams to one record per moving second (see header). */
export function buildTimeline(streams: StreamsInput | null): Second[] {
  if (!streams) return []
  const lengths = [streams.time_s, streams.distance_m, streams.heartrate, streams.power_w, streams.velocity_mps, streams.altitude_m]
    .map((a) => (Array.isArray(a) ? a.length : 0))
  const n = streams.time_s && streams.time_s.length > 0 ? streams.time_s.length : Math.max(...lengths)
  const out: Second[] = []
  for (let i = 0; i + 1 < n && out.length < MAX_TIMELINE_S; i++) {
    const t0 = streams.time_s ? at(streams.time_s, i) : i
    const t1 = streams.time_s ? at(streams.time_s, i + 1) : i + 1
    if (t0 === null || t1 === null) continue
    const dt = Math.round(t1 - t0)
    if (dt <= 0 || dt > MAX_SAMPLE_GAP_S) continue
    const d0 = at(streams.distance_m, i)
    const d1 = at(streams.distance_m, i + 1)
    const a0 = at(streams.altitude_m, i)
    const a1 = at(streams.altitude_m, i + 1)
    let speed = at(streams.velocity_mps, i)
    if (speed === null && !present(streams.velocity_mps) && d0 !== null && d1 !== null) speed = Math.max(0, (d1 - d0) / dt)
    const hr = at(streams.heartrate, i)
    const power = at(streams.power_w, i)
    for (let k = 0; k < dt && out.length < MAX_TIMELINE_S; k++) {
      const f = k / dt
      out.push({ hr: hr !== null && hr > 0 ? hr : null, power, speed, dist: lerp(d0, d1, f), alt: lerp(a0, a1, f) })
    }
  }
  return out
}

// ─── Zones ──────────────────────────────────────────────────────────────────

/** Seconds per zone; `bounds` are the ascending lower bounds of zones 2..n (inclusive). */
export function secondsInZones(values: readonly number[], bounds: readonly number[]): number[] {
  const seconds = new Array<number>(bounds.length + 1).fill(0)
  for (const v of values) {
    let zone = 0
    while (zone < bounds.length && v >= (bounds[zone] ?? Infinity)) zone++
    seconds[zone] = (seconds[zone] ?? 0) + 1
  }
  return seconds
}

function distribution(
  model: ZoneDistribution['model'],
  unit: ZoneDistribution['unit'],
  reference: number,
  seconds: number[],
  ranges: Array<[number | null, number | null]>,
): ZoneDistribution {
  const total = seconds.reduce((a, b) => a + b, 0)
  return {
    model,
    unit,
    reference,
    total_s: total,
    zones: seconds.map((s, i) => ({
      zone: i + 1,
      min: roundOrNull(ranges[i]?.[0] ?? null),
      max: roundOrNull(ranges[i]?.[1] ?? null),
      seconds: s,
      pct: total > 0 ? round((s / total) * 100) : 0,
    })),
  }
}

function ascendingRanges(bounds: readonly number[]): Array<[number | null, number | null]> {
  const uppers: Array<number | null> = [...bounds, null]
  return uppers.map((upper, i): [number | null, number | null] => [i === 0 ? null : (bounds[i - 1] ?? null), upper])
}

export function hrZones(timeline: readonly Second[], hrMax: number | null): ZoneDistribution | null {
  if (!hrMax || hrMax <= 0) return null
  const values = timeline.flatMap((s) => (s.hr === null ? [] : [s.hr]))
  if (values.length === 0) return null
  const bounds = HR_ZONE_BOUNDS_PCT.map((p) => (p / 100) * hrMax)
  return distribution('hr_max_5', 'bpm', hrMax, secondsInZones(values, bounds), ascendingRanges(bounds))
}

export function powerZones(timeline: readonly Second[], ftpW: number | null): ZoneDistribution | null {
  if (!ftpW || ftpW <= 0) return null
  const values = timeline.flatMap((s) => (s.power === null ? [] : [Math.max(0, s.power)]))
  if (values.length === 0) return null
  const bounds = POWER_ZONE_BOUNDS_PCT.map((p) => (p / 100) * ftpW)
  return distribution('coggan_7', 'W', ftpW, secondsInZones(values, bounds), ascendingRanges(bounds))
}

export function paceZones(timeline: readonly Second[], thresholdPaceSPerKm: number | null): ZoneDistribution | null {
  if (!thresholdPaceSPerKm || thresholdPaceSPerKm <= 0) return null
  const values = timeline.flatMap((s) => (s.speed !== null && s.speed >= MIN_MOVING_SPEED_MPS ? [s.speed] : []))
  if (values.length === 0) return null
  const thresholdSpeed = 1000 / thresholdPaceSPerKm
  const speedBounds = PACE_ZONE_BOUNDS_PCT.map((p) => (p / 100) * thresholdSpeed)
  // Zone i spans speeds [lower, upper); as pace that is (1000 / upper, 1000 / lower].
  const ranges = ascendingRanges(speedBounds).map(([lo, hi]): [number | null, number | null] => [
    hi === null ? null : 1000 / hi,
    lo === null ? null : 1000 / lo,
  ])
  return distribution('threshold_pace_5', 's_per_km', thresholdPaceSPerKm, secondsInZones(values, speedBounds), ranges)
}

// ─── Decoupling ─────────────────────────────────────────────────────────────

export function decoupling(timeline: readonly Second[]): Decoupling | null {
  const withHr = timeline.filter((s) => s.hr !== null)
  if (withHr.length < MIN_DECOUPLING_S) return null
  const powerSeconds = withHr.filter((s) => s.power !== null).length
  const basis: Decoupling['basis'] = powerSeconds >= withHr.length / 2 ? 'power' : 'speed'
  const samples = withHr.flatMap((s) => {
    const output = basis === 'power' ? s.power : s.speed !== null && s.speed >= MIN_MOVING_SPEED_MPS ? s.speed : null
    return output === null || s.hr === null ? [] : [{ hr: s.hr, output: Math.max(0, output) }]
  })
  if (samples.length < MIN_DECOUPLING_S) return null
  const mid = Math.floor(samples.length / 2)
  const half = (part: typeof samples): DecouplingHalf | null => {
    const hr = mean(part.map((p) => p.hr))
    const output = mean(part.map((p) => p.output))
    if (hr === null || output === null || hr <= 0 || output <= 0) return null
    return { avg_hr: hr, avg_output: output, efficiency: output / hr }
  }
  const first = half(samples.slice(0, mid))
  const second = half(samples.slice(mid))
  if (!first || !second) return null
  const digits = basis === 'power' ? 1 : 3
  return {
    basis,
    output_unit: basis === 'power' ? 'W' : 'm_per_s',
    first_half: { avg_hr: round(first.avg_hr), avg_output: round(first.avg_output, digits), efficiency: round(first.efficiency, 4) },
    second_half: { avg_hr: round(second.avg_hr), avg_output: round(second.avg_output, digits), efficiency: round(second.efficiency, 4) },
    decoupling_pct: round(((first.efficiency - second.efficiency) / first.efficiency) * 100, 2),
    hr_drift_pct: round(((second.avg_hr - first.avg_hr) / first.avg_hr) * 100, 2),
  }
}

// ─── Elevation, splits, halves ──────────────────────────────────────────────

/** Total climb with hysteresis: rises smaller than `threshold` metres are noise. */
export function elevationGain(altitudes: readonly (number | null)[], threshold = ELEVATION_HYSTERESIS_M): number | null {
  let ref: number | null = null
  let gain = 0
  let seen = 0
  for (const a of altitudes) {
    if (a === null || !Number.isFinite(a)) continue
    seen++
    if (ref === null || a < ref) {
      ref = a
    } else if (a - ref >= threshold) {
      gain += a - ref
      ref = a
    }
  }
  return seen < 2 ? null : gain
}

export function splitUnitFor(sport: string): number {
  return sport === 'cycling' ? 5000 : 1000
}

/**
 * Distance at the end of the last record that has one (its start distance plus one second at its
 * speed, or at the previous second's pace), as index one past that record.
 */
export function timelineEnd(timeline: readonly Second[]): { index: number; dist: number } | null {
  for (let i = timeline.length - 1; i >= 0; i--) {
    const d = timeline[i]?.dist
    if (d === null || d === undefined) continue
    const prev = timeline[i - 1]?.dist ?? null
    const step = timeline[i]?.speed ?? (prev === null ? 0 : Math.max(0, d - prev))
    return { index: i + 1, dist: d + step }
  }
  return null
}

/**
 * Record i covers second [i, i + 1) and carries the distance reached at its start, so a split of
 * records [start, end) covers dist[end] - dist[start] metres in end - start seconds.
 */
export function splits(timeline: readonly Second[], unitM: number): Split[] {
  const firstIndex = timeline.findIndex((s) => s.dist !== null)
  const firstDist = timeline[firstIndex]?.dist
  if (firstIndex < 0 || firstDist === undefined || firstDist === null) return []
  const result: Split[] = []
  let start = firstIndex
  let startDist = firstDist
  const close = (end: number, endDist: number, partial: boolean) => {
    const part = timeline.slice(start, end)
    const distance = endDist - startDist
    const duration = part.length
    const hr = mean(part.flatMap((s) => (s.hr === null ? [] : [s.hr])))
    const power = mean(part.flatMap((s) => (s.power === null ? [] : [Math.max(0, s.power)])))
    const alts = part.map((s) => s.alt)
    result.push({
      index: result.length + 1,
      distance_m: round(distance),
      duration_s: duration,
      pace_s_per_km: distance > 0 ? round((duration / distance) * 1000) : null,
      speed_kmh: duration > 0 ? round((distance / duration) * 3.6) : null,
      avg_hr: roundOrNull(hr),
      avg_power_w: roundOrNull(power),
      elevation_gain_m: roundOrNull(elevationGain(alts)),
      partial,
    })
    start = end
    startDist = endDist
  }
  for (let i = firstIndex + 1; i < timeline.length; i++) {
    const d = timeline[i]?.dist ?? null
    if (d === null) continue
    if (d - startDist >= unitM) close(i, d, false)
  }
  const end = timelineEnd(timeline)
  if (end && end.dist - startDist >= MIN_PARTIAL_SPLIT_M && end.index > start) {
    // A tail within 1 % of the unit (sampling rounding) counts as a full split.
    close(end.index, end.dist, end.dist - startDist < unitM * 0.99)
  }
  return result
}

/** Moving time for the first and the second half of the distance. */
export function distanceHalves(timeline: readonly Second[]): ActivityMetrics['halves'] {
  const firstIndex = timeline.findIndex((s) => s.dist !== null)
  const first = timeline[firstIndex]?.dist ?? null
  const end = timelineEnd(timeline)
  if (first === null || !end || end.dist - first < 1000) return null
  const midpoint = first + (end.dist - first) / 2
  const midIndex = timeline.findIndex((s) => s.dist !== null && s.dist >= midpoint)
  const firstHalf = midIndex - firstIndex
  const secondHalf = end.index - midIndex
  if (midIndex < 0 || firstHalf <= 0 || secondHalf <= 0) return null
  return { first_half_s: firstHalf, second_half_s: secondHalf, diff_pct: round(((secondHalf - firstHalf) / firstHalf) * 100, 2) }
}

// ─── Power and grade ────────────────────────────────────────────────────────

export function normalizedPower(timeline: readonly Second[]): number | null {
  const power = timeline.map((s) => (s.power === null ? 0 : Math.max(0, s.power)))
  if (timeline.filter((s) => s.power !== null).length < 60) return null
  let windowSum = 0
  let sum4 = 0
  let count = 0
  for (let i = 0; i < power.length; i++) {
    windowSum += power[i] ?? 0
    if (i >= 30) windowSum -= power[i - 30] ?? 0
    if (i >= 29) {
      sum4 += (windowSum / 30) ** 4
      count++
    }
  }
  return count > 0 ? (sum4 / count) ** 0.25 : null
}

/** Minetti et al. (2002) energy cost of running, J/kg/m, for grade `i` (rise/run). */
export function minettiCost(i: number): number {
  return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6
}

export function gradeAdjustedPace(timeline: readonly Second[]): number | null {
  const graded: number[] = []
  for (let t = 0; t < timeline.length; t++) {
    const s = timeline[t]
    if (!s || s.speed === null || s.speed < MIN_MOVING_SPEED_MPS) continue
    const a = timeline[Math.max(0, t - GRADE_HALF_WINDOW_S)]
    const b = timeline[Math.min(timeline.length - 1, t + GRADE_HALF_WINDOW_S)]
    let grade = 0
    if (a && b && a.alt !== null && b.alt !== null && a.dist !== null && b.dist !== null && b.dist - a.dist >= 5) {
      grade = Math.max(-0.45, Math.min(0.45, (b.alt - a.alt) / (b.dist - a.dist)))
    }
    graded.push(s.speed * (minettiCost(grade) / minettiCost(0)))
  }
  if (!timeline.some((s) => s.alt !== null)) return null
  const avg = mean(graded)
  return avg === null || avg <= 0 ? null : 1000 / avg
}

// ─── Training load ──────────────────────────────────────────────────────────

export function trainingLoad(input: {
  sport: string
  movingS: number | null
  distanceM: number | null
  normalizedW: number | null
  thresholds: AthleteThresholds
  providerLoad: number | null
}): TrainingLoad {
  const { sport, movingS, distanceM, normalizedW, thresholds, providerLoad } = input
  const base = { provider_value: providerLoad }
  if (sport === 'cycling' && movingS && normalizedW && thresholds.ftpW) {
    const intensity = normalizedW / thresholds.ftpW
    const tss = ((movingS * normalizedW * intensity) / (thresholds.ftpW * 3600)) * 100
    return { ...base, value: Math.round(tss), method: 'power_tss', intensity_factor: round(intensity, 2) }
  }
  if (sport === 'running' && movingS && distanceM && distanceM > 0 && thresholds.runThresholdPaceSPerKm) {
    const value = tssForActivity({ moving_time: movingS, distance: distanceM }, { lactate_threshold_pace: thresholds.runThresholdPaceSPerKm })
    const pace = (movingS / distanceM) * 1000
    return { ...base, value, method: 'rtss', intensity_factor: calculateIntensityFactor(pace, thresholds.runThresholdPaceSPerKm) }
  }
  if (providerLoad !== null) return { ...base, value: providerLoad, method: 'provider', intensity_factor: null }
  if (movingS && distanceM && distanceM > 0) {
    return { ...base, value: tssForActivity({ moving_time: movingS, distance: distanceM }, {}), method: 'duration_estimate', intensity_factor: null }
  }
  return { ...base, value: null, method: null, intensity_factor: null }
}

// ─── Entry point ────────────────────────────────────────────────────────────

export function computeActivityMetrics(
  activity: ActivityInput,
  streams: StreamsInput | null,
  thresholds: AthleteThresholds,
): ActivityMetrics {
  const timeline = buildTimeline(streams)
  const hasStreams = timeline.length > 0
  const data = {
    has_streams: hasStreams,
    has_heartrate: timeline.some((s) => s.hr !== null),
    has_power: timeline.some((s) => s.power !== null),
    has_speed: timeline.some((s) => s.speed !== null),
    has_altitude: timeline.some((s) => s.alt !== null),
    has_distance: timeline.some((s) => s.dist !== null),
  }

  const timeStream = streams?.time_s?.filter((t): t is number => typeof t === 'number' && Number.isFinite(t)) ?? []
  const streamSpan = timeStream.length > 1 ? (timeStream[timeStream.length - 1] ?? 0) - (timeStream[0] ?? 0) : null
  const elapsedS = toNumber(activity.duration_s) ?? streamSpan
  const movingS = hasStreams ? timeline.length : toNumber(activity.duration_s)

  const dists = timeline.flatMap((s) => (s.dist === null ? [] : [s.dist]))
  const streamDistance = dists.length > 1 ? (dists[dists.length - 1] ?? 0) - (dists[0] ?? 0) : null
  const distanceM = toNumber(activity.distance_m) ?? streamDistance

  const hrValues = timeline.flatMap((s) => (s.hr === null ? [] : [s.hr]))
  const avgHr = data.has_heartrate ? mean(hrValues) : toNumber(activity.avg_hr)
  const maxHr = data.has_heartrate ? max(hrValues) : toNumber(activity.max_hr)

  const powerValues = timeline.flatMap((s) => (s.power === null ? [] : [Math.max(0, s.power)]))
  const avgPower = data.has_power ? mean(powerValues) : toNumber(activity.avg_power_w)
  const maxPower = data.has_power ? max(powerValues) : null
  const np = normalizedPower(timeline)

  const avgSpeed = distanceM && movingS ? distanceM / movingS : toNumber(activity.avg_speed_mps)
  const isFoot = activity.sport === 'running' || activity.sport === 'walking' || activity.sport === 'hiking'
  const gap = isFoot && data.has_speed ? gradeAdjustedPace(timeline) : null

  const streamGain = present(streams?.altitude_m) ? elevationGain(streams?.altitude_m ?? []) : null
  const activityGain = toNumber(activity.elevation_gain_m)

  const hasHeartRate = data.has_heartrate || avgHr !== null
  const zones = {
    heart_rate: hrZones(timeline, thresholds.hrMax),
    power: powerZones(timeline, thresholds.ftpW),
    pace: activity.sport === 'running' ? paceZones(timeline, thresholds.runThresholdPaceSPerKm) : null,
  }
  const dec = decoupling(timeline)
  const halves = distanceHalves(timeline)
  const unit = splitUnitFor(activity.sport)

  const flags: MetricFlag[] = []
  if (!hasStreams) flags.push('no_streams')
  if (!hasHeartRate) flags.push('no_heartrate')
  if (hasHeartRate && !thresholds.hrMax) flags.push('missing_hr_max')
  if (dec && dec.decoupling_pct > DECOUPLING_HIGH_PCT) flags.push('decoupling_high')
  if (dec && dec.hr_drift_pct > HR_DRIFT_PCT) {
    const outputRise = ((dec.second_half.avg_output - dec.first_half.avg_output) / dec.first_half.avg_output) * 100
    if (outputRise <= HR_DRIFT_MAX_OUTPUT_RISE_PCT) flags.push('hr_drift')
  }
  if (halves && halves.diff_pct <= -NEGATIVE_SPLIT_MIN_PCT) flags.push('negative_split')

  return {
    version: METRICS_VERSION,
    sport: activity.sport,
    started_at: activity.started_at,
    duration: { elapsed_s: roundOrNull(elapsedS, 0), moving_s: roundOrNull(movingS, 0) },
    distance_m: roundOrNull(distanceM),
    speed: {
      avg_kmh: avgSpeed ? round(avgSpeed * 3.6) : null,
      avg_pace_s_per_km: avgSpeed ? round(1000 / avgSpeed) : null,
      gap_s_per_km: roundOrNull(gap),
    },
    heart_rate: { avg_bpm: roundOrNull(avgHr), max_bpm: roundOrNull(maxHr, 0) },
    power: {
      avg_w: roundOrNull(avgPower),
      max_w: roundOrNull(maxPower, 0),
      normalized_w: roundOrNull(np),
      variability_index: np && avgPower ? round(np / avgPower, 2) : null,
    },
    elevation_gain_m: roundOrNull(streamGain ?? activityGain),
    elevation_source: streamGain !== null ? 'streams' : activityGain !== null ? 'activity' : null,
    zones,
    decoupling: dec,
    halves,
    splits: { unit_m: unit, items: splits(timeline, unit) },
    training_load: trainingLoad({
      sport: activity.sport,
      movingS,
      distanceM,
      normalizedW: np,
      thresholds,
      providerLoad: toNumber(activity.training_load),
    }),
    data,
    flags,
  }
}
