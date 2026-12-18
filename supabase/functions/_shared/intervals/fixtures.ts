// Test fixtures shaped like intervals.icu API responses.
// Field names and types follow the OpenAPI schemas Activity, ActivityStream, Wellness and Event at
// https://intervals.icu/api/v1/docs; ids and values follow the examples in the API Integration Cookbook
// (https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090).

export const runActivity = {
  id: 'i55751783',
  start_date_local: '2024-11-20T07:35:18',
  start_date: '2024-11-20T06:35:18Z',
  timezone: 'Europe/Madrid',
  type: 'Run',
  name: 'Morning Run',
  source: 'GARMIN_CONNECT',
  icu_athlete_id: 'i2049151',
  moving_time: 3012,
  elapsed_time: 3120,
  distance: 10234.5,
  icu_distance: 10230.1,
  total_elevation_gain: 84.2,
  average_speed: 3.398,
  max_speed: 4.9,
  has_heartrate: true,
  average_heartrate: 148,
  max_heartrate: 171,
  average_cadence: 86.4,
  calories: 702,
  icu_training_load: 58,
  icu_average_watts: null,
  icu_weighted_avg_watts: null,
  trainer: false,
  file_type: 'fit',
  stream_types: ['time', 'distance', 'heartrate', 'cadence', 'velocity_smooth', 'altitude', 'latlng'],
}

export const rideActivity = {
  id: 'i55751790',
  start_date_local: '2024-11-21T18:02:00',
  start_date: '2024-11-21T17:02:00Z',
  type: 'VirtualRide',
  name: 'Zwift - Watopia',
  source: 'ZWIFT',
  moving_time: 3600,
  elapsed_time: 3605,
  distance: 30120,
  total_elevation_gain: 312,
  average_speed: 8.367,
  average_heartrate: 139,
  max_heartrate: 165,
  average_cadence: 88,
  icu_average_watts: 212,
  icu_weighted_avg_watts: 221,
  icu_training_load: 74,
  calories: 780,
  trainer: true,
}

// intervals.icu returns an empty stub for Strava-sourced activities ("An empty stub object is returned for
// Strava activities", listActivities in the API docs).
export const stravaStub = { id: '12345678901', source: 'STRAVA' }

export const runStreams = [
  { type: 'time', name: null, data: [0, 1, 2, 3], valueTypeIsArray: false, custom: false, allNull: false },
  { type: 'distance', data: [0, 3.1, 6.4, 9.9], valueTypeIsArray: false },
  { type: 'heartrate', data: [120.0, 121.4, null, 125.6], valueTypeIsArray: false },
  { type: 'cadence', data: [84, 85.6, 86, 86], valueTypeIsArray: false },
  { type: 'velocity_smooth', data: [3.1, 3.3, 3.5, 3.4], valueTypeIsArray: false },
  { type: 'altitude', data: [650.2, 650.4, 650.9, 651.3], valueTypeIsArray: false },
  {
    type: 'latlng',
    data: [40.4168, 40.41683, 40.41687, 40.4169],
    data2: [-3.7038, -3.70376, -3.70371, -3.70366],
    valueTypeIsArray: false,
  },
]

export const rideStreams = [
  { type: 'time', data: [0, 1, 2] },
  { type: 'watts', data: [205, 210.6, 215] },
  { type: 'heartrate', data: [130, 131, 133] },
]

export const wellnessDay = {
  id: '2024-11-20',
  ctl: 52.1,
  atl: 60.3,
  weight: 69.1,
  restingHR: 48,
  hrv: 72.5,
  sleepSecs: 27000,
  sleepScore: 84,
  sleepQuality: 2,
  soreness: 2,
  fatigue: 2,
  mood: 3,
  comments: 'Legs ok',
  updated: '2024-11-20T08:00:00.000+00:00',
}

export const wellnessSparse = { id: '2024-11-21', weight: null, restingHR: null, hrv: null }

export const tokenResponse = {
  token_type: 'Bearer',
  access_token: 'd842c1fc25f241e5ae440d09756448a9',
  scope: 'ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE',
  athlete: { id: '2049151', name: 'David (intervals.icu)' },
}

export const createdEvent = {
  id: 33375903,
  start_date_local: '2024-03-30T00:00:00',
  type: 'Run',
  calendar_id: 1,
  uid: 'e2597b1c-9ca8-4156-8737-4251e6bbb313',
  athlete_id: '2049151',
  category: 'WORKOUT',
}
