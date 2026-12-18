import { describe, expect, it } from 'vitest'
import {
  formatBpm,
  formatClock,
  formatDistance,
  formatDuration,
  formatPace,
  formatWatts,
  parseMetrics,
  parseNarrative,
} from './metrics'

const rawMetrics = {
  duration: { elapsed_s: 3600, moving_s: 2700 },
  distance_m: 10000,
  speed: { avg_kmh: 12.5, avg_pace_s_per_km: 270, gap_s_per_km: 265 },
  heart_rate: { avg_bpm: 152, max_bpm: 176 },
  power: { avg_w: 210, max_w: 420, normalized_w: 230 },
  elevation_gain_m: 120.5,
  zones: {
    heart_rate: {
      model: 'hr_max_5',
      unit: 'bpm',
      reference: 185,
      total_s: 2700,
      zones: [
        { zone: 1, min: null, max: 111, seconds: 300, pct: 11.1 },
        { zone: 2, min: 111, max: 129.5, seconds: 2400, pct: 88.9 },
      ],
    },
    power: null,
    pace: null,
  },
  splits: {
    unit_m: 1000,
    items: [{ index: 1, distance_m: 1000, duration_s: 270, pace_s_per_km: 270, speed_kmh: 13.3, avg_hr: 150, avg_power_w: null, elevation_gain_m: 4, partial: false }],
  },
  training_load: { value: 81.4, method: 'rtss', intensity_factor: 0.86, provider_value: 79 },
  flags: ['decoupling_high'],
}

describe('parseMetrics', () => {
  it('extracts the metrics the screen renders', () => {
    const metrics = parseMetrics(rawMetrics)
    expect(metrics).not.toBeNull()
    expect(metrics?.avgHr).toBe(152)
    expect(metrics?.normalizedPowerW).toBe(230)
    expect(metrics?.trainingLoad).toBeCloseTo(81.4)
    expect(metrics?.zones.heart_rate?.zones).toHaveLength(2)
    expect(metrics?.splits?.items[0]).toMatchObject({ index: 1, pace_s_per_km: 270 })
    expect(metrics?.flags).toEqual(['decoupling_high'])
  })

  it('tolerates missing or malformed fields', () => {
    expect(parseMetrics(null)).toBeNull()
    const partial = parseMetrics({ distance_m: 5000, zones: { heart_rate: { zones: 'bad' } } })
    expect(partial?.distanceM).toBe(5000)
    expect(partial?.zones.heart_rate).toBeNull()
    expect(partial?.splits).toBeNull()
  })
})

describe('parseNarrative', () => {
  it('keeps summary, highlights, cautions and next step', () => {
    const narrative = parseNarrative({ summary: 'Good aerobic work', highlights: ['steady'], cautions: [], next_step: 'Rest tomorrow' })
    expect(narrative).toEqual({ summary: 'Good aerobic work', highlights: ['steady'], cautions: [], nextStep: 'Rest tomorrow' })
    expect(parseNarrative({ highlights: [] })).toBeNull()
  })
})

describe('formatting helpers', () => {
  it('formats durations, clock, distance, pace and units', () => {
    expect(formatDuration(2700)).toBe('45 min 00 s')
    expect(formatDuration(3900)).toBe('1 h 05 min')
    expect(formatClock(270)).toBe('4:30')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatDistance(850)).toBe('850 m')
    expect(formatDistance(10000)).toBe('10.00 km')
    expect(formatPace(270)).toBe('4:30 /km')
    expect(formatBpm(152)).toBe('152 ppm')
    expect(formatWatts(230)).toBe('230 W')
    expect(formatDuration(null)).toBeNull()
  })
})
