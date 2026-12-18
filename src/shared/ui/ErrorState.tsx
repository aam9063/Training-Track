import { FiAlertTriangle } from 'react-icons/fi'
import { Button } from './Button'

export interface ErrorStateProps {
  /** What went wrong, in the product's words. */
  title: string
  /** How to recover. */
  description?: string
  /** When set, renders a retry button. */
  onRetry?: () => void
  retryLabel?: string
  /** Shows the retry button in its loading state. */
  retrying?: boolean
}

/**
 * Error state announced to assistive tech (role="alert"), naming the problem
 * and the recovery, with an optional retry action.
 */
export function ErrorState({ title, description, onRetry, retryLabel = 'Reintentar', retrying = false }: ErrorStateProps) {
  return (
    <section role="alert" className="flex flex-col items-start gap-3 rounded-panel bg-danger-surface p-6">
      <span className="flex size-11 items-center justify-center rounded-control bg-surface text-danger">
        <FiAlertTriangle className="size-5" aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {description ? <p className="max-w-[60ch] text-sm text-ink-soft">{description}</p> : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry} loading={retrying}>
          {retryLabel}
        </Button>
      ) : null}
    </section>
  )
}
