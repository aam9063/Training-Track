// View-model of the deterministic metrics computed by the backend (T12 metrics.ts) and the
// formatting helpers the activity screen uses. The JSON comes from `analyses.metrics`, so it is
// parsed defensively: a missing or odd field just hides that metric, never crashes the screen.

export interface ZoneBand {
  zone: number
  min: number | null
  max: number | null
  seconds: number
  pct: number
}

export interface ZoneDistribution {
  model: string
  unit: string
  reference: number
  total_s: number
  zones: ZoneBand[]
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

export interface ActivityMetricsView {
  durationMovingS: number | null
  distanceM: number | null
  avgHr: number | null
  maxHr: number | null
  avgPowerW: number | null
  normalizedPowerW: number | null
  avgPaceSPerKm: number | null
  gapSPerKm: number | null
  elevationGainM: number | null
  trainingLoad: number | null
  trainingLoadMethod: string | null
  zones: { heart_rate: ZoneDistribution | null; power: ZoneDistribution | null; pace: ZoneDistribution | null }
  splits: { unit_m: number; items: Split[] } | null
  flags: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function toZoneBand(value: unknown): ZoneBand | null {
  if (!isRecord(value)) return null
  const zone = num(value.zone)
  const seconds = num(value.seconds)
  const pct = num(value.pct)
  if (zone === null || seconds === null || pct === null) return null
  return { zone, min: num(value.min), max: num(value.max), seconds, pct }
}

function toZones(value: unknown): ZoneDistribution | null {
  if (!isRecord(value) || !Array.isArray(value.zones)) return null
  const zones = value.zones.map(toZoneBand).filter((band): band is ZoneBand => band !== null)
  const total = num(value.total_s)
  if (zones.length === 0 || total === null) return null
  return {
    model: str(value.model) ?? '',
    unit: str(value.unit) ?? '',
    reference: num(value.reference) ?? 0,
    total_s: total,
    zones,
  }
}

function toSplit(value: unknown): Split | null {
  if (!isRecord(value)) return null
  const index = num(value.index)
  const distance = num(value.distance_m)
  const duration = num(value.duration_s)
  if (index === null || distance === null || duration === null) return null
  return {
    index,
    distance_m: distance,
    duration_s: duration,
    pace_s_per_km: num(value.pace_s_per_km),
    speed_kmh: num(value.speed_kmh),
    avg_hr: num(value.avg_hr),
    avg_power_w: num(value.avg_power_w),
    elevation_gain_m: num(value.elevation_gain_m),
    partial: value.partial === true,
  }
}

export function parseMetrics(raw: unknown): ActivityMetricsView | null {
  if (!isRecord(raw)) return null
  const duration = isRecord(raw.duration) ? raw.duration : {}
  const heartRate = isRecord(raw.heart_rate) ? raw.heart_rate : {}
  const power = isRecord(raw.power) ? raw.power : {}
  const speed = isRecord(raw.speed) ? raw.speed : {}
  const load = isRecord(raw.training_load) ? raw.training_load : {}
  const zonesRaw = isRecord(raw.zones) ? raw.zones : {}
  const splitsRaw = isRecord(raw.splits) ? raw.splits : null
  const itemsRaw = splitsRaw && Array.isArray(splitsRaw.items) ? splitsRaw.items : []
  const splits =
    splitsRaw && itemsRaw.length > 0
      ? {
          unit_m: num(splitsRaw.unit_m) ?? 1000,
          items: itemsRaw.map(toSplit).filter((split): split is Split => split !== null),
        }
      : null

  return {
    durationMovingS: num(duration.moving_s),
    distanceM: num(raw.distance_m),
    avgHr: num(heartRate.avg_bpm),
    maxHr: num(heartRate.max_bpm),
    avgPowerW: num(power.avg_w),
    normalizedPowerW: num(power.normalized_w),
    avgPaceSPerKm: num(speed.avg_pace_s_per_km),
    gapSPerKm: num(speed.gap_s_per_km),
    elevationGainM: num(raw.elevation_gain_m),
    trainingLoad: num(load.value),
    trainingLoadMethod: str(load.method),
    zones: {
      heart_rate: toZones(zonesRaw.heart_rate),
      power: toZones(zonesRaw.power),
      pace: toZones(zonesRaw.pace),
    },
    splits,
    flags: Array.isArray(raw.flags) ? raw.flags.filter((f): f is string => typeof f === 'string') : [],
  }
}

export interface NarrativeView {
  summary: string
  highlights: string[]
  cautions: string[]
  nextStep: string | null
}

export function parseNarrative(raw: unknown): NarrativeView | null {
  if (!isRecord(raw)) return null
  const summary = str(raw.summary)
  if (!summary) return null
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
  return {
    summary,
    highlights: list(raw.highlights),
    cautions: list(raw.cautions),
    nextStep: str(raw.next_step),
  }
}

// ─── Formatting ─────────────────────────────────────────────────────────────

export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`
  return `${s} s`
}

export function formatClock(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0')
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`
}

export function formatDistance(meters: number | null): string | null {
  if (meters === null || meters < 0) return null
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(2)} km`
}

export function formatPace(secondsPerKm: number | null): string | null {
  if (secondsPerKm === null || secondsPerKm <= 0) return null
  const total = Math.round(secondsPerKm)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')} /km`
}

export function formatBpm(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)} ppm`
}

export function formatWatts(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)} W`
}

export function formatLoad(value: number | null): string | null {
  return value === null ? null : value.toFixed(0)
}

export function formatElevation(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)} m`
}
