// Browser capabilities for dictation. The Web Speech API is preferred (free, live interim text);
// MediaRecorder + server transcription (Whisper) is the fallback where it is missing. Firefox has
// neither speech recognition nor a reason to ship a recorder fallback here, so the mic is hidden.

export interface RecognitionAlternative {
  readonly transcript: string
}

export interface RecognitionResult {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: RecognitionAlternative | undefined
}

export interface RecognitionEvent {
  readonly resultIndex: number
  readonly results: { readonly length: number; readonly [index: number]: RecognitionResult | undefined }
}

export interface RecognitionErrorEvent {
  readonly error: string
}

export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

export type RecognitionCtor = new () => Recognition

export interface RecorderLike {
  readonly mimeType: string
  ondataavailable: ((event: { data: Blob }) => void) | null
  onstop: (() => void) | null
  start(): void
  stop(): void
}

export type RecorderCtor = new (stream: MediaStream) => RecorderLike

export interface DictationEnv {
  Recognition: RecognitionCtor | null
  Recorder: RecorderCtor | null
  getUserMedia: ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | null
  userAgent: string
}

export type DictationMode = 'speech' | 'recorder' | 'none'

function ctor<T>(value: unknown): T | null {
  return typeof value === 'function' ? (value as T) : null
}

/** Reads the capabilities of the current browser. */
export function browserDictationEnv(): DictationEnv {
  if (typeof window === 'undefined') return { Recognition: null, Recorder: null, getUserMedia: null, userAgent: '' }
  const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
  return {
    Recognition: ctor<RecognitionCtor>(Reflect.get(window, 'SpeechRecognition') ?? Reflect.get(window, 'webkitSpeechRecognition')),
    Recorder: ctor<RecorderCtor>(Reflect.get(window, 'MediaRecorder')),
    getUserMedia: media?.getUserMedia ? (constraints) => media.getUserMedia(constraints) : null,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  }
}

export function isFirefox(userAgent: string): boolean {
  return /firefox|fxios/i.test(userAgent)
}

export function canRecord(env: DictationEnv): boolean {
  return env.Recorder !== null && env.getUserMedia !== null
}

export function detectDictationMode(env: DictationEnv): DictationMode {
  if (env.Recognition) return 'speech'
  if (isFirefox(env.userAgent)) return 'none'
  return canRecord(env) ? 'recorder' : 'none'
}

/** Speech recognition language for the UI locale. */
export function recognitionLang(locale: 'es' | 'en'): string {
  return locale === 'es' ? 'es-ES' : 'en-US'
}

/** Full transcript so far: every final result plus the current interim one. */
export function transcriptOf(event: RecognitionEvent): string {
  let text = ''
  for (let i = 0; i < event.results.length; i++) text += event.results[i]?.[0]?.transcript ?? ''
  return text.replace(/\s+/g, ' ').trim()
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(blob)
  })
}
