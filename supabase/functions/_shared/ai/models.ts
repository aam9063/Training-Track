// Single source of model ids, per-feature defaults and budgets for the NaN Builders API.
// Facts marked [docs] were read on https://nan.builders/docs/models and /docs/examples
// (2026-12-18). Everything else is an app choice, tunable here.

export const NAN_DEFAULT_API_BASE = 'https://api.nan.builders/v1' // [docs]

/** Chat, plan generation and metrics analysis all use this model (S7). [docs] */
export const CHAT_MODEL = 'deepseek-v4-flash'
/** [docs] 4096-dim vectors, max input 32K tokens, no documented `dimensions` parameter. */
export const EMBEDDING_MODEL = 'qwen3-embedding'
export const EMBEDDING_DIMENSIONS = 4096
export const EMBEDDING_MAX_INPUT_TOKENS = 32_000
/** App choice: inputs per /embeddings request (the docs set no batch limit). */
export const EMBEDDING_BATCH_SIZE = 32
/** [docs] model id `rerank` (Qwen3-Reranker-8B) on POST /v1/rerank. */
export const RERANK_MODEL = 'rerank'
/** [docs] faster-whisper large-v3, auto language detection, 25 MB per file, 180 s proxy timeout. */
export const STT_MODEL = 'whisper'
export const STT_MAX_FILE_BYTES = 25 * 1024 * 1024
/** [docs] kokoro v1.0 voices: af_heart (English), ef_dora / em_alex (Spanish). */
export const TTS_MODEL = 'kokoro'
export const TTS_VOICES = { es: 'ef_dora', en: 'af_heart' } as const

/** [docs] values accepted on deepseek-v4-flash; `none` turns reasoning off, default is `high`.
 * Lower values are hints, not caps. */
export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

/** [docs] model limits for deepseek-v4-flash. */
export const MODEL_CONTEXT_TOKENS = 1_000_000
export const MODEL_MAX_OUTPUT_TOKENS = 393_216
/** [docs] a non-streamed request must finish within 120 s or the gateway answers 524. */
export const GATEWAY_NON_STREAM_LIMIT_MS = 120_000

export type AiFeature = 'chat' | 'plan' | 'analysis' | 'embedding'

export interface FeatureDefaults {
  model: string
  reasoningEffort: ReasoningEffort
  temperature: number
  /** Reasoning tokens count inside this budget [docs]. */
  maxTokens: number
  /** Budget for the prompt we build (history, tool results, library candidates). App choice. */
  maxInputTokens: number
  /** Per-attempt timeout. For streams it bounds the wait for response headers. */
  timeoutMs: number
}

// App choices. Chat streams, so reasoning is allowed but kept low for latency; analysis only
// explains numbers computed in code, so reasoning is off; plans reason a little more.
export const FEATURE_DEFAULTS: Readonly<Record<Exclude<AiFeature, 'embedding'>, FeatureDefaults>> = {
  chat: {
    model: CHAT_MODEL,
    reasoningEffort: 'low',
    temperature: 0.4,
    maxTokens: 4_096,
    maxInputTokens: 32_000,
    timeoutMs: 30_000,
  },
  plan: {
    model: CHAT_MODEL,
    reasoningEffort: 'medium',
    temperature: 0.2,
    maxTokens: 16_000,
    maxInputTokens: 48_000,
    timeoutMs: 110_000,
  },
  analysis: {
    model: CHAT_MODEL,
    reasoningEffort: 'none',
    temperature: 0.3,
    maxTokens: 1_500,
    maxInputTokens: 12_000,
    timeoutMs: 45_000,
  },
}

/** App choices for the non-chat endpoints. */
export const ENDPOINT_TIMEOUTS_MS = {
  embeddings: 30_000,
  rerank: 20_000,
  transcription: 180_000, // [docs] proxy limit
  speech: 30_000,
  /** Max silence between two SSE chunks before a stream is aborted. */
  streamIdle: 60_000,
} as const

/** Rough token estimate (chars / 4) for budget trimming; never used for billing. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}
