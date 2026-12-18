// Browser side of the `chat` edge function contract
// (supabase/functions/_shared/chat/contract.ts). Keep both in sync.

export type ServerErrorCode =
  | 'not_found'
  | 'quota_exceeded'
  | 'busy'
  | 'invalid_audio'
  | 'transcription_failed'
  | 'empty_transcript'
  | 'ai_timeout'
  | 'ai_unavailable'
  | 'internal'

/** Server codes plus the ones the browser produces itself. */
export type ChatErrorCode = ServerErrorCode | 'unauthorized' | 'bad_request' | 'network'

export interface ChatError {
  code: ChatErrorCode
  message: string
}

export interface ThreadSummary {
  id: string
  title: string | null
  lastMessageAt: string | null
  createdAt: string
}

export type ToolResultPayload =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: string; message: string } }

export interface PlanStepDraft {
  kind: string
  duration_min: number | null
  distance_m: number | null
  repeat: number | null
  target?: { metric: string; low: number; high: number } | null
  notes?: string | null
}

export interface PlanSessionDraft {
  date: string
  sport: string
  title: string
  purpose: string
  duration_min: number
  intensity: string
  library_session_id: string
  steps?: PlanStepDraft[]
  rationale?: string
}

/** The draft exactly as the server sent it; `plan-accept` re-validates it with a strict schema. */
export interface PlanDraft {
  title: string
  sport: string
  goal_type?: string | null
  goal_date?: string | null
  start_date: string
  end_date: string
  summary: string
  sessions: PlanSessionDraft[]
}

export type Proposal =
  | { type: 'proposal'; kind: 'plan_draft'; applied: false; plan: PlanDraft }
  | {
      type: 'proposal'
      kind: 'move_session'
      applied: false
      session_id: string
      title: string
      from_date: string
      to_date: string
      reason: string | null
    }

export type ChatEvent =
  | { type: 'thread'; threadId: string; title: string | null }
  | { type: 'transcript'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'tool_result'; toolCallId: string; name: string; result: ToolResultPayload }
  | { type: 'proposal'; toolCallId: string; name: string; proposal: Proposal }
  | { type: 'usage'; tokensIn: number; tokensOut: number; model: string | null }
  | { type: 'done'; messageId: string; threadId: string }
  | { type: 'error'; code: ChatErrorCode; message: string }

/** Stored message as returned by `get_thread`. */
export interface MessageView {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  createdAt: string
  tool?: { toolCallId: string; name: string; result: ToolResultPayload; proposal?: Proposal }
}

export type ProposalDecision = 'pending' | 'accepted' | 'dismissed'

export type MessagePart =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; toolCallId: string; name: string; result: ToolResultPayload }
  | { kind: 'proposal'; toolCallId: string; name: string; proposal: Proposal; decision: ProposalDecision }

export type MessageStatus = 'streaming' | 'done' | 'error' | 'stopped'

export interface UiMessage {
  id: string
  role: 'user' | 'assistant'
  parts: MessagePart[]
  status: MessageStatus
}

export interface SendInput {
  threadId: string | null
  message: string
  locale: 'es' | 'en'
  retry?: boolean
}
