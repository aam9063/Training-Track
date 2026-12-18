// One chat turn: quota, optional transcription, persistence, model call with tools (streamed),
// tool execution scoped to the authenticated athlete, and the SSE events for the browser.

import { accumulateChatStream, type AiClient, type ChatMessage, type ChatCompletionResult } from '../ai/client.ts'
import type { QueryExecutor } from '../ai/db.ts'
import { AiError } from '../ai/errors.ts'
import { silentLogger, type Logger } from '../ai/logger.ts'
import { FEATURE_DEFAULTS } from '../ai/models.ts'
import { chatSystemPrompt, type Locale } from '../ai/prompts/index.ts'
import { QuotaContentionError, QuotaExceededError, consumeQuota, localDay, recordTokens, type QuotaStatus } from '../ai/quota.ts'
import { dispatchToolCall, toolDefinitions, toolResultMessage, type LibrarySearchFn } from '../ai/tools.ts'
import { decodeAudio, InvalidAudioError } from './audio.ts'
import { toToolResultPayload, type ChatErrorCode, type ChatEvent } from './contract.ts'
import { autoTitle, HISTORY_LIMIT, historyToMessages } from './conversation.ts'
import type { AthleteProfile, ChatStore, StoredToolResult, ThreadRow } from './store.ts'

/** Model rounds per turn; the last one may not call tools, so every turn ends with text. */
export const MAX_TOOL_ROUNDS = 4

export type ChatAi = Pick<AiClient, 'streamChatCompletion' | 'transcribe'>

export interface ChatDeps {
  store: ChatStore
  /** Service-role executor for quota and tools (tools wrap it in `scopedExecutor`). */
  db: QueryExecutor
  /** Created on first use so thread actions work without the NaN key. */
  ai: () => ChatAi
  now?: () => Date
  logger?: Logger
  searchLibrary?: LibrarySearchFn
}

export interface TurnInput {
  athleteId: string
  threadId?: string
  message: string
  locale: Locale
  audio?: { base64: string; mimeType?: string }
  retry?: boolean
}

export type Emit = (event: ChatEvent) => void

