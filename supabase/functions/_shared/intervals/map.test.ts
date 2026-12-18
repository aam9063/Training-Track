// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { encodePolyline, mapActivity, mapSport, mapStreams, mapWellness, polylineFromStreams } from './map.ts'
import { rideActivity, rideStreams, runActivity, runStreams, stravaStub, wellnessDay, wellnessSparse } from './fixtures.ts'

const ATHLETE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

describe('mapSport', () => {
  it.each([
    ['Run', 'running'], ['TrailRun', 'running'], ['VirtualRun', 'running'],
    ['Ride', 'cycling'], ['VirtualRide', 'cycling'], ['GravelRide', 'cycling'], ['MountainBikeRide', 'cycling'],
    ['EBikeRide', 'cycling'], ['TrackRide', 'cycling'], ['Cyclocross', 'cycling'],
    ['Swim', 'swimming'], ['OpenWaterSwim', 'swimming'],
    ['WeightTraining', 'strength'], ['Crossfit', 'strength'],
    ['Walk', 'walking'], ['Hike', 'hiking'], ['Snowshoe', 'hiking'],
    ['Yoga', 'other'], ['Rowing', 'other'], ['Workout', 'other'], [undefined, 'other'],
  ])('maps %s to %s', (type, sport) => {
    expect(mapSport(type)).toBe(sport)
  })
})

describe('mapActivity', () => {
  it('maps a run to an intervals_icu activities row', () => {
    expect(mapActivity(ATHLETE, runActivity)).toEqual({
      athlete_id: ATHLETE,
      provider: 'intervals_icu',
      provider_activity_id: 'i55751783',
      source: 'intervals_icu',
      sport: 'running',
      name: 'Morning Run',
      started_at: '2024-11-20T06:35:18.000Z',
      duration_s: 3012,
      distance_m: 10234.5,
      elevation_gain_m: 84.2,
      avg_hr: 148,
      max_hr: 171,
      avg_power_w: null,
      avg_speed_mps: 3.398,
      avg_pace_s_per_km: 294.3,
      training_load: 58,
      calories: 702,
      cadence: 86.4,
    })
  })

  it('maps a virtual ride with power and no pace', () => {
    const row = mapActivity(ATHLETE, rideActivity)
    expect(row).toMatchObject({ sport: 'cycling', avg_power_w: 212, avg_pace_s_per_km: null, duration_s: 3600, distance_m: 30120 })
  })

  it('returns null for Strava stubs (Strava data never enters through intervals)', () => {
    expect(mapActivity(ATHLETE, stravaStub)).toBeNull()
    expect(mapActivity(ATHLETE, { ...runActivity, source: 'STRAVA' })).toBeNull()
  })

  it('returns null when the payload has no id or no start date', () => {
    expect(mapActivity(ATHLETE, { ...runActivity, id: undefined })).toBeNull()
    expect(mapActivity(ATHLETE, { ...runActivity, start_date: undefined, start_date_local: undefined })).toBeNull()
    expect(mapActivity(ATHLETE, null)).toBeNull()
  })

  it('falls back to elapsed time, icu_distance and the local start date', () => {
    const row = mapActivity(ATHLETE, { ...runActivity, moving_time: null, distance: null, start_date: undefined })
    expect(row).toMatchObject({ duration_s: 3120, distance_m: 10230.1, started_at: '2024-11-20T07:35:18.000Z' })
  })

  it('drops values the database would reject instead of failing the batch', () => {
    const row = mapActivity(ATHLETE, { ...runActivity, average_heartrate: 0, max_heartrate: 400, average_speed: 0, calories: -5 })
    expect(row).toMatchObject({ avg_hr: null, max_hr: null, avg_speed_mps: null, avg_pace_s_per_km: null, calories: null })
  })
})

describe('mapStreams', () => {
  it('maps intervals streams to an activity_streams row', () => {
    expect(mapStreams(ATHLETE, 'act-1', runStreams)).toEqual({
      activity_id: 'act-1',
      athlete_id: ATHLETE,
      time_s: [0, 1, 2, 3],
      distance_m: [0, 3.1, 6.4, 9.9],
      heartrate: [120, 121, null, 126],
      cadence: [84, 86, 86, 86],
      power_w: null,
      velocity_mps: [3.1, 3.3, 3.5, 3.4],
      altitude_m: [650.2, 650.4, 650.9, 651.3],
      latlng: [[40.4168, -3.7038], [40.41683, -3.70376], [40.41687, -3.70371], [40.4169, -3.70366]],
    })
  })

  it('maps watts to power_w and leaves absent streams null', () => {
    expect(mapStreams(ATHLETE, 'act-2', rideStreams)).toMatchObject({
      time_s: [0, 1, 2], power_w: [205, 211, 215], heartrate: [130, 131, 133], latlng: null, velocity_mps: null,
    })
  })

  it('accepts raw_watts when the API renames the watts stream', () => {
    expect(mapStreams(ATHLETE, 'a', [{ type: 'raw_watts', data: [100, 101] }]).power_w).toEqual([100, 101])
  })

  it('returns an all-null row for a non-array payload', () => {
    expect(mapStreams(ATHLETE, 'a', { error: 'x' })).toMatchObject({ time_s: null, latlng: null })
  })
})

describe('polyline', () => {
  it('encodes points with the Google polyline algorithm', () => {
    expect(encodePolyline([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  })

  it('builds the polyline from the latlng stream, skipping gaps', () => {
    const streams = [{ type: 'latlng', data: [38.5, null, 40.7, 43.252], data2: [-120.2, null, -120.95, -126.453] }]
    expect(polylineFromStreams(streams)).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  })

  it('returns null without GPS', () => {
    expect(polylineFromStreams(rideStreams)).toBeNull()
  })
})

describe('mapWellness', () => {
  it('maps a wellness record to a wellness row', () => {
    expect(mapWellness(ATHLETE, wellnessDay)).toEqual({
      athlete_id: ATHLETE,
      date: '2024-11-20',
      hrv: 72.5,
      resting_hr: 48,
      sleep_secs: 27000,
      sleep_score: 84,
      weight_kg: 69.1,
      soreness: 2,
      mood: 3,
      notes: 'Legs ok',
    })
  })

  it('keeps nulls for missing fields', () => {
    expect(mapWellness(ATHLETE, wellnessSparse)).toEqual({
      athlete_id: ATHLETE, date: '2024-11-21', hrv: null, resting_hr: null, sleep_secs: null,
      sleep_score: null, weight_kg: null, soreness: null, mood: null, notes: null,
    })
  })

  it('returns null when the id is not an ISO date', () => {
    expect(mapWellness(ATHLETE, { id: 'today' })).toBeNull()
    expect(mapWellness(ATHLETE, undefined)).toBeNull()
  })
})
