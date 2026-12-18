// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  METRICS_VERSION,
  buildTimeline,
  computeActivityMetrics,
  decoupling,
  distanceHalves,
  elevationGain,
  gradeAdjustedPace,
  hrZones,
  minettiCost,
  normalizedPower,
  paceZones,
  powerZones,
  secondsInZones,
  splits,
  trainingLoad,
  type Second,
} from './metrics.ts'
import { buildStreams, rideActivity, rideStreams, runActivity, steadyRunStreams } from './fixtures.ts'

const seconds = (n: number, s: Partial<Second>): Second[] =>
  Array.from({ length: n }, () => ({ hr: null, power: null, speed: null, dist: null, alt: null, ...s }))

const THRESHOLDS = { hrMax: 190, ftpW: 250, runThresholdPaceSPerKm: 270 }

describe('buildTimeline', () => {
  it('holds each sample until the next one and interpolates distance and altitude', () => {
    const t = buildTimeline({ time_s: [0, 2, 3], heartrate: [120, 130, 140], distance_m: [0, 10, 15], altitude_m: [100, 102, 102] })
    expect(t).toEqual([
      { hr: 120, power: null, speed: 5, dist: 0, alt: 100 },
      { hr: 120, power: null, speed: 5, dist: 5, alt: 101 },
      { hr: 130, power: null, speed: 5, dist: 10, alt: 102 },
    ])
  })

  it('drops pauses longer than 30 s and treats HR 0 as missing', () => {
    const t = buildTimeline({ time_s: [0, 1, 100, 101], heartrate: [0, 150, 151, 152] })
    expect(t.map((s) => s.hr)).toEqual([null, 151])
  })

  it('assumes 1 s per sample without a time stream and returns [] without streams', () => {
    expect(buildTimeline({ power_w: [100, 200, 300] }).map((s) => s.power)).toEqual([100, 200])
    expect(buildTimeline(null)).toEqual([])
  })
})

describe('zones', () => {
  it('puts a value equal to a bound in the upper zone', () => {
    expect(secondsInZones([10, 19.9, 20, 30, 45], [20, 40])).toEqual([2, 2, 1])
  })

  it('HR: 5 zones on % of HR max (60/70/80/90), inclusive lower bounds', () => {
    const hrs = [100, 119, 120, 139, 140, 159, 160, 179, 180, 200]
    const z = hrZones(hrs.map((hr) => ({ hr, power: null, speed: null, dist: null, alt: null })), 200)
    expect(z?.model).toBe('hr_max_5')
    expect(z?.zones.map((b) => [b.zone, b.min, b.max, b.seconds])).toEqual([
      [1, null, 120, 2],
      [2, 120, 140, 2],
      [3, 140, 160, 2],
      [4, 160, 180, 2],
      [5, 180, null, 2],
    ])
    expect(z?.zones.reduce((a, b) => a + b.pct, 0)).toBe(100)
    expect(z?.total_s).toBe(10)
  })

  it('HR zones are null without HR max or without HR samples', () => {
    expect(hrZones(seconds(10, { hr: 150 }), null)).toBeNull()
    expect(hrZones(seconds(10, { power: 150 }), 190)).toBeNull()
  })

  it('power: Coggan 7 zones on % of FTP', () => {
    const watts = [0, 137, 138, 187, 188, 224, 225, 262, 263, 299, 300, 374, 375, 900]
    const z = powerZones(watts.map((power) => ({ hr: null, power, speed: null, dist: null, alt: null })), 250)
    expect(z?.zones.map((b) => b.seconds)).toEqual([2, 2, 2, 2, 2, 2, 2])
    expect(z?.zones[0]).toMatchObject({ min: null, max: 137.5 })
    expect(z?.zones[6]).toMatchObject({ min: 375, max: null })
    expect(powerZones(seconds(5, { hr: 140 }), 250)).toBeNull()
    expect(powerZones(seconds(5, { power: 200 }), null)).toBeNull()
  })

  it('pace: 5 zones on % of threshold speed, ranges reported as pace, stopped seconds ignored', () => {
    // threshold 4:00 /km -> 4.1667 m/s; bounds 78/88/94/101 %
    const speeds = [0.2, 3.0, 3.3, 3.7, 3.95, 4.3]
    const z = paceZones(speeds.map((speed) => ({ hr: null, power: null, speed, dist: null, alt: null })), 240)
    expect(z?.unit).toBe('s_per_km')
    expect(z?.zones.map((b) => b.seconds)).toEqual([1, 1, 1, 1, 1])
    expect(z?.total_s).toBe(5)
    expect(z?.zones[0]).toMatchObject({ min: 307.7, max: null })
    expect(z?.zones[4]).toMatchObject({ min: null, max: 237.6 })
  })
})

