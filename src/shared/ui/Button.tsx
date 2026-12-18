import { forwardRef } from 'react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { buttonClass, type ButtonShape, type ButtonSize, type ButtonVariant } from './buttonClass'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual weight. `primary` is the single green action on a surface; `terracotta` is the landing hero CTA. */
  variant?: ButtonVariant
  /** `md` and `lg` keep a 44 px+ touch target. */
  size?: ButtonSize
  /** `pill` is fully rounded (landing header and CTA band). */
  shape?: ButtonShape
  /** Shows a spinner, sets `aria-busy` and blocks clicks while keeping the label. */
  loading?: boolean
  /** Optional icon rendered before the label. */
  leadingIcon?: ReactNode
}

/**
 * Button primitive. Token-only styling, rounded-control radius (or pill), no shadow.
 * Defaults to `type="button"` so it never submits a form by accident.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', shape = 'control', loading = false, leadingIcon, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, shape, className })}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          data-testid="button-spinner"
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      ) : (
        leadingIcon
      )}
      {children}
    </button>
  )
})
