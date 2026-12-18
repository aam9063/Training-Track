// Persistence port of the chat: threads, messages and the athlete facts used by the system
// prompt. Every method takes the authenticated athlete id and filters on it, so a thread id
// from the request body can never reach another athlete's rows (the service role bypasses RLS).

import type { ToolCall } from '../ai/client.ts'
import { z } from '../ai/deps.ts'
import type { AthletePromptContext, Locale } from '../ai/prompts/index.ts'
import type { Proposal } from '../ai/tools.ts'
import { PlanDraftSchema } from '../ai/validate.ts'
import type { ToolResultPayload } from './contract.ts'

export interface ThreadRow {
  id: string
  title: string | null
  last_message_at: string | null
  created_at: string
}

export type MessageRole = 'user' | 'assistant' | 'tool'

/** `chat_messages.tool_results` for role `tool`. */
export interface StoredToolResult {
  tool_call_id: string
  name: string
  result: ToolResultPayload
  proposal?: Proposal
}

export interface StoredMessage {
  id: string
  role: MessageRole
  content: string
  tool_calls: ToolCall[] | null
  tool_results: StoredToolResult | null
  created_at: string
}

export interface NewMessage {
  threadId: string
  role: MessageRole
  content: string
  toolCalls?: ToolCall[]
  toolResults?: StoredToolResult
  tokensIn?: number
  tokensOut?: number
  model?: string | null
}

export interface AthleteProfile {
  locale: Locale
  timezone: string
  facts: AthletePromptContext
}

export interface ChatStore {
  loadAthlete(athleteId: string): Promise<AthleteProfile | null>
  listThreads(athleteId: string, limit: number): Promise<ThreadRow[]>
  getThread(athleteId: string, threadId: string): Promise<ThreadRow | null>
  createThread(athleteId: string, title: string | null): Promise<ThreadRow>
  setThreadTitle(athleteId: string, threadId: string, title: string): Promise<void>
  /** Returns false when no thread of this athlete has that id. */
  deleteThread(athleteId: string, threadId: string): Promise<boolean>
  insertMessage(athleteId: string, message: NewMessage): Promise<{ id: string }>
  /** Latest `limit` messages of the thread, oldest first. */
  recentMessages(athleteId: string, threadId: string, limit: number): Promise<StoredMessage[]>
}

export class ChatStoreError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'ChatStoreError'
    this.table = table
  }
}

// ─── Row mapping ────────────────────────────────────────────────────────────

type Row = Record<string, unknown>

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function toThreadRow(row: Row): ThreadRow {
  return {
    id: String(row.id),
    title: str(row.title),
    last_message_at: str(row.last_message_at),
    created_at: String(row.created_at ?? ''),
  }
}

function isRole(value: unknown): value is MessageRole {
  return value === 'user' || value === 'assistant' || value === 'tool'
}

function toToolCalls(value: unknown): ToolCall[] | null {
  if (!Array.isArray(value)) return null
  const calls: ToolCall[] = []
  for (const item of value) {
    if (!isRow(item) || !isRow(item.function)) continue
    const name = str(item.function.name)
    if (typeof item.id !== 'string' || !name) continue
    calls.push({ id: item.id, type: 'function', function: { name, arguments: str(item.function.arguments) ?? '' } })
  }
  return calls.length > 0 ? calls : null
}

const ToolResultPayloadSchema = z.union([
  z.object({ ok: z.literal(true), data: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) }),
])

const ProposalSchema = z.discriminatedUnion('kind', [
  z.object({ type: z.literal('proposal'), kind: z.literal('plan_draft'), applied: z.literal(false), plan: PlanDraftSchema }),
  z.object({
    type: z.literal('proposal'),
    kind: z.literal('move_session'),
    applied: z.literal(false),
    session_id: z.string(),
    title: z.string(),
    from_date: z.string(),
    to_date: z.string(),
    reason: z.string().nullable(),
  }),
])

const StoredToolResultSchema = z.object({
  tool_call_id: z.string().min(1),
  name: z.string().min(1),
  result: ToolResultPayloadSchema,
  proposal: ProposalSchema.optional(),
})

function toStoredToolResult(value: unknown): StoredToolResult | null {
  const parsed = StoredToolResultSchema.safeParse(value)
  if (!parsed.success) return null
  const { tool_call_id, name, result, proposal } = parsed.data
  const payload: ToolResultPayload = result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error }
  return proposal ? { tool_call_id, name, result: payload, proposal } : { tool_call_id, name, result: payload }
}

export function toStoredMessage(row: Row): StoredMessage | null {
  if (!isRole(row.role)) return null
  return {
    id: String(row.id),
    role: row.role,
    content: str(row.content) ?? '',
    tool_calls: toToolCalls(row.tool_calls),
    tool_results: toStoredToolResult(row.tool_results),
    created_at: String(row.created_at ?? ''),
  }
}

const SPORTS = new Set(['running', 'cycling', 'strength', 'triathlon'])

