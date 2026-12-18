import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { FiArrowRight, FiMic, FiSquare, FiX } from 'react-icons/fi'
import { cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import type { DictationEnv } from '../model/dictation'
import { useMediaQuery } from '../model/useMediaQuery'
import { DictationButton, type DictationHandle, type DictationState } from './DictationButton'

export interface ComposerProps {
  value: string
  onChange: (value: string) => void
  onSend: (text: string) => void
  onStop: () => void
  streaming: boolean
  /** Sending is blocked (offline); typing and dictation still work. */
  sendDisabled?: boolean
  /** Server transcription for the recorder fallback. */
  transcribe?: (audio: { base64: string; mimeType: string }) => Promise<string>
  onDictationError?: (kind: 'denied' | 'failed') => void
  dictationEnv?: DictationEnv
}

interface Review {
  text: string
  startedAt: number
  endedAt: number | null
}

const roundButton = cx(
  'flex size-12 shrink-0 items-center justify-center rounded-full transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

const actionButton = cx(
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-control px-4 text-base font-semibold transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Composer pill: text input, mic and send/stop. Dictation opens a review card above the pill with
 * the live transcript; it stays editable and is only sent when the athlete presses "Enviar".
 * Audio is never stored: the recorder fallback hands the clip to `transcribe` and drops it.
 */
export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  sendDisabled = false,
  transcribe,
  onDictationError,
  dictationEnv,
}: ComposerProps) {
  const { t } = useI18n()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const dictationRef = useRef<DictationHandle>(null)
  const baseRef = useRef('')
  const valueRef = useRef(value)
  const reviewRef = useRef<Review | null>(null)
  const restartRef = useRef(false)
  const [dictation, setDictation] = useState<DictationState>('idle')
  const [review, setReview] = useState<Review | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    valueRef.current = value
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [value])

  useEffect(() => {
    reviewRef.current = review
  }, [review])

  const capturing = dictation === 'listening' || dictation === 'recording'

  useEffect(() => {
    if (!capturing) return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [capturing])

  const withBase = (text: string) => {
    const base = baseRef.current
    if (!text) return base
    return base ? `${base} ${text}` : text
  }

  const onDictationState = (next: DictationState) => {
    setDictation(next)
    const at = Date.now()
    setNow(at)
    if (next === 'listening' || next === 'recording') {
      if (reviewRef.current === null) baseRef.current = valueRef.current.trimEnd()
      setReview({ text: baseRef.current, startedAt: at, endedAt: null })
    } else if (next === 'transcribing') {
      setReview((r) => (r ? { ...r, endedAt: r.endedAt ?? at } : r))
    } else if (restartRef.current) {
      restartRef.current = false
      window.setTimeout(() => dictationRef.current?.start(), 0)
    } else {
      setReview((r) => (r && r.text.trim() ? { ...r, endedAt: r.endedAt ?? at } : null))
    }
  }

  const setReviewText = (text: string) =>
    setReview((r) => (r ? { ...r, text } : { text, startedAt: Date.now(), endedAt: Date.now() }))

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (streaming || sendDisabled || !value.trim()) return
    dictationRef.current?.stop()
    onSend(value)
  }

  const sendReview = () => {
    const text = review?.text ?? ''
    if (streaming || sendDisabled || !text.trim()) return
    dictationRef.current?.stop()
    setReview(null)
    onSend(text)
  }

  const recordAgain = () => {
    baseRef.current = ''
    setReview((r) => (r ? { ...r, text: '' } : r))
    if (capturing) {
      restartRef.current = true
      dictationRef.current?.stop()
    } else {
      dictationRef.current?.start()
    }
  }

  const closeReview = () => {
    dictationRef.current?.stop()
    if (review?.text.trim()) onChange(review.text)
    setReview(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
  }

  const hint =
    dictation === 'listening'
      ? t('chat.composer.listening')
      : dictation === 'recording'
        ? t('chat.composer.recording')
        : dictation === 'transcribing'
          ? t('chat.composer.transcribing')
          : null

  const elapsed = review ? ((review.endedAt ?? Math.max(now, review.startedAt)) - review.startedAt) / 1000 : 0
  const hasText = value.trim() !== ''

  return (
    <div className="relative">
      {review ? (
        <section
          aria-label={t('chat.review.title')}
          className="absolute inset-x-0 bottom-full z-10 mb-3 flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-overlay sm:p-5"
        >
          <header className="flex items-center gap-2 text-sm text-ink-soft">
            <FiMic className="size-4 shrink-0" aria-hidden />
            <h2 className="min-w-0 flex-1 truncate font-normal">{hint ?? t('chat.review.title')}</h2>
            <span className="num shrink-0" aria-label={t('chat.review.duration')}>
              {clock(elapsed)}
            </span>
            <button
              type="button"
              onClick={closeReview}
              aria-label={t('chat.review.close')}
              className="-mr-2 flex size-9 items-center justify-center rounded-control text-ink-muted hover:bg-sunken hover:text-ink"
            >
              <FiX className="size-4" aria-hidden />
            </button>
          </header>
          <label htmlFor="chat-review" className="sr-only">
            {t('chat.review.label')}
          </label>
          <textarea
            id="chat-review"
            rows={3}
            value={review.text}
            placeholder={capturing ? t('chat.review.placeholder') : undefined}
            onChange={(event) => {
              // Typing takes over from dictation so the edit is not overwritten by the next result.
              if (dictation === 'listening') dictationRef.current?.stop()
              setReviewText(event.target.value)
            }}
            className={cx(
              'min-h-24 w-full resize-none rounded-control border border-line bg-paper px-4 py-3 text-base leading-relaxed text-ink',
              'placeholder:text-ink-muted focus:border-accent-strong focus:outline-none',
            )}
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={recordAgain}
              disabled={dictation === 'transcribing'}
              className={cx(actionButton, 'border border-line-strong bg-paper text-ink hover:bg-sunken')}
            >
              {t('chat.review.again')}
            </button>
            <button
              type="button"
              onClick={sendReview}
              disabled={streaming || sendDisabled || !review.text.trim()}
              className={cx(actionButton, 'bg-accent-strong text-on-accent hover:bg-accent-hover')}
            >
              {t('chat.review.send')}
            </button>
          </div>
        </section>
      ) : null}

      <form onSubmit={submit} className="flex items-center gap-2 rounded-full border border-line bg-paper py-1.5 pl-5 pr-1.5 shadow-scene lg:shadow-none">
        <label htmlFor="chat-composer" className="sr-only">
          {t('chat.composer.label')}
        </label>
        <textarea
          id="chat-composer"
          ref={textareaRef}
          rows={1}
          value={value}
          placeholder={desktop ? t('chat.composer.placeholderLong') : t('chat.composer.placeholder')}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby="chat-composer-hint"
          className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <DictationButton
          ref={dictationRef}
          env={dictationEnv}
          disabled={streaming}
          onStateChange={onDictationState}
          onTranscript={(text) => setReviewText(withBase(text))}
          onAudio={
            transcribe
              ? async (audio) => {
                  const text = await transcribe(audio)
                  setReviewText(withBase(text))
                }
              : undefined
          }
          onError={(kind) => {
            setReview((r) => (r && r.text.trim() && r.text !== baseRef.current ? r : null))
            onDictationError?.(kind)
          }}
        />
        {streaming ? (
          <button type="button" onClick={onStop} aria-label={t('chat.composer.stop')} className={cx(roundButton, 'bg-sunken text-ink hover:bg-line')}>
            <FiSquare className="size-4" aria-hidden />
          </button>
        ) : (
          <button
            type="submit"
            disabled={sendDisabled || !hasText}
            aria-label={t('chat.composer.send')}
            className={cx(roundButton, 'bg-accent-strong text-on-accent hover:bg-accent-hover', hasText ? 'flex' : 'hidden lg:flex')}
          >
            <FiArrowRight className="size-5" aria-hidden />
          </button>
        )}
      </form>
      <p id="chat-composer-hint" role="status" className="sr-only">
        {hint ?? ''}
      </p>
      <p className="hidden px-1 pt-2 text-sm text-ink-soft lg:block">{t('chat.composer.caption')}</p>
    </div>
  )
}
