// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { detailRun, runStreams, summaryRide, summaryRun } from './fixtures.ts'
import { mapActivity, mapStreams, MAX_STREAM_POINTS, polylineFromStreams } from './map.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const NOW = new Date('2024-11-25T12:00:00Z')

describe('mapActivity', () => {
  it('maps a summary run to a display-only Strava row', () => {
    expect(mapActivity(ANA, summaryRun, NOW)).toEqual({
      athlete_id: ANA,
      provider: 'strava',
      provider_activity_id: '154504250376',
      source: 'strava_display',
      sport: 'running',
      name: 'Morning Run',
      started_at: '2024-11-24T07:01:12.000Z',
      duration_s: 3005,
      distance_m: 10012.4,
      elevation_gain_m: 84.2,
      avg_hr: 149,
      max_hr: 171,
      avg_power_w: null,
      avg_speed_mps: 3.332,
      avg_pace_s_per_km: 300.1,
      calories: null,
      cadence: 84.5,
      polyline: 'summary~poly',
      fetched_at: '2024-11-25T12:00:00.000Z',
    })
  })

  it('never produces an AI-eligible row: no ai_eligible field and source is always strava_display', () => {
    for (const raw of [summaryRun, summaryRide, detailRun]) {
      const row = mapActivity(ANA, raw, NOW)
      expect(row?.source).toBe('strava_display')
      expect(row?.provider).toBe('strava')
      expect(row).not.toHaveProperty('ai_eligible')
    }
  })

  it('prefers the detailed polyline and reads calories from the detail payload', () => {
    const row = mapActivity(ANA, detailRun, NOW)
    expect(row?.polyline).toBe('full~poly')
    expect(row?.calories).toBe(712)
  })

  it('maps sport_type, power and leaves pace empty for rides', () => {
    const row = mapActivity(ANA, summaryRide, NOW)
    expect(row).toMatchObject({ sport: 'cycling', avg_power_w: 182, avg_pace_s_per_km: null, polyline: null, duration_s: 7200 })
  })

  it('returns null without id or start date and drops out-of-range values', () => {
    expect(mapActivity(ANA, { ...summaryRun, id: undefined }, NOW)).toBeNull()
    expect(mapActivity(ANA, { ...summaryRun, start_date: 'nope' }, NOW)).toBeNull()
    expect(mapActivity(ANA, null, NOW)).toBeNull()
    expect(mapActivity(ANA, { ...summaryRun, max_heartrate: 900 }, NOW)?.max_hr).toBeNull()
  })
})

describe('mapStreams', () => {
  it('maps a key_by_type stream set to activity_streams with fetched_at', () => {
    expect(mapStreams(ANA, 'act-1', runStreams, NOW)).toEqual({
      activity_id: 'act-1',
      athlete_id: ANA,
      time_s: [0, 1, 2, 3],
      distance_m: [0, 3.3, 6.6, 9.9],
      heartrate: [120, 128, 133, 139],
      cadence: [80, 84, 85, 85],
      power_w: null,
      velocity_mps: [0, 3.312, 3.316, 3.319],
      altitude_m: [655.2, 655.4, 655.5, 655.9],
      latlng: [[40.4168, -3.7038], [40.41681, -3.70375], [40.41683, -3.7037], [40.41685, -3.70365]],
      fetched_at: '2024-11-25T12:00:00.000Z',
    })
  })

  it('accepts the array form of the streams response', () => {
    const row = mapStreams(ANA, 'act-1', [{ type: 'time', data: [0, 5] }, { type: 'watts', data: [200, 210] }], NOW)
    expect(row.time_s).toEqual([0, 5])
    expect(row.power_w).toEqual([200, 210])
    expect(row.latlng).toBeNull()
  })

  it('thins long streams with one shared stride so samples stay aligned', () => {
    const length = MAX_STREAM_POINTS * 2 + 1
    const time = Array.from({ length }, (_, i) => i)
    const row = mapStreams(ANA, 'act-1', { time: { data: time }, heartrate: { data: time.map((t) => 100 + (t % 50)) } }, NOW)
    expect(row.time_s?.length).toBeLessThanOrEqual(MAX_STREAM_POINTS)
    expect(row.heartrate?.length).toBe(row.time_s?.length)
    expect(row.time_s?.[1]).toBe(3)
    expect(row.heartrate?.[1]).toBe(103)
  })
})

describe('polylineFromStreams', () => {
  it('encodes the latlng stream and needs two points', () => {
    expect(polylineFromStreams(runStreams)).toEqual(expect.any(String))
    expect(polylineFromStreams({ latlng: { data: [[40, -3]] } })).toBeNull()
  })
})
