// Pure mappers from intervals.icu API JSON to TrainingTrack rows.
// Source shapes: OpenAPI schemas Activity, ActivityStream and Wellness at https://intervals.icu/api/v1/docs.
// Values the database CHECK constraints would reject become null so one odd field never fails a batch.
import { isRecord } from './types.ts'

export type Sport = 'running' | 'cycling' | 'swimming' | 'strength' | 'walking' | 'hiking' | 'other'

export interface ActivityRow {
  athlete_id: string
  provider: 'intervals_icu'
  provider_activity_id: string
  source: 'intervals_icu'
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
  training_load: number | null
  calories: number | null
  cadence: number | null
  polyline?: string | null
}

export interface StreamRow {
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
}

export interface WellnessRow {
  athlete_id: string
  date: string
  hrv: number | null
  resting_hr: number | null
  sleep_secs: number | null
  sleep_score: number | null
  weight_kg: number | null
  soreness: number | null
  mood: number | null
  notes: string | null
}

// Activity type enum from the OpenAPI spec (Activity.type / sport settings types).
const SPORT_BY_TYPE: Record<string, Sport> = {
  Run: 'running', TrailRun: 'running', VirtualRun: 'running',
  Ride: 'cycling', VirtualRide: 'cycling', GravelRide: 'cycling', MountainBikeRide: 'cycling', EBikeRide: 'cycling',
  EMountainBikeRide: 'cycling', TrackRide: 'cycling', Cyclocross: 'cycling', Handcycle: 'cycling', Velomobile: 'cycling',
  Swim: 'swimming', OpenWaterSwim: 'swimming',
  WeightTraining: 'strength', Crossfit: 'strength',
  Walk: 'walking',
  Hike: 'hiking', Snowshoe: 'hiking',
}

const PACE_SPORTS: ReadonlySet<Sport> = new Set(['running', 'walking', 'hiking'])

export function mapSport(type: unknown): Sport {
  return typeof type === 'string' ? SPORT_BY_TYPE[type] ?? 'other' : 'other'
}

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
  // start_date is UTC; start_date_local has no offset and is only a fallback (read as UTC).
  const utc = text(raw.start_date)
  const local = text(raw.start_date_local)
  const candidate = utc ?? (local ? `${local.replace(/Z$/, '')}Z` : null)
  if (!candidate) return null
  const time = Date.parse(candidate)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

/** Maps an intervals.icu activity to an `activities` row, or null for Strava stubs and unusable payloads. */
export function mapActivity(athleteId: string, raw: unknown): ActivityRow | null {
  if (!isRecord(raw) || raw.source === 'STRAVA') return null
  const id = raw.id === undefined || raw.id === null ? null : String(raw.id)
  const started = startedAt(raw)
  if (!id || !started) return null
  const sport = mapSport(raw.type)
  const speed = dec(raw.average_speed, 3, 0.001, 999)
  const pace = speed !== null && PACE_SPORTS.has(sport) ? dec(1000 / speed, 1, 0, 99999) : null
  return {
    athlete_id: athleteId,
    provider: 'intervals_icu',
    provider_activity_id: id,
    source: 'intervals_icu',
    sport,
    name: text(raw.name),
    started_at: started,
    duration_s: int(raw.moving_time, 0, 2_000_000_000) ?? int(raw.elapsed_time, 0, 2_000_000_000),
    distance_m: dec(raw.distance, 1, 0, 999_999_999) ?? dec(raw.icu_distance, 1, 0, 999_999_999),
    elevation_gain_m: dec(raw.total_elevation_gain, 1, -99_999, 999_999),
    avg_hr: int(raw.average_heartrate, 20, 260),
    max_hr: int(raw.max_heartrate, 20, 260),
    avg_power_w: int(raw.icu_average_watts, 0, 32_767),
    avg_speed_mps: speed,
    avg_pace_s_per_km: pace,
    training_load: dec(raw.icu_training_load, 1, -999_999, 999_999),
    calories: int(raw.calories, 0, 2_000_000_000),
    cadence: dec(raw.average_cadence, 1, 0, 9999),
  }
}

