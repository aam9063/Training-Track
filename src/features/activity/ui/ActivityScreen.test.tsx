import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { ActivityClient, ActivityDetail, AnalysisOutcome, StreamSeries } from '../api/activityClient'
import { parseMetrics } from '../model/metrics'
import { ActivityScreen } from './ActivityScreen'

const activity: ActivityDetail = {
  id: 'act-1',
  name: 'Rodaje largo',
  sport: 'running',
  startedAt: '2026-12-13T08:12:00',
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
  cadence: 172,
  rpe: null,
}

const splitItems = Array.from({ length: 12 }, (_, i) => ({
  index: i + 1,
  distance_m: 1000,
  duration_s: 265 - i,
  pace_s_per_km: 265 - i,
  speed_kmh: 13.6,
  avg_hr: 140 + i,
  avg_power_w: null,
  elevation_gain_m: 10 + i,
  partial: false,
}))

const metricsPayload = (flags: string[] = []) => ({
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
      zones: [
        { zone: 1, min: 0, max: 111, seconds: 159, pct: 6 },
        { zone: 2, min: 111, max: 129, seconds: 1378, pct: 52 },
        { zone: 3, min: 129, max: 148, seconds: 768, pct: 29 },
        { zone: 4, min: 148, max: 166, seconds: 292, pct: 11 },
        { zone: 5, min: 166, max: null, seconds: 53, pct: 2 },
      ],
    },
    power: null,
    pace: null,
  },
  splits: { unit_m: 1000, items: splitItems },
  training_load: { value: 71, method: 'rtss', intensity_factor: 0.84, provider_value: null },
  flags,
})

const okOutcome = (flags: string[] = []): AnalysisOutcome => ({
  kind: 'ok',
  payload: {
    metrics: parseMetrics(metricsPayload(flags)),
    narrative: {
      summary: 'Cumpliste la distancia y el ritmo previstos.',
      highlights: ['La FC subió un 7 % en los últimos 5 km.'],
      cautions: ['Lleva bebida en el próximo largo.'],
      nextStep: 'Mañana, rodaje suave en lugar de series.',
    },
    narrativeError: null,
  },
})

const streams: StreamSeries = {
  timeS: Array.from({ length: 400 }, (_, i) => i * 6),
  distanceM: Array.from({ length: 400 }, (_, i) => i * 25),
  velocityMps: Array.from({ length: 400 }, () => 3.8),
  heartrate: Array.from({ length: 400 }, (_, i) => (i < 320 ? 145 : 155)),
}

type FakeClient = ActivityClient & { rpeCalls: Array<[string, string, number | null]> }

function client(
  outcome: AnalysisOutcome,
  options: { detail?: ActivityDetail | null; series?: StreamSeries | null; failRpe?: boolean } = {},
): FakeClient {
  const rpeCalls: Array<[string, string, number | null]> = []
  return {
    rpeCalls,
    async fetchActivity() {
      return options.detail === undefined ? activity : options.detail
    },
    async fetchAnalysis() {
      return outcome
    },
    async fetchStreams() {
      return options.series ?? null
    },
    async saveRpe(athleteId, activityId, rpe) {
      rpeCalls.push([athleteId, activityId, rpe])
      if (options.failRpe) throw new Error('rls')
    },
  }
}

