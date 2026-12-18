import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { FiMic, FiSquare } from 'react-icons/fi'
import { cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import {
  blobToBase64,
  browserDictationEnv,
  canRecord,
  detectDictationMode,
  recognitionLang,
  transcriptOf,
  type DictationEnv,
  type DictationMode,
  type Recognition,
  type RecorderLike,
} from '../model/dictation'

export type DictationState = 'idle' | 'listening' | 'recording' | 'transcribing'

export interface DictationButtonProps {
  /** Live transcript of the current dictation (final + interim text so far). */
  onTranscript: (text: string) => void
  /** Recorder fallback: the clip to transcribe server-side. Audio is never stored. */
  onAudio?: (audio: { base64: string; mimeType: string }) => Promise<void>
  onStateChange?: (state: DictationState) => void
  onError?: (kind: 'denied' | 'failed') => void
  disabled?: boolean
  /** Injected in tests; defaults to the browser. */
  env?: DictationEnv
}

export interface DictationHandle {
  /** Starts a new dictation (used by "record again"); no-op while one is running. */
  start(): void
  stop(): void
}

const DENIED = new Set(['not-allowed', 'audio-capture'])
/** Recognition exists but cannot run here (e.g. an installed iOS PWA): use the recorder. */
const UNAVAILABLE = new Set(['service-not-allowed', 'language-not-supported', 'network'])

/**
 * Mic button. With the Web Speech API it streams interim text into the composer while listening;
 * without it (or when it fails to start) it records with MediaRecorder and hands the clip to
 * `onAudio`. Hidden when neither works (Firefox).
 */
export const DictationButton = forwardRef<DictationHandle, DictationButtonProps>(function DictationButton(
  { onTranscript, onAudio, onStateChange, onError, disabled = false, env },
  ref,
) {
  const { t, locale } = useI18n()
  const capabilities = useMemo(() => env ?? browserDictationEnv(), [env])
  const [mode, setMode] = useState<DictationMode>(() => detectDictationMode(capabilities))
  const [state, setState] = useState<DictationState>('idle')
  const recognitionRef = useRef<Recognition | null>(null)
  const recorderRef = useRef<RecorderLike | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const callbacks = useRef({ onTranscript, onAudio, onStateChange, onError })

  useEffect(() => {
    callbacks.current = { onTranscript, onAudio, onStateChange, onError }
  })

  const update = (next: DictationState) => {
    setState(next)
    callbacks.current.onStateChange?.(next)
  }

  const releaseStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }

  useEffect(
    () => () => {
      recognitionRef.current?.abort()
      releaseStream()
    },
    [],
  )

  const startSpeech = () => {
    const Recognition = capabilities.Recognition
    if (!Recognition) return
    const recognition = new Recognition()
    recognition.lang = recognitionLang(locale)
    recognition.continuous = true
    recognition.interimResults = true
    recognition.onresult = (event) => callbacks.current.onTranscript(transcriptOf(event))
    recognition.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      if (UNAVAILABLE.has(event.error) && canRecord(capabilities)) {
        recognitionRef.current = null
        setMode('recorder')
        update('idle')
        callbacks.current.onError?.('failed')
        return
      }
      callbacks.current.onError?.(DENIED.has(event.error) ? 'denied' : 'failed')
    }
    recognition.onend = () => {
      recognitionRef.current = null
      update('idle')
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
      update('listening')
    } catch {
      recognitionRef.current = null
      callbacks.current.onError?.('failed')
    }
  }

  const startRecorder = async () => {
    const { Recorder, getUserMedia } = capabilities
    if (!Recorder || !getUserMedia) return
    let stream: MediaStream
    try {
      stream = await getUserMedia({ audio: true })
    } catch {
      callbacks.current.onError?.('denied')
      return
    }
    streamRef.current = stream
    const recorder = new Recorder(stream)
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      releaseStream()
      recorderRef.current = null
      const mimeType = recorder.mimeType || 'audio/webm'
      const clip = new Blob(chunks, { type: mimeType })
      chunks.length = 0
      if (clip.size === 0 || !callbacks.current.onAudio) {
        update('idle')
        return
      }
      update('transcribing')
      blobToBase64(clip)
        .then((base64) => callbacks.current.onAudio?.({ base64, mimeType }))
        .catch(() => callbacks.current.onError?.('failed'))
        .finally(() => update('idle'))
    }
    recorderRef.current = recorder
    recorder.start()
    update('recording')
  }

  const stop = () => {
    if (recognitionRef.current) recognitionRef.current.stop()
    else if (recorderRef.current) recorderRef.current.stop()
  }

  const active = state === 'listening' || state === 'recording'
  const start = () => {
    if (active || state === 'transcribing' || mode === 'none') return
    if (mode === 'speech') startSpeech()
    else void startRecorder()
  }

  useImperativeHandle(ref, () => ({ start, stop }))

  if (mode === 'none') return null

  const onClick = () => {
    if (active) stop()
    else start()
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || state === 'transcribing'}
      aria-pressed={active}
      aria-label={active ? t('chat.dictation.stop') : t('chat.dictation.start')}
      data-dictation-mode={mode}
      className={cx(
        'flex size-12 shrink-0 items-center justify-center rounded-full transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-50',
        active
          ? 'bg-forest text-on-accent'
          : 'bg-accent-strong text-on-accent hover:bg-accent-hover lg:bg-accent-surface lg:text-accent-strong lg:hover:bg-sunken',
      )}
    >
      {active ? <FiSquare className="size-4" aria-hidden /> : <FiMic className="size-5" aria-hidden />}
    </button>
  )
})
