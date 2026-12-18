// Helpers shared by the prompt files (locale, athlete facts, retry feedback).

export type Locale = 'es' | 'en'

export function normalizeLocale(value: string | null | undefined): Locale {
  return value?.toLowerCase().startsWith('en') ? 'en' : 'es'
}

/** Athlete facts the prompts may include. Never names, email or other identifiers. */
export interface AthletePromptContext {
  sports: readonly string[]
  primarySport: string | null
  hrMax: number | null
  restingHr: number | null
  ftpW: number | null
  runThresholdPaceSPerKm: number | null
  weightKg: number | null
  units: 'metric' | 'imperial'
}

export interface RenderedPrompt {
  id: string
  version: string
  locale: Locale
  text: string
}

export function formatPace(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm)
  const minutes = Math.floor(total / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

/** Bullet list of known athlete facts; missing values are stated as unknown, not guessed. */
export function renderAthleteFacts(locale: Locale, athlete: AthletePromptContext | null): string {
  const unknown = locale === 'es' ? 'desconocido' : 'unknown'
  const val = (value: number | null, suffix: string) => (value === null ? unknown : `${value}${suffix}`)
  const pace = athlete?.runThresholdPaceSPerKm
  const lines =
    locale === 'es'
      ? [
          `- Deportes: ${athlete && athlete.sports.length > 0 ? athlete.sports.join(', ') : unknown}`,
          `- Deporte principal: ${athlete?.primarySport ?? unknown}`,
          `- FC máxima: ${val(athlete?.hrMax ?? null, ' ppm')}`,
          `- FC en reposo: ${val(athlete?.restingHr ?? null, ' ppm')}`,
          `- FTP: ${val(athlete?.ftpW ?? null, ' W')}`,
          `- Ritmo umbral de carrera: ${pace ? `${formatPace(pace)} min/km` : unknown}`,
          `- Peso: ${val(athlete?.weightKg ?? null, ' kg')}`,
          `- Unidades preferidas: ${athlete?.units === 'imperial' ? 'imperiales' : 'métricas'}`,
        ]
      : [
          `- Sports: ${athlete && athlete.sports.length > 0 ? athlete.sports.join(', ') : unknown}`,
          `- Primary sport: ${athlete?.primarySport ?? unknown}`,
          `- Max HR: ${val(athlete?.hrMax ?? null, ' bpm')}`,
          `- Resting HR: ${val(athlete?.restingHr ?? null, ' bpm')}`,
          `- FTP: ${val(athlete?.ftpW ?? null, ' W')}`,
          `- Run threshold pace: ${pace ? `${formatPace(pace)} min/km` : unknown}`,
          `- Weight: ${val(athlete?.weightKg ?? null, ' kg')}`,
          `- Preferred units: ${athlete?.units === 'imperial' ? 'imperial' : 'metric'}`,
        ]
  return lines.join('\n')
}

export const STRUCTURED_RETRY_PROMPT_VERSION = 'structured_retry@2026-12-18.1'

/** Feedback sent after an output failed validation (validate.ts, one retry). */
export function structuredRetryMessage(locale: Locale, issues: readonly string[]): string {
  const list = issues.slice(0, 10).map((issue) => `- ${issue}`).join('\n')
  return locale === 'es'
    ? `Tu respuesta anterior no cumple el esquema JSON pedido:\n${list}\nDevuelve solo el JSON corregido, completo y conforme al esquema, sin texto adicional.`
    : `Your previous answer does not match the requested JSON schema:\n${list}\nReturn only the corrected, complete JSON that matches the schema, with no extra text.`
}
