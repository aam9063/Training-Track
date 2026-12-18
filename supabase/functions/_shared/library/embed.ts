// Embedding helper for library chunks: truncates each input to the model token budget and turns
// the vectors into pgvector literals for the halfvec(4096) columns and RPC parameters.

import type { AiClient } from '../ai/client.ts'
import { EMBEDDING_DIMENSIONS, EMBEDDING_MAX_INPUT_TOKENS, EMBEDDING_MODEL } from '../ai/models.ts'

/** Rough character budget: ~4 characters per token. */
export const MAX_EMBED_CHARS = EMBEDDING_MAX_INPUT_TOKENS * 4

export class EmbedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmbedError'
  }
}

export type Embedder = Pick<AiClient, 'embed'>

/** pgvector literal for a vector/halfvec parameter, e.g. `[0.1,0.2,...]`. */
export function toPgVector(vector: readonly number[]): string {
  return `[${vector.map((n) => (Number.isFinite(n) ? n.toString() : '0')).join(',')}]`
}

export interface EmbeddedText {
  vector: string
  model: string
}

export async function embedTexts(ai: Embedder, texts: readonly string[]): Promise<EmbeddedText[]> {
  if (texts.length === 0) return []
  const inputs = texts.map((text) => text.slice(0, MAX_EMBED_CHARS))
  const result = await ai.embed(inputs)
  if (result.embeddings.length !== inputs.length) {
    throw new EmbedError(`expected ${inputs.length} embeddings, got ${result.embeddings.length}`)
  }
  const model = result.model ?? EMBEDDING_MODEL
  return result.embeddings.map((vector) => {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new EmbedError(`expected ${EMBEDDING_DIMENSIONS}-dim embeddings, got ${vector.length}`)
    }
    return { vector: toPgVector(vector), model }
  })
}
