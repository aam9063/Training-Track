import { describe, expect, it } from 'vitest'
import type { Split } from './metrics'
import { decodePolyline, routePath } from './route'
import { downsample, finalStretch, linePoints, visibleSplits } from './streams'

const split = (index: number): Split => ({
  index,
  distance_m: 1000,
  duration_s: 300,
  pace_s_per_km: 300,
  speed_kmh: 12,
  avg_hr: 150,
  avg_power_w: null,
  elevation_gain_m: 5,
  partial: false,
})

describe('streams helpers', () => {
  it('downsamples to at most the requested number of points along distance', () => {
    const series = {
      timeS: Array.from({ length: 1000 }, (_, i) => i),
      distanceM: Array.from({ length: 1000 }, (_, i) => i * 3),
      velocityMps: Array.from({ length: 1000 }, () => 3),
      heartrate: Array.from({ length: 1000 }, () => 150),
    }
    const points = downsample(series, 200)
    expect(points).toHaveLength(200)
    expect(points[0]).toEqual({ x: 12, speed: 3, hr: 150 })
    expect(points[199]?.x).toBe(2997)
  })

  it('scales a series into the box and returns nothing for a flat empty series', () => {
    const line = linePoints([{ x: 0, speed: 1, hr: null }, { x: 10, speed: 3, hr: null }], 'speed', 100, 100, 0)
    expect(line).toBe('0.0,100.0 100.0,0.0')
    expect(linePoints([{ x: 0, speed: null, hr: null }], 'hr', 100, 100)).toBe('')
  })

  it('measures the HR change of the final stretch', () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ x: i * 1000, speed: 3, hr: i < 8 ? 100 : 110 }))
    expect(finalStretch(points)).toEqual({ km: 1, hrChangePct: 10 })
  })

  it('keeps the first split, every fifth and the last two', () => {
    expect(visibleSplits(Array.from({ length: 18 }, (_, i) => split(i + 1))).map((s) => s.index)).toEqual([1, 5, 10, 15, 17, 18])
    expect(visibleSplits([split(1), split(2)]).map((s) => s.index)).toEqual([1, 2])
  })
})

describe('route helpers', () => {
  it('decodes an encoded polyline', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ])
  })

  it('fits the route into the box with its endpoints', () => {
    const path = routePath(
      [
        [40, -3],
        [40.01, -2.99],
      ],
      200,
      100,
      10,
    )
    expect(path?.d.startsWith('M')).toBe(true)
    expect(path?.start[1]).toBeGreaterThan(path?.end[1] ?? 0)
    expect(routePath([[40, -3]], 200, 100)).toBeNull()
  })
})