export class TurnError extends Error {
  readonly code: ChatErrorCode
  constructor(code: ChatErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const DEFAULT_PROFILE: AthleteProfile = {
  locale: 'es',
  timezone: 'Europe/Madrid',
  facts: {
    sports: [],
    primarySport: null,
    hrMax: null,
    restingHr: null,
    ftpW: null,
    runThresholdPaceSPerKm: null,
    weightKg: null,
    units: 'metric',
  },
}

function quotaError(error: unknown): TurnError | null {
  if (error instanceof QuotaExceededError) {
    return new TurnError('quota_exceeded', `daily chat limit reached (${error.limit}); available again on ${error.resetsOn}`)
  }
  if (error instanceof QuotaContentionError) return new TurnError('busy', 'too many requests at once, try again')
  return null
}

/** Takes one chat unit; throws TurnError on a full quota. */
export async function takeChatQuota(deps: ChatDeps, athleteId: string, timeZone: string): Promise<QuotaStatus> {
  try {
    return await consumeQuota(deps.db, { athleteId, feature: 'chat', timeZone, now: deps.now?.() })
  } catch (error) {
    throw quotaError(error) ?? error
  }
}

/** Transcribes a dictation clip (Whisper). Throws TurnError for bad audio or provider failure. */
export async function transcribeClip(
  deps: ChatDeps,
  audio: { base64: string; mimeType?: string },
  locale: Locale,
  signal?: AbortSignal,
): Promise<string> {
  let decoded: { audio: Blob; filename: string }
  try {
    decoded = decodeAudio(audio.base64, audio.mimeType)
  } catch (error) {
    if (error instanceof InvalidAudioError) throw new TurnError('invalid_audio', error.message)
    throw error
  }
  try {
    const result = await deps.ai().transcribe({ ...decoded, language: locale }, { signal })
    return result.text.replace(/\s+/g, ' ').trim()
  } catch (error) {
    if (error instanceof AiError && error.kind === 'invalid_request') throw new TurnError('invalid_audio', error.message)
    if (error instanceof AiError && error.kind === 'aborted') throw error
    throw new TurnError('transcription_failed', 'the recording could not be transcribed')
  }
}

function aiErrorCode(error: AiError): ChatErrorCode {
  return error.kind === 'timeout' ? 'ai_timeout' : 'ai_unavailable'
}

/**
 * Runs one turn and reports progress through `emit`. Never throws for expected failures: they
 * become one `error` event. A caller abort (browser closed the stream) ends the turn quietly and
 * keeps the partial answer in the thread.
 */
export async function runChatTurn(deps: ChatDeps, input: TurnInput, emit: Emit, signal?: AbortSignal): Promise<void> {
  const logger = deps.logger ?? silentLogger
  const { store } = deps
  const { athleteId, locale } = input
  let thread: ThreadRow | null = null
  let answer = ''
  let quota: QuotaStatus | null = null

  try {
    if (input.threadId) {
      thread = await store.getThread(athleteId, input.threadId)
      if (!thread) throw new TurnError('not_found', 'thread not found')
    }
    const profile = (await store.loadAthlete(athleteId)) ?? DEFAULT_PROFILE
    quota = await takeChatQuota(deps, athleteId, profile.timezone)

    let text = input.message.trim()
    if (input.audio) {
      text = await transcribeClip(deps, input.audio, locale, signal)
      if (!text) throw new TurnError('empty_transcript', 'nothing was heard in the recording')
      emit({ type: 'transcript', text })
    }

    if (!thread) {
      thread = await store.createThread(athleteId, autoTitle(text))
    } else if (!thread.title) {
      const title = autoTitle(text)
      await store.setThreadTitle(athleteId, thread.id, title)
      thread = { ...thread, title }
    }
    const threadId = thread.id
    emit({ type: 'thread', threadId, title: thread.title })

    const history = await store.recentMessages(athleteId, threadId, HISTORY_LIMIT)
    const last = history[history.length - 1]
    const reuse = input.retry === true && last?.role === 'user' && last.content === text
    if (!reuse) {
      const saved = await store.insertMessage(athleteId, { threadId, role: 'user', content: text })
      history.push({ id: saved.id, role: 'user', content: text, tool_calls: null, tool_results: null, created_at: '' })
      if (history.length > HISTORY_LIMIT) history.shift()
    }

    const defaults = FEATURE_DEFAULTS.chat
    const system = chatSystemPrompt({
      locale,
      today: localDay(deps.now?.() ?? new Date(), profile.timezone),
      timeZone: profile.timezone,
      athlete: profile.facts,
    })
    const messages: ChatMessage[] = [
      { role: 'system', content: system.text },
      ...historyToMessages(history, defaults.maxInputTokens),
    ]
    const tools = toolDefinitions()
    let tokensIn = 0
    let tokensOut = 0
    let model: string | null = null

    for (let round = 1; round <= MAX_TOOL_ROUNDS; round++) {
      const lastRound = round === MAX_TOOL_ROUNDS
      const stream = deps.ai().streamChatCompletion(
        {
          messages,
          model: defaults.model,
          tools,
          toolChoice: lastRound ? 'none' : 'auto',
          temperature: defaults.temperature,
          maxTokens: defaults.maxTokens,
          reasoningEffort: defaults.reasoningEffort,
        },
        { signal },
      )
      const result: ChatCompletionResult = await accumulateChatStream(stream, (delta) => {
        answer += delta
        emit({ type: 'delta', text: delta })
      })
      tokensIn += result.usage?.promptTokens ?? 0
      tokensOut += result.usage?.completionTokens ?? 0
      model = result.model ?? model

      const calls = lastRound ? [] : result.toolCalls
      if (calls.length === 0) {
        const saved = await store.insertMessage(athleteId, {
          threadId,
          role: 'assistant',
          content: result.content ?? '',
          tokensIn,
          tokensOut,
          model,
        })
        answer = ''
        await recordTokens(deps.db, { athleteId, feature: 'chat', day: quota.day, tokensIn, tokensOut }).catch(() => false)
        emit({ type: 'usage', tokensIn, tokensOut, model })
        emit({ type: 'done', messageId: saved.id, threadId })
        return
      }

      await store.insertMessage(athleteId, {
        threadId,
        role: 'assistant',
        content: result.content ?? '',
        toolCalls: calls,
        model,
      })
      answer = ''
      messages.push({ role: 'assistant', content: result.content, tool_calls: calls })

      for (const call of calls) {
        const outcome = await dispatchToolCall(call.function, {
          athleteId,
          db: deps.db,
          locale,
          searchLibrary: deps.searchLibrary,
        })
        const payload = toToolResultPayload(outcome)
        const stored: StoredToolResult = { tool_call_id: call.id, name: call.function.name, result: payload }
        if (outcome.ok && outcome.proposal) stored.proposal = outcome.proposal
        const toolMessage = toolResultMessage(call.id, outcome)
        await store.insertMessage(athleteId, {
          threadId,
          role: 'tool',
          content: typeof toolMessage.content === 'string' ? toolMessage.content : '',
          toolResults: stored,
        })
        messages.push(toolMessage)
        emit({ type: 'tool_result', toolCallId: call.id, name: call.function.name, result: payload })
        if (stored.proposal) emit({ type: 'proposal', toolCallId: call.id, name: call.function.name, proposal: stored.proposal })
      }
      if (signal?.aborted) throw new AiError('request aborted by caller', { kind: 'aborted' })
    }
  } catch (error) {
    if ((error instanceof AiError && error.kind === 'aborted') || signal?.aborted) {
      if (thread && answer.trim()) {
        await store.insertMessage(athleteId, { threadId: thread.id, role: 'assistant', content: answer }).catch(() => undefined)
      }
      logger.info('chat.aborted', { athlete_id: athleteId })
      return
    }
    if (error instanceof TurnError) {
      emit({ type: 'error', code: error.code, message: error.message })
      return
    }
    if (error instanceof AiError) {
      logger.warn('chat.ai_failed', { kind: error.kind, status: error.status, provider_code: error.providerCode })
      emit({ type: 'error', code: aiErrorCode(error), message: 'the assistant is not available right now' })
      return
    }
    logger.error('chat.failed', { error: error instanceof Error ? error.name : 'unknown' })
    emit({ type: 'error', code: 'internal', message: 'something went wrong' })
  }
}

