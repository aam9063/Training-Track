import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cx } from './cx'

interface FieldBaseProps {
  /** Visible label, always rendered and linked to the control. */
  label: string
  /** Helper text shown under the control while there is no error. */
  hint?: string
  /** Error text. Marks the control `aria-invalid` and is announced through `aria-describedby`. */
  error?: string
  /** Extra classes for the wrapper. */
  className?: string
}

type InputFieldProps = FieldBaseProps & {
  as?: 'input'
  /** Element rendered inside the input on the right, e.g. a show-password button. */
  trailing?: ReactNode
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>
type TextareaFieldProps = FieldBaseProps & { as: 'textarea' } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>
type SelectFieldProps = FieldBaseProps & { as: 'select'; children: ReactNode } & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>

export type FieldProps = InputFieldProps | TextareaFieldProps | SelectFieldProps

const controlClasses = cx(
  'w-full rounded-control bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted',
  'border border-line-strong transition-colors',
  'focus:border-accent-strong focus:outline-none',
  'disabled:cursor-not-allowed disabled:opacity-60',
  'aria-[invalid=true]:border-danger',
)

/**
 * Labelled form control (input, textarea or select) with hint and error text.
 * The control gets `aria-describedby` pointing at the visible hint/error and
 * `aria-invalid` when `error` is set.
 */
export function Field(props: FieldProps) {
  const autoId = useId()
  const id = props.id ?? `field-${autoId}`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [props.error ? errorId : props.hint ? hintId : null, props['aria-describedby']]
    .filter(Boolean)
    .join(' ') || undefined
  const a11y = { id, 'aria-describedby': describedBy, 'aria-invalid': props.error ? true : undefined }

  let control: ReactNode
  if (props.as === 'textarea') {
    const { as: _as, label: _l, hint: _h, error: _e, className: _c, ...rest } = props
    control = <textarea {...rest} {...a11y} className={cx(controlClasses, 'min-h-28 py-3')} />
  } else if (props.as === 'select') {
    const { as: _as, label: _l, hint: _h, error: _e, className: _c, children, ...rest } = props
    control = (
      <select {...rest} {...a11y} className={cx(controlClasses, 'h-12')}>
        {children}
      </select>
    )
  } else {
    const { as: _as, label: _l, hint: _h, error: _e, className: _c, trailing, ...rest } = props
    const input = <input {...rest} {...a11y} className={cx(controlClasses, 'h-12', trailing ? 'pr-12' : null)} />
    control = trailing ? (
      <div className="relative">
        {input}
        <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
      </div>
    ) : (
      input
    )
  }

  return (
    <div className={cx('flex flex-col gap-1.5', props.className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {props.label}
      </label>
      {control}
      {props.error ? (
        <p id={errorId} className="text-sm text-danger">
          {props.error}
        </p>
      ) : props.hint ? (
        <p id={hintId} className="text-sm text-ink-muted">
          {props.hint}
        </p>
      ) : null}
    </div>
  )
}