function streamsByType(raw: unknown): Map<string, Record<string, unknown>> {
  const byType = new Map<string, Record<string, unknown>>()
  if (!Array.isArray(raw)) return byType
  for (const stream of raw) {
    if (isRecord(stream) && typeof stream.type === 'string') byType.set(stream.type, stream)
  }
  return byType
}

function series(stream: Record<string, unknown> | undefined, key: 'data' | 'data2', digits: number | null): Array<number | null> | null {
  const data = stream?.[key]
  if (!Array.isArray(data)) return null
  return data.map((value) => {
    const n = num(value)
    return digits === null ? n : round(n, digits)
  })
}

function latlngPairs(stream: Record<string, unknown> | undefined): Array<[number | null, number | null]> | null {
  // The latlng stream carries latitudes in `data` and longitudes in `data2` ("data2 ... only for type latlng").
  const lat = series(stream, 'data', null)
  const lng = series(stream, 'data2', null)
  if (!lat || !lng) return null
  return lat.map((value, i) => [value, lng[i] ?? null])
}

/** Maps the streams endpoint response to an `activity_streams` row. */
export function mapStreams(athleteId: string, activityId: string, raw: unknown): StreamRow {
  const byType = streamsByType(raw)
  return {
    activity_id: activityId,
    athlete_id: athleteId,
    time_s: series(byType.get('time'), 'data', 0),
    distance_m: series(byType.get('distance'), 'data', null),
    heartrate: series(byType.get('heartrate'), 'data', 0),
    cadence: series(byType.get('cadence'), 'data', 0),
    power_w: series(byType.get('watts') ?? byType.get('raw_watts') ?? byType.get('fixed_watts'), 'data', 0),
    velocity_mps: series(byType.get('velocity_smooth'), 'data', null),
    altitude_m: series(byType.get('altitude'), 'data', null),
    latlng: latlngPairs(byType.get('latlng')),
  }
}

function encodeSigned(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1
  let out = ''
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63)
    v >>= 5
  }
  return out + String.fromCharCode(v + 63)
}

/** Google encoded polyline (precision 5), the format the map layer decodes. */
export function encodePolyline(points: Array<[number, number]>): string {
  let prevLat = 0
  let prevLng = 0
  let out = ''
  for (const [lat, lng] of points) {
    const latE5 = Math.round(lat * 1e5)
    const lngE5 = Math.round(lng * 1e5)
    out += encodeSigned(latE5 - prevLat) + encodeSigned(lngE5 - prevLng)
    prevLat = latE5
    prevLng = lngE5
  }
  return out
}

/** Builds the route polyline from the latlng stream, or null without GPS. */
export function polylineFromStreams(raw: unknown): string | null {
  const pairs = latlngPairs(streamsByType(raw).get('latlng')) ?? []
  const points = pairs.filter((p): p is [number, number] => p[0] !== null && p[1] !== null)
  return points.length >= 2 ? encodePolyline(points) : null
}

/** Maps a wellness record (id = ISO local date) to a `wellness` row. */
export function mapWellness(athleteId: string, raw: unknown): WellnessRow | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.id)) return null
  return {
    athlete_id: athleteId,
    date: raw.id,
    hrv: dec(raw.hrv, 1, 0, 99_999),
    resting_hr: int(raw.restingHR, 20, 200),
    sleep_secs: int(raw.sleepSecs, 0, 86_400),
    sleep_score: dec(raw.sleepScore, 1, 0, 100),
    weight_kg: dec(raw.weight, 2, 0.01, 399.99),
    soreness: int(raw.soreness, 0, 10),
    mood: int(raw.mood, 0, 10),
    notes: text(raw.comments),
  }
}
