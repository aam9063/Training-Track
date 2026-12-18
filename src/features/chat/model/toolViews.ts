// Maps raw tool results to the three card kinds the chat renders:
// activity_chip (activities) and session_card (planned or library sessions). Plan drafts arrive
// as proposals (see ToolResultCard).

import type { MessagePart, ToolResultPayload } from './types'

export interface ActivityChip {
  id: string
  sport: string
  name: string | null
  startedAt: string | null
  distanceM: number | null
  durationS: number | null
}

export interface SessionCard {
  id: string
  title: string
  sport: string | null
  date: string | null
  durationMin: number | null
  intensity: string | null
  status: string | null
}

export type ToolView =
  | { kind: 'activity_chip'; activities: ActivityChip[] }
  | { kind: 'session_card'; sessions: SessionCard[]; activities: ActivityChip[] }
  | { kind: 'failed'; message: string }
  | { kind: 'hidden' }

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value)
const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(isRow) : [])
const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function toActivity(row: Row): ActivityChip {
  return {
    id: String(row.id ?? ''),
    sport: str(row.sport) ?? 'other',
    name: str(row.name),
    startedAt: str(row.started_at),
    distanceM: num(row.distance_m),
    durationS: num(row.duration_s),
  }
}

function toPlannedSession(row: Row): SessionCard {
  return {
    id: String(row.id ?? ''),
    title: str(row.title) ?? '',
    sport: str(row.sport),
    date: str(row.scheduled_date),
    durationMin: num(row.duration_min),
    intensity: str(row.intensity),
    status: str(row.status),
  }
}

function toLibrarySession(row: Row): SessionCard {
  return {
    id: String(row.id ?? ''),
    title: str(row.name) ?? '',
    sport: str(row.sport),
    date: null,
    durationMin: num(row.duration_min),
    intensity: str(row.intensity),
    status: null,
  }
}

/** View for a tool result. Proposal tools are shown through their proposal, not here. */
export function toToolView(name: string, result: ToolResultPayload): ToolView {
  if (!result.ok) return { kind: 'failed', message: result.error.message }
  const data = isRow(result.data) ? result.data : {}
  switch (name) {
    case 'get_activities':
      return { kind: 'activity_chip', activities: rowsOf(data.activities).map(toActivity) }
    case 'get_activity':
      return isRow(data.activity) ? { kind: 'activity_chip', activities: [toActivity(data.activity)] } : { kind: 'hidden' }
    case 'get_calendar':
      return {
        kind: 'session_card',
        sessions: rowsOf(data.planned_sessions).map(toPlannedSession),
        activities: rowsOf(data.activities).map(toActivity),
      }
    case 'search_library':
      return { kind: 'session_card', sessions: rowsOf(data.sessions).map(toLibrarySession), activities: [] }
    default:
      return { kind: 'hidden' }
  }
}

/** Library session names (id → name) found in `search_library` results of one answer. */
export function libraryNamesOf(parts: readonly MessagePart[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const part of parts) {
    if (part.kind !== 'tool' || part.name !== 'search_library') continue
    const view = toToolView(part.name, part.result)
    if (view.kind !== 'session_card') continue
    for (const session of view.sessions) if (session.id && session.title) names.set(session.id, session.title)
  }
  return names
}
