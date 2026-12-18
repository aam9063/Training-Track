import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { FiArrowUp, FiSquare } from 'react-icons/fi'
import { cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import type { DictationEnv } from '../model/dictation'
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

const iconButton = cx(
  'flex size-11 shrink-0 items-center justify-center rounded-control transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

/**
 * Floating composer: auto-growing textarea, mic and send/stop. While dictating, the live
 * transcript is written into the textarea after any text already there; it stays editable and is
 * only sent when the athlete presses send.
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
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const dictationRef = useRef<DictationHandle>(null)
  const baseRef = useRef('')
  const valueRef = useRef(value)
  const [dictation, setDictation] = useState<DictationState>('idle')

  useEffect(() => {
    valueRef.current = value
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [value])

  const withBase = (text: string) => {
    const base = baseRef.current
    if (!text) return base
    return base ? `${base} ${text}` : text
  }

  const onDictationState = (next: DictationState) => {
    if (next === 'listening' || next === 'recording') baseRef.current = valueRef.current.trimEnd()
    setDictation(next)
  }

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (streaming || sendDisabled || !value.trim()) return
    dictationRef.current?.stop()
    onSend(value)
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

  return (
    <form onSubmit={submit} className="rounded-panel bg-surface p-2 shadow-scene">
      <div className="flex items-end gap-2">
        <label htmlFor="chat-composer" className="sr-only">
          {t('chat.composer.label')}
        </label>
        <textarea
          id="chat-composer"
          ref={textareaRef}
          rows={1}
          value={value}
          placeholder={t('chat.composer.placeholder')}
          onChange={(event) => {
            // Typing takes over from dictation so the edit is not overwritten by the next result.
            if (dictation === 'listening') dictationRef.current?.stop()
            onChange(event.target.value)
          }}
          onKeyDown={onKeyDown}
          aria-describedby={hint ? 'chat-composer-hint' : undefined}
          className={cx(
            'max-h-40 min-h-11 flex-1 resize-none rounded-control bg-sunken px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted',
            'border border-transparent focus:border-accent focus:bg-surface focus:outline-none',
          )}
        />
        <DictationButton
          ref={dictationRef}
          env={dictationEnv}
          disabled={streaming}
          onStateChange={onDictationState}
          onTranscript={(text) => onChange(withBase(text))}
          onAudio={
            transcribe
              ? async (audio) => {
                  const text = await transcribe(audio)
                  onChange(withBase(text))
                }
              : undefined
          }
          onError={onDictationError}
        />
        {streaming ? (
          <button type="button" onClick={onStop} aria-label={t('chat.composer.stop')} className={cx(iconButton, 'bg-sunken text-ink hover:bg-line')}>
            <FiSquare className="size-4" aria-hidden />
          </button>
        ) : (
          <button
            type="submit"
            disabled={sendDisabled || !value.trim()}
            aria-label={t('chat.composer.send')}
            className={cx(iconButton, 'bg-accent-strong text-on-accent hover:bg-accent-hover')}
          >
            <FiArrowUp className="size-5" aria-hidden />
          </button>
        )}
      </div>
      <p id="chat-composer-hint" role="status" className={cx('px-2 pt-1.5 text-xs text-ink-muted', hint ? null : 'sr-only')}>
        {hint ?? ''}
      </p>
    </form>
  )
}