export function toAthleteProfile(row: Row): AthleteProfile {
  const sports = Array.isArray(row.sports) ? row.sports.filter((s): s is string => typeof s === 'string' && SPORTS.has(s)) : []
  return {
    locale: row.locale === 'en' ? 'en' : 'es',
    timezone: str(row.timezone) ?? 'Europe/Madrid',
    facts: {
      sports,
      primarySport: str(row.primary_sport),
      hrMax: num(row.hr_max),
      restingHr: num(row.resting_hr),
      ftpW: num(row.ftp_w),
      runThresholdPaceSPerKm: num(row.run_threshold_pace_s_per_km),
      weightKg: num(row.weight_kg),
      units: row.units === 'imperial' ? 'imperial' : 'metric',
    },
  }
}

// ─── supabase-js adapter ────────────────────────────────────────────────────

interface DbResult {
  data: unknown
  error: { message: string; code?: string } | null
}

/** Structural subset of the supabase-js v2 query builder used by the chat store. */
export interface ChatQueryBuilder extends PromiseLike<DbResult> {
  select(columns?: string): ChatQueryBuilder
  insert(values: Row): ChatQueryBuilder
  update(values: Row): ChatQueryBuilder
  delete(): ChatQueryBuilder
  eq(column: string, value: unknown): ChatQueryBuilder
  is(column: string, value: null): ChatQueryBuilder
  order(column: string, options: { ascending: boolean; nullsFirst?: boolean }): ChatQueryBuilder
  limit(count: number): ChatQueryBuilder
  single(): PromiseLike<DbResult>
  maybeSingle(): PromiseLike<DbResult>
}

export interface ChatDb {
  from(table: string): ChatQueryBuilder
}

function isQueryBuilder(value: unknown): value is ChatQueryBuilder {
  if (typeof value !== 'object' || value === null) return false
  return ['select', 'insert', 'update', 'delete'].every((method) => typeof Reflect.get(value, method) === 'function')
}

/** Narrows a supabase-js client at runtime (avoids comparing against its deep generic types). */
export function toChatDb(client: { from(table: string): unknown }): ChatDb {
  return {
    from(table) {
      const builder = client.from(table)
      if (!isQueryBuilder(builder)) throw new ChatStoreError('supabase client returned no query builder', table)
      return builder
    },
  }
}

const THREAD_COLUMNS = 'id,title,last_message_at,created_at'
const MESSAGE_COLUMNS = 'id,role,content,tool_calls,tool_results,created_at'
const ATHLETE_COLUMNS =
  'locale,timezone,sports,primary_sport,hr_max,resting_hr,ftp_w,run_threshold_pace_s_per_km,weight_kg,units'

function unwrap(result: DbResult, table: string): unknown {
  if (result.error) throw new ChatStoreError(result.error.message, table)
  return result.data
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRow) : []
}

export function supabaseChatStore(db: ChatDb): ChatStore {
  return {
    async loadAthlete(athleteId) {
      const data = unwrap(await db.from('athletes').select(ATHLETE_COLUMNS).eq('id', athleteId).maybeSingle(), 'athletes')
      return isRow(data) ? toAthleteProfile(data) : null
    },

    async listThreads(athleteId, limit) {
      const data = unwrap(
        await db
          .from('chat_threads')
          .select(THREAD_COLUMNS)
          .eq('athlete_id', athleteId)
          .is('archived_at', null)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(limit),
        'chat_threads',
      )
      return rows(data).map(toThreadRow)
    },

    async getThread(athleteId, threadId) {
      const data = unwrap(
        await db.from('chat_threads').select(THREAD_COLUMNS).eq('id', threadId).eq('athlete_id', athleteId).maybeSingle(),
        'chat_threads',
      )
      return isRow(data) ? toThreadRow(data) : null
    },

    async createThread(athleteId, title) {
      const data = unwrap(
        await db.from('chat_threads').insert({ athlete_id: athleteId, title }).select(THREAD_COLUMNS).single(),
        'chat_threads',
      )
      if (!isRow(data)) throw new ChatStoreError('thread insert returned no row', 'chat_threads')
      return toThreadRow(data)
    },

    async setThreadTitle(athleteId, threadId, title) {
      unwrap(
        await db.from('chat_threads').update({ title }).eq('id', threadId).eq('athlete_id', athleteId),
        'chat_threads',
      )
    },

    async deleteThread(athleteId, threadId) {
      const data = unwrap(
        await db.from('chat_threads').delete().eq('id', threadId).eq('athlete_id', athleteId).select('id'),
        'chat_threads',
      )
      return rows(data).length > 0
    },

    async insertMessage(athleteId, message) {
      const data = unwrap(
        await db
          .from('chat_messages')
          .insert({
            thread_id: message.threadId,
            athlete_id: athleteId,
            role: message.role,
            content: message.content,
            tool_calls: message.toolCalls ?? null,
            tool_results: message.toolResults ?? null,
            tokens_in: message.tokensIn ?? null,
            tokens_out: message.tokensOut ?? null,
            model: message.model ?? null,
          })
          .select('id')
          .single(),
        'chat_messages',
      )
      if (!isRow(data)) throw new ChatStoreError('message insert returned no row', 'chat_messages')
      return { id: String(data.id) }
    },

    async recentMessages(athleteId, threadId, limit) {
      const data = unwrap(
        await db
          .from('chat_messages')
          .select(MESSAGE_COLUMNS)
          .eq('thread_id', threadId)
          .eq('athlete_id', athleteId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'chat_messages',
      )
      return rows(data)
        .map(toStoredMessage)
        .filter((m): m is StoredMessage => m !== null)
        .reverse()
    },
  }
}
