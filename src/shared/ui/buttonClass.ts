import { cx } from './cx'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'terracotta' | 'forest' | 'inverse'
export type ButtonSize = 'sm' | 'md' | 'lg'
export type ButtonShape = 'control' | 'pill'

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-accent-strong text-on-accent hover:bg-accent-hover',
  secondary: 'bg-accent-surface text-accent-strong hover:bg-sunken',
  outline: 'border border-line-strong bg-surface text-ink hover:bg-sunken',
  ghost: 'bg-transparent text-ink-soft hover:bg-sunken hover:text-ink',
  danger: 'bg-danger text-on-danger hover:bg-danger/90',
  terracotta: 'bg-terracotta text-on-terracotta hover:bg-terracotta-hover',
  forest: 'bg-forest text-on-forest hover:bg-forest/90',
  inverse: 'bg-surface text-ink hover:bg-sunken',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-4 text-sm',
  lg: 'h-12 px-5 text-base',
}

export interface ButtonClassOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  shape?: ButtonShape
  className?: string
}

/**
 * Class list of the button primitive. Use it on a router `<Link>` when the action navigates,
 * so a link never wraps a `<button>`.
 */
export function buttonClass({ variant = 'primary', size = 'md', shape = 'control', className }: ButtonClassOptions = {}): string {
  return cx(
    'inline-flex items-center justify-center gap-2 font-semibold transition-colors',
    shape === 'pill' ? 'rounded-full' : 'rounded-control',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    'disabled:cursor-not-allowed disabled:opacity-50',
    variantClasses[variant],
    sizeClasses[size],
    className,
  )
}
