// Test-only helpers (imported by *.test.ts; never by runtime code).

import type { FetchLike } from './client.ts'
import type { Filter, QueryExecutor, QuerySpec } from './db.ts'

export interface RecordedCall {
  url: string
  init: RequestInit
}

export type MockStep = Response | Error | ((url: string, init: RequestInit) => Promise<Response>)

/** fetch mock that plays `steps` in order and records every call. */
export function mockFetch(steps: MockStep[]): { fetch: FetchLike; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  let index = 0
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init })
    const step = steps[Math.min(index, steps.length - 1)]
    index++
    if (!step) throw new Error('mockFetch: no steps')
    if (step instanceof Error) throw step
    if (typeof step === 'function') return step(url, init)
    return step.clone()
  }
  return { fetch, calls }
}

/** fetch that never answers until its signal aborts (to exercise timeouts). */
export function hangingFetch(): FetchLike {
  return (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
    })
}

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

/** Response whose body is the given chunks, encoded as UTF-8, each enqueued separately. */
export function streamResponse(chunks: string[], options: { hangAfter?: boolean } = {}): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      if (!options.hangAfter) controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

export function bodyOf(call: RecordedCall | undefined): Record<string, unknown> {
  if (!call || typeof call.init.body !== 'string') throw new Error('expected a JSON string body')
  return JSON.parse(call.init.body) as Record<string, unknown>
}

export function headersOf(call: RecordedCall | undefined): Record<string, string> {
  return (call?.init.headers ?? {}) as Record<string, string>
}

/** Executor that records specs and answers from a per-table responder. */
export function recordingExecutor(respond: (spec: QuerySpec) => unknown = () => []): QueryExecutor & { specs: QuerySpec[] } {
  const specs: QuerySpec[] = []
  return {
    specs,
    async run(spec) {
      specs.push(spec)
      return respond(spec)
    },
  }
}

type Row = Record<string, unknown>

function matches(row: Row, filters: Filter[]): boolean {
  return filters.every((f) => {
    if (f.op === 'or') return true
    const value = row[f.column]
    if (f.op === 'eq') return value === f.value
    if (f.op === 'gte') return String(value) >= String(f.value)
    if (f.op === 'lte') return String(value) <= String(f.value)
    if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(value as string)
    return true
  })
}

/** In-memory ai_usage table with PostgREST-like semantics for select / upsert-ignore / update. */
export function memoryUsageTable(initial: Row[] = []): QueryExecutor & { rows: Row[]; beforeUpdate?: (spec: QuerySpec) => void } {
  const rows: Row[] = initial.map((r) => ({ ...r }))
  let nextId = rows.length + 1
  const table: QueryExecutor & { rows: Row[]; beforeUpdate?: (spec: QuerySpec) => void } = {
    rows,
    async run(spec) {
      await Promise.resolve() // yield, so concurrent consumers interleave
      if (spec.table !== 'ai_usage') throw new Error(`unexpected table ${spec.table}`)
      if (spec.kind === 'select') return rows.filter((r) => matches(r, spec.filters)).map((r) => ({ ...r }))
      if (spec.kind === 'upsert') {
        const exists = rows.some(
          (r) => r.athlete_id === spec.values.athlete_id && r.day === spec.values.day && r.feature === spec.values.feature,
        )
        if (!exists) rows.push({ id: `row-${nextId++}`, ...spec.values })
        return null
      }
      table.beforeUpdate?.(spec)
      const hit = rows.filter((r) => matches(r, spec.filters))
      for (const r of hit) Object.assign(r, spec.values)
      return hit.map((r) => ({ ...r }))
    },
  }
  return table
}