describe('decoupling', () => {
  it('speed basis: (EF1 - EF2) / EF1 and HR drift on equal-time halves', () => {
    const t = [...seconds(900, { hr: 140, speed: 3 }), ...seconds(900, { hr: 150, speed: 3 })]
    const d = decoupling(t)
    expect(d).toMatchObject({ basis: 'speed', output_unit: 'm_per_s', decoupling_pct: 6.67, hr_drift_pct: 7.14 })
    expect(d?.first_half).toEqual({ avg_hr: 140, avg_output: 3, efficiency: 0.0214 })
  })

  it('power basis when power covers at least half of the HR seconds', () => {
    const t = [...seconds(900, { hr: 130, power: 200 }), ...seconds(900, { hr: 130, power: 190 })]
    expect(decoupling(t)).toMatchObject({ basis: 'power', output_unit: 'W', decoupling_pct: 5, hr_drift_pct: 0 })
  })

  it('needs 20 minutes of HR + output', () => {
    expect(decoupling(seconds(1199, { hr: 140, speed: 3 }))).toBeNull()
    expect(decoupling(seconds(3600, { speed: 3 }))).toBeNull()
    expect(decoupling(seconds(3600, { hr: 140, speed: 0.1 }))).toBeNull()
  })
})

describe('elevation, splits and halves', () => {
  it('elevation gain ignores rises under the 3 m hysteresis', () => {
    expect(elevationGain([100, 101, 102, 101, 100, 104, 103, 108])).toBe(9)
    expect(elevationGain([100, 102, 100, 102, 100, 102])).toBe(0)
    expect(elevationGain([null, 100])).toBeNull()
  })

  it('splits every km with a partial last split, pace from time / distance', () => {
    const timeline = buildTimeline(buildStreams([{ seconds: 650, speed: 4, hr: 150 }]))
    const s = splits(timeline, 1000)
    expect(s.map((x) => [x.index, x.distance_m, x.duration_s, x.pace_s_per_km, x.partial])).toEqual([
      [1, 1000, 250, 250, false],
      [2, 1000, 250, 250, false],
      [3, 600, 150, 250, true],
    ])
    expect(s[0]).toMatchObject({ avg_hr: 150, speed_kmh: 14.4, avg_power_w: null })
  })

  it('no splits without distance; a tail under 100 m is dropped', () => {
    expect(splits(seconds(100, { hr: 140 }), 1000)).toEqual([])
    const timeline = buildTimeline(buildStreams([{ seconds: 260, speed: 4 }]))
    expect(splits(timeline, 1000).map((x) => x.partial)).toEqual([false])
  })

  it('halves: moving time for each half of the distance', () => {
    const timeline = buildTimeline(buildStreams([{ seconds: 500, speed: 3 }, { seconds: 300, speed: 5 }]))
    expect(distanceHalves(timeline)).toEqual({ first_half_s: 500, second_half_s: 300, diff_pct: -40 })
    expect(distanceHalves(buildTimeline(buildStreams([{ seconds: 100, speed: 3 }])))).toBeNull()
  })
})

