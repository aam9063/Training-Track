// Pure mappers from Strava API JSON to TrainingTrack rows. Every row is display-only:
// provider 'strava' + source 'strava_display' makes activities.ai_eligible false, so the AI views never
// expose it (Strava API Policy 5.3/5.10). `fetched_at` drives the 7-day cache rule (policy 6.2).
// Source shapes: SummaryActivity / DetailedActivity / StreamSet at https://developers.strava.com/docs/reference/
import { encodePolyline, mapSport, type Sport } from '../intervals/map.ts'
import { isRecord, PROVIDER, SOURCE } from './types.ts'

export interface StravaActivityRow {
  athlete_id: string
  provider: typeof PROVIDER
  provider_activity_id: string
  source: typeof SOURCE
  sport: Sport
  name: string | null
  started_at: string
  duration_s: number | null
  distance_m: number | null
  elevation_gain_m: number | null
  avg_hr: number | null
  max_hr: number | null
  avg_power_w: number | null
  avg_speed_mps: number | null
  avg_pace_s_per_km: number | null
  calories: number | null
  cadence: number | null
  polyline: string | null
  fetched_at: string
}

export interface StravaStreamRow {
  activity_id: string
  athlete_id: string
  time_s: Array<number | null> | null
  distance_m: Array<number | null> | null
  heartrate: Array<number | null> | null
  cadence: Array<number | null> | null
  power_w: Array<number | null> | null
  velocity_mps: Array<number | null> | null
  altitude_m: Array<number | null> | null
  latlng: Array<[number | null, number | null]> | null
  fetched_at: string
}

/** Upper bound of samples kept per stream; longer series are thinned with one shared stride so indexes stay aligned. */
export const MAX_STREAM_POINTS = 2000

const PACE_SPORTS: ReadonlySet<Sport> = new Set(['running', 'walking', 'hiking'])

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function round(value: number | null, digits: number): number | null {
  if (value === null) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function within(value: number | null, min: number, max: number): number | null {
  return value !== null && value >= min && value <= max ? value : null
}

function int(value: unknown, min: number, max: number): number | null {
  return within(round(num(value), 0), min, max)
}

function dec(value: unknown, digits: number, min: number, max: number): number | null {
  return within(round(num(value), digits), min, max)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

function startedAt(raw: Record<string, unknown>): string | null {
  const value = text(raw.start_date)
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

function routePolyline(raw: Record<string, unknown>): string | null {
  const map = isRecord(raw.map) ? raw.map : null
  return text(map?.polyline) ?? text(map?.summary_polyline)
}

/** Maps a Strava SummaryActivity or DetailedActivity to an `activities` row, or null when unusable. */
export function mapActivity(athleteId: string, raw: unknown, fetchedAt: Date): StravaActivityRow | null {
  if (!isRecord(raw)) return null
  const id = typeof raw.id === 'number' || typeof raw.id === 'string' ? String(raw.id) : null
  const started = startedAt(raw)
  if (!id || !started) return null
  const sport = mapSport(raw.sport_type ?? raw.type)
  const speed = dec(raw.average_speed, 3, 0.001, 999)
  return {
    athlete_id: athleteId,
    provider: PROVIDER,
    provider_activity_id: id,
    source: SOURCE,
    sport,
    name: text(raw.name),
    started_at: started,
    duration_s: int(raw.moving_time, 0, 2_000_000_000) ?? int(raw.elapsed_time, 0, 2_000_000_000),
    distance_m: dec(raw.distance, 1, 0, 999_999_999),
    elevation_gain_m: dec(raw.total_elevation_gain, 1, -99_999, 999_999),
    avg_hr: int(raw.average_heartrate, 20, 260),
    max_hr: int(raw.max_heartrate, 20, 260),
    avg_power_w: int(raw.average_watts, 0, 32_767),
    avg_speed_mps: speed,
    avg_pace_s_per_km: speed !== null && PACE_SPORTS.has(sport) ? dec(1000 / speed, 1, 0, 99_999) : null,
    calories: int(raw.calories, 0, 2_000_000_000),
    cadence: dec(raw.average_cadence, 1, 0, 9999),
    polyline: routePolyline(raw),
    fetched_at: fetchedAt.toISOString(),
  }
}

/** Accepts both `key_by_type=true` ({ time: { data } }) and the array form ([{ type, data }]). */
function streamsByType(raw: unknown): Map<string, unknown[]> {
  const byType = new Map<string, unknown[]>()
  if (Array.isArray(raw)) {
    for (const stream of raw) {
      if (isRecord(stream) && typeof stream.type === 'string' && Array.isArray(stream.data)) byType.set(stream.type, stream.data)
    }
  } else if (isRecord(raw)) {
    for (const [type, stream] of Object.entries(raw)) {
      if (isRecord(stream) && Array.isArray(stream.data)) byType.set(type, stream.data)
    }
  }
  return byType
}

function thin<T>(values: T[] | null, stride: number): T[] | null {
  if (!values || stride <= 1) return values
  return values.filter((_, i) => i % stride === 0)
}

function series(data: unknown[] | undefined, digits: number | null): Array<number | null> | null {
  if (!data) return null
  return data.map((value) => (digits === null ? num(value) : round(num(value), digits)))
}

function pairs(data: unknown[] | undefined): Array<[number | null, number | null]> | null {
  if (!data) return null
  return data.map((point) => (Array.isArray(point) ? [num(point[0]), num(point[1])] : [null, null]))
}

/** Maps a Strava StreamSet to an `activity_streams` row (latlng as [lat, lng] pairs). */
export function mapStreams(athleteId: string, activityId: string, raw: unknown, fetchedAt: Date): StravaStreamRow {
  const byType = streamsByType(raw)
  const longest = Math.max(0, ...Array.from(byType.values(), (data) => data.length))
  const stride = Math.ceil(longest / MAX_STREAM_POINTS)
  return {
    activity_id: activityId,
    athlete_id: athleteId,
    time_s: thin(series(byType.get('time'), 0), stride),
    distance_m: thin(series(byType.get('distance'), 1), stride),
    heartrate: thin(series(byType.get('heartrate'), 0), stride),
    cadence: thin(series(byType.get('cadence'), 0), stride),
    power_w: thin(series(byType.get('watts'), 0), stride),
    velocity_mps: thin(series(byType.get('velocity_smooth'), 3), stride),
    altitude_m: thin(series(byType.get('altitude'), 1), stride),
    latlng: thin(pairs(byType.get('latlng')), stride),
    fetched_at: fetchedAt.toISOString(),
  }
}

/** Route polyline from the latlng stream, for activities whose JSON carried no map polyline. */
export function polylineFromStreams(raw: unknown): string | null {
  const points = (pairs(streamsByType(raw).get('latlng')) ?? []).filter((p): p is [number, number] => p[0] !== null && p[1] !== null)
  return points.length >= 2 ? encodePolyline(points) : null
}
