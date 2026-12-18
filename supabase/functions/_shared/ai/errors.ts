// The one error class of the provider client. Quota and structured-output failures have their
// own classes in quota.ts and validate.ts because callers handle them differently.

export type AiErrorKind =
  | 'config' // missing or invalid NAN_API_* configuration
  | 'invalid_request' // rejected locally before calling the provider (documented 400 cases)
  | 'http' // provider answered with a non-2xx status
  | 'timeout' // our AbortController fired (request or stream idle timeout)
  | 'aborted' // the caller's AbortSignal fired
  | 'network' // fetch rejected (DNS, reset, TLS...) after every retry
  | 'parse' // the provider answered 2xx with a body we cannot read
  | 'truncated' // finish_reason "length" with no usable content

export interface AiErrorInit {
  kind: AiErrorKind
  status?: number | null
  providerCode?: string | null
  retryable?: boolean
  attempts?: number
  cause?: unknown
}

export class AiError extends Error {
  readonly kind: AiErrorKind
  /** HTTP status from the provider, null when the request never got a response. */
  readonly status: number | null
  /** `error.code` (or `error.type`) from the provider body, or a local code. */
  readonly providerCode: string | null
  readonly retryable: boolean
  /** Number of HTTP attempts made before giving up (0 for local failures). */
  readonly attempts: number

  constructor(message: string, init: AiErrorInit) {
    super(message, init.cause === undefined ? undefined : { cause: init.cause })
    this.name = 'AiError'
    this.kind = init.kind
    this.status = init.status ?? null
    this.providerCode = init.providerCode ?? null
    this.retryable = init.retryable ?? false
    this.attempts = init.attempts ?? 0
  }
}

export function isAiError(value: unknown): value is AiError {
  return value instanceof AiError
}
