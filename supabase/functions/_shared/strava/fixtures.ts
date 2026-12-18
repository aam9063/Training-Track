// Strava API payloads trimmed from the reference docs examples (https://developers.strava.com/docs/reference/).
// Only imported by *.test.ts files.

export const summaryRun = {
  id: 154504250376,
  name: 'Morning Run',
  sport_type: 'Run',
  type: 'Run',
  start_date: '2024-11-24T07:01:12Z',
  start_date_local: '2024-11-24T08:01:12Z',
  distance: 10012.4,
  moving_time: 3005,
  elapsed_time: 3120,
  total_elevation_gain: 84.2,
  average_speed: 3.332,
  average_heartrate: 148.6,
  max_heartrate: 171,
  average_cadence: 84.5,
  map: { id: 'a154504250376', summary_polyline: 'summary~poly', resolution: 'summary' },
  kudos_count: 4,
}

export const summaryRide = {
  id: 154504250377,
  name: 'Gravel loop',
  sport_type: 'GravelRide',
  type: 'Ride',
  start_date: '2024-11-23T09:30:00Z',
  distance: 52010,
  moving_time: 7200,
  total_elevation_gain: 610,
  average_speed: 7.224,
  average_watts: 182.4,
  map: { id: 'a154504250377', summary_polyline: null },
}

export const detailRun = {
  ...summaryRun,
  calories: 712,
  description: 'Easy',
  map: { id: 'a154504250376', polyline: 'full~poly', summary_polyline: 'summary~poly' },
}

export const runStreams = {
  time: { data: [0, 1, 2, 3], series_type: 'distance', original_size: 4, resolution: 'high' },
  distance: { data: [0, 3.31, 6.62, 9.94] },
  latlng: { data: [[40.4168, -3.7038], [40.41681, -3.70375], [40.41683, -3.7037], [40.41685, -3.70365]] },
  altitude: { data: [655.2, 655.4, 655.5, 655.9] },
  velocity_smooth: { data: [0, 3.3123, 3.3156, 3.3189] },
  heartrate: { data: [120, 128, 133, 139] },
  cadence: { data: [80, 84, 85, 85] },
}

export function tokenResponse(overrides: Record<string, unknown> = {}) {
  return {
    token_type: 'Bearer',
    access_token: 'acc-new',
    refresh_token: 'ref-new',
    expires_at: 1_732_550_400,
    expires_in: 21_600,
    ...overrides,
  }
}