function renderScreen(c: ActivityClient) {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <ActivityScreen client={c} athleteId="athlete-1" activityId="act-1" mapboxEnabled={false} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe('ActivityScreen', () => {
  it('renders the header, the six metrics and the ask links', async () => {
    renderScreen(client(okOutcome()))
    expect(await screen.findByRole('heading', { level: 1, name: 'Rodaje largo' })).toBeInTheDocument()
    expect(screen.getByText('Domingo 13 de diciembre · 8:12 · vía intervals.icu')).toBeInTheDocument()
    const strip = screen.getByLabelText('Métricas')
    await waitFor(() => expect(strip).toHaveTextContent('Distancia10km'))
    expect(strip).toHaveTextContent('Tiempo44:10')
    expect(strip).toHaveTextContent('Ritmo4:25/km')
    expect(strip).toHaveTextContent('FC media151ppm')
    expect(strip).toHaveTextContent('Desnivel80m')
    expect(strip).toHaveTextContent('Cadencia172ppm')
    for (const link of screen.getAllByRole('link', { name: 'Preguntar sobre esta sesión' })) {
      expect(link).toHaveAttribute('href', '/athlete/chat?activity=act-1')
    }
    expect(screen.getByRole('link', { name: 'Volver al calendario' })).toHaveAttribute('href', '/athlete/calendar')
  })

  it('reads the session in three blocks', async () => {
    renderScreen(client(okOutcome()))
    const readout = await screen.findByRole('region', { name: 'Lectura de la sesión' })
    await waitFor(() => expect(within(readout).getByRole('heading', { name: 'Qué pasó' })).toBeInTheDocument())
    expect(readout).toHaveTextContent('Qué pasóCumpliste la distancia y el ritmo previstos.')
    expect(readout).toHaveTextContent('Qué significaLa FC subió un 7 % en los últimos 5 km.')
    expect(readout).toHaveTextContent('Qué cambiaríaMañana, rodaje suave en lugar de series.Lleva bebida en el próximo largo.')
    expect(readout).toHaveTextContent('Basado en ritmo, FC, desnivel y temperatura. Sin datos de sueño.')
  })

  it('draws the HR zones bar with five shades and their percentages', async () => {
    const { container } = renderScreen(client(okOutcome()))
    const zones = await screen.findByRole('region', { name: 'Tiempo en zonas de FC' })
    expect(within(zones).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Z1 6 %', 'Z2 52 %', 'Z3 29 %', 'Z4 11 %', 'Z5 2 %'])
    const segments = [...container.querySelectorAll('[data-zone]')]
    expect(segments.map((s) => s.getAttribute('class')?.split(' ').pop())).toEqual(['bg-accent-surface', 'bg-accent/50', 'bg-accent', 'bg-accent-strong', 'bg-forest'])
    expect(segments[1]).toHaveStyle({ width: '52%' })
  })

  it('shows the first split, every fifth and the last two, emphasising the last two', async () => {
    renderScreen(client(okOutcome()))
    const table = await screen.findByRole('table')
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual(['1', '5', '10', '11', '12'])
    expect(rows.map((row) => row.getAttribute('data-emphasis'))).toEqual([null, null, null, 'true', 'true'])
    expect(rows[0]).toHaveTextContent('4:25')
    expect(rows[0]).toHaveTextContent('+10 m')
  })

  it('draws the pace and HR lines from the streams and labels the final stretch when drift is flagged', async () => {
    const { container } = renderScreen(client(okOutcome(['decoupling_high', 'hr_drift']), { series: streams }))
    const chart = await screen.findByRole('region', { name: 'Ritmo y frecuencia cardíaca' })
    expect(container.querySelector('polyline[data-series="pace"]')).not.toBeNull()
    expect(container.querySelector('polyline[data-series="hr"]')).not.toBeNull()
    expect(within(chart).getByRole('img', { name: 'Últimos 2 km: +7 % FC' })).toBeInTheDocument()
    expect(chart).toHaveTextContent('Zona marcada: últimos 2 km')
  })

  it('skips the chart when there are no streams', async () => {
    renderScreen(client(okOutcome()))
    await screen.findByRole('region', { name: 'Lectura de la sesión' })
    expect(screen.queryByRole('region', { name: 'Ritmo y frecuencia cardíaca' })).toBeNull()
  })

  it('draws a decorative route without a polyline and the decoded route with one', async () => {
    const { container, unmount } = renderScreen(client(okOutcome()))
    await screen.findByRole('heading', { level: 1, name: 'Rodaje largo' })
    expect(container.querySelector('[data-route="decorative"]')).not.toBeNull()
    unmount()
    const withRoute = renderScreen(client(okOutcome(), { detail: { ...activity, polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' } }))
    await screen.findByRole('heading', { level: 1, name: 'Rodaje largo' })
    expect(withRoute.container.querySelector('[data-route="decoded"]')).not.toBeNull()
  })

  it('saves the perceived effort and reverts it when saving fails', async () => {
    const ok = client(okOutcome())
    const { unmount } = renderScreen(ok)
    const group = await screen.findByRole('group', { name: '¿Cómo te sentiste?' })
    expect(within(group).getAllByRole('button')).toHaveLength(10)
    fireEvent.click(within(group).getByRole('button', { name: '7' }))
    expect(within(group).getByRole('button', { name: '7' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(ok.rpeCalls).toEqual([['athlete-1', 'act-1', 7]]))
    expect(screen.getByText('Esfuerzo percibido, de 1 a 10.')).toBeInTheDocument()
    unmount()

    const failing = client(okOutcome(), { detail: { ...activity, rpe: 5 }, failRpe: true })
    renderScreen(failing)
    const group2 = await screen.findByRole('group', { name: '¿Cómo te sentiste?' })
    expect(within(group2).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(group2).getByRole('button', { name: '8' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el esfuerzo.')
    expect(within(group2).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
    expect(failing.rpeCalls).toEqual([['athlete-1', 'act-1', 8]])
  })

  it('explains when a Strava display-only activity is not eligible', async () => {
    renderScreen(client({ kind: 'not_eligible' }, { detail: { ...activity, source: 'strava_display', aiEligible: false } }))
    expect(await screen.findByText('Este entreno no tiene análisis con IA')).toBeTruthy()
    expect(screen.getByText(/vía Strava \(solo visualización\)/)).toBeInTheDocument()
  })

  it('shows the quota message', async () => {
    renderScreen(client({ kind: 'quota_exceeded' }))
    expect(await screen.findByText('Llegaste al límite diario de análisis.')).toBeTruthy()
  })

  it('offers a retry when the analysis fails', async () => {
    const onlyError: ActivityClient = { ...client({ kind: 'error', message: 'x' }), saveRpe: undefined }
    renderScreen(onlyError)
    const readout = await screen.findByRole('region', { name: 'Lectura de la sesión' })
    expect(await within(readout).findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '¿Cómo te sentiste?' })).toBeNull()
  })

  it('shows an error state when the activity cannot be loaded', async () => {
    renderScreen(client({ kind: 'ok', payload: { metrics: null, narrative: null, narrativeError: null } }, { detail: null }))
    expect(await screen.findByText('No pudimos cargar el entreno')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})

vi.mock('../../../hooks/useMapbox', () => ({ default: () => ({ mapContainerRef: { current: null } }) }))