describe('power and grade', () => {
  it('normalized power equals average power for a steady effort and exceeds it for a variable one', () => {
    expect(normalizedPower(seconds(600, { power: 200 }))).toBeCloseTo(200, 6)
    const variable = Array.from({ length: 20 }, (_, i) => seconds(60, { power: i % 2 === 0 ? 100 : 300 })).flat()
    expect(normalizedPower(variable)).toBeGreaterThan(210)
    expect(normalizedPower(seconds(59, { power: 200 }))).toBeNull()
  })

  it('Minetti cost: 3.6 J/kg/m on the flat, more uphill', () => {
    expect(minettiCost(0)).toBe(3.6)
    expect(minettiCost(0.1)).toBeGreaterThan(minettiCost(0))
  })

  it('grade adjusted pace equals pace on the flat and is faster uphill', () => {
    const flat = buildTimeline(buildStreams([{ seconds: 600, speed: 4, climb: 0 }]))
    expect(gradeAdjustedPace(flat)).toBeCloseTo(250, 5)
    const uphill = buildTimeline(buildStreams([{ seconds: 600, speed: 4, climb: 120 }]))
    expect(gradeAdjustedPace(uphill)).toBeLessThan(220)
    expect(gradeAdjustedPace(seconds(100, { speed: 4 }))).toBeNull()
  })
})

describe('trainingLoad (trainingLoadCore reused for rTSS and the duration estimate)', () => {
  const none = { hrMax: null, ftpW: null, runThresholdPaceSPerKm: null }
  it('power TSS for cycling with FTP and NP', () => {
    expect(trainingLoad({ sport: 'cycling', movingS: 3600, distanceM: 30000, normalizedW: 200, thresholds: THRESHOLDS, providerLoad: 55 })).toEqual({
      value: 64, method: 'power_tss', intensity_factor: 0.8, provider_value: 55,
    })
  })
  it('rTSS for running with threshold pace', () => {
    expect(trainingLoad({ sport: 'running', movingS: 3600, distanceM: 12000, normalizedW: null, thresholds: { ...none, runThresholdPaceSPerKm: 240 }, providerLoad: null })).toEqual({
      value: 64, method: 'rtss', intensity_factor: 0.8, provider_value: null,
    })
  })
  it('falls back to the provider load, then to the duration estimate, then to null', () => {
    expect(trainingLoad({ sport: 'strength', movingS: 3600, distanceM: null, normalizedW: null, thresholds: none, providerLoad: 35 })).toMatchObject({ value: 35, method: 'provider' })
    expect(trainingLoad({ sport: 'walking', movingS: 3600, distanceM: 5000, normalizedW: null, thresholds: none, providerLoad: null })).toMatchObject({ value: 60, method: 'duration_estimate' })
    expect(trainingLoad({ sport: 'strength', movingS: 3600, distanceM: null, normalizedW: null, thresholds: none, providerLoad: null })).toEqual({
      value: null, method: null, intensity_factor: null, provider_value: null,
    })
  })
})

