import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { ActivityClient, ActivityDetail, AnalysisOutcome } from '../api/activityClient'
import { parseMetrics } from '../model/metrics'
import { ActivityScreen } from './ActivityScreen'

const activity: ActivityDetail = {
  id: 'act-1',
  name: 'Morning run',
  sport: 'running',
  startedAt: '2026-12-18T07:00:00.000Z',
  durationS: 2700,
  distanceM: 10000,
  elevationGainM: 80,
  avgHr: 150,
  maxHr: 172,
  avgPowerW: null,
  avgPaceSPerKm: 270,
  trainingLoad: 70,
  polyline: null,
  source: 'intervals_icu',
  aiEligible: true,
}

const metricsPayload = {
  duration: { elapsed_s: 2700, moving_s: 2650 },
  distance_m: 10000,
  speed: { avg_kmh: 13.6, avg_pace_s_per_km: 265, gap_s_per_km: null },
  heart_rate: { avg_bpm: 151, max_bpm: 173 },
  power: { avg_w: null, max_w: null, normalized_w: null },
  elevation_gain_m: 80,
  zones: {
    heart_rate: {
      model: 'hr_max_5',
      unit: 'bpm',
      reference: 185,
      total_s: 2650,
      zones: [{ zone: 2, min: 111, max: 129, seconds: 2650, pct: 100 }],
    },
    power: null,
    pace: null,
  },
  splits: { unit_m: 1000, items: [{ index: 1, distance_m: 1000, duration_s: 265, pace_s_per_km: 265, speed_kmh: 13.6, avg_hr: 150, avg_power_w: null, elevation_gain_m: 2, partial: false }] },
  training_load: { value: 71, method: 'rtss', intensity_factor: 0.84, provider_value: null },
  flags: [],
}

function client(outcome: AnalysisOutcome, detail: ActivityDetail | null = activity): ActivityClient {
  return {
    async fetchActivity() {
      return detail
    },
    async fetchAnalysis() {
      return outcome
    },
  }
}

function renderScreen(c: ActivityClient) {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <ActivityScreen client={c} athleteId="athlete-1" activityId="act-1" />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe('ActivityScreen', () => {
  it('renders metrics, zones, splits and the AI narrative', async () => {
    renderScreen(
      client({
        kind: 'ok',
        payload: {
          metrics: parseMetrics(metricsPayload),
          narrative: { summary: 'Sesión aeróbica sólida.', highlights: ['Ritmo estable'], cautions: ['Vigila el desacople'], nextStep: 'Descansa mañana' },
          narrativeError: null,
        },
      }),
    )
    expect(await screen.findByText('Morning run')).toBeTruthy()
    expect(await screen.findByText('Sesión aeróbica sólida.')).toBeTruthy()
    expect(screen.getByText('Ritmo estable')).toBeTruthy()
    expect(screen.getByText('Vigila el desacople')).toBeTruthy()
    expect(screen.getByText('151 ppm')).toBeTruthy()
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByText('Z2')).toBeTruthy()
  })

  it('explains when a Strava display-only activity is not eligible', async () => {
    renderScreen(client({ kind: 'not_eligible' }))
    expect(await screen.findByText('Este entreno no tiene análisis con IA')).toBeTruthy()
  })

  it('shows the quota message', async () => {
    renderScreen(client({ kind: 'quota_exceeded' }))
    expect(await screen.findByText('Llegaste al límite diario de análisis.')).toBeTruthy()
  })

  it('shows an error state when the activity cannot be loaded', async () => {
    renderScreen(client({ kind: 'ok', payload: { metrics: null, narrative: null, narrativeError: null } }, null))
    expect(await screen.findByText('No pudimos cargar el entreno')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})