describe('computeActivityMetrics', () => {
  it('steady run with HR drift: zones, decoupling, splits, load and flags', () => {
    const m = computeActivityMetrics(runActivity, steadyRunStreams(), THRESHOLDS)
    expect(m.version).toBe(METRICS_VERSION)
    expect(m.duration).toEqual({ elapsed_s: 3600, moving_s: 3600 })
    expect(m.distance_m).toBe(12000)
    expect(m.speed).toMatchObject({ avg_kmh: 12, avg_pace_s_per_km: 300 })
    expect(m.heart_rate).toEqual({ avg_bpm: 151.5, max_bpm: 158 })
    expect(m.zones.heart_rate?.zones.map((z) => z.seconds)).toEqual([0, 0, 1800, 1800, 0])
    expect(m.zones.pace?.zones.map((z) => z.seconds)).toEqual([0, 0, 3600, 0, 0])
    expect(m.zones.power).toBeNull()
    expect(m.decoupling).toMatchObject({ basis: 'speed', decoupling_pct: 5.77, hr_drift_pct: 6.12 })
    expect(m.splits.unit_m).toBe(1000)
    expect(m.splits.items).toHaveLength(12)
    expect(m.splits.items.some((s) => s.partial)).toBe(false)
    expect(m.splits.items.every((s) => s.pace_s_per_km !== null && Math.abs(s.pace_s_per_km - 300) <= 0.5)).toBe(true)
    expect(m.elevation_gain_m).toBe(30)
    expect(m.elevation_source).toBe('streams')
    expect(m.training_load).toEqual({ value: 81, method: 'rtss', intensity_factor: 0.9, provider_value: 70 })
    expect(m.flags).toEqual(['decoupling_high', 'hr_drift'])
  })

  it('ride with power: power zones, NP, power TSS, 5 km splits, power-based decoupling', () => {
    const m = computeActivityMetrics(rideActivity, rideStreams(), THRESHOLDS)
    expect(m.power).toEqual({ avg_w: 180, max_w: 180, normalized_w: 180, variability_index: 1 })
    expect(m.zones.power?.zones.map((z) => z.seconds)).toEqual([0, 5400, 0, 0, 0, 0, 0])
    expect(m.zones.pace).toBeNull()
    expect(m.splits.unit_m).toBe(5000)
    expect(m.splits.items).toHaveLength(10)
    expect(m.splits.items[9]?.partial).toBe(true)
    expect(m.decoupling).toMatchObject({ basis: 'power', decoupling_pct: 7.8, hr_drift_pct: 8.46 })
    expect(m.training_load).toMatchObject({ value: 78, method: 'power_tss', intensity_factor: 0.72 })
    expect(m.flags).toEqual(['decoupling_high', 'hr_drift'])
  })

  it('HR drift is not flagged when the output rose as well', () => {
    const streams = buildStreams([{ seconds: 900, hr: 140, speed: 3 }, { seconds: 900, hr: 150, speed: 3.3 }])
    const m = computeActivityMetrics({ ...runActivity, distance_m: null }, streams, THRESHOLDS)
    expect(m.decoupling?.hr_drift_pct).toBe(7.14)
    expect(m.flags).not.toContain('hr_drift')
    expect(m.flags).toContain('negative_split')
  })

  it('without streams it reports the activity summary and flags no_streams', () => {
    const m = computeActivityMetrics(runActivity, null, THRESHOLDS)
    expect(m.flags).toEqual(['no_streams'])
    expect(m.heart_rate).toEqual({ avg_bpm: 152, max_bpm: 158 })
    expect(m.distance_m).toBe(12000)
    expect(m.duration).toEqual({ elapsed_s: 3600, moving_s: 3600 })
    expect(m.elevation_gain_m).toBe(30)
    expect(m.elevation_source).toBe('activity')
    expect(m.zones).toEqual({ heart_rate: null, power: null, pace: null })
    expect(m.splits.items).toEqual([])
    expect(m.decoupling).toBeNull()
  })

  it('missing HR: no_heartrate, no HR zones, no decoupling', () => {
    const streams = buildStreams([{ seconds: 1800, speed: 3.5 }])
    const m = computeActivityMetrics({ ...runActivity, avg_hr: null, max_hr: null }, streams, THRESHOLDS)
    expect(m.flags).toContain('no_heartrate')
    expect(m.heart_rate).toEqual({ avg_bpm: null, max_bpm: null })
    expect(m.zones.heart_rate).toBeNull()
    expect(m.decoupling).toBeNull()
    expect(m.data).toMatchObject({ has_streams: true, has_heartrate: false, has_power: false })
  })

  it('HR without HR max: missing_hr_max and no HR zones', () => {
    const m = computeActivityMetrics(runActivity, steadyRunStreams(), { ...THRESHOLDS, hrMax: null })
    expect(m.flags).toContain('missing_hr_max')
    expect(m.zones.heart_rate).toBeNull()
  })

  it('output is plain JSON (no undefined, no NaN)', () => {
    const m = computeActivityMetrics(rideActivity, rideStreams(), { hrMax: null, ftpW: null, runThresholdPaceSPerKm: null })
    expect(JSON.parse(JSON.stringify(m))).toEqual(m)
    expect(JSON.stringify(m)).not.toMatch(/NaN|Infinity/)
  })
})
