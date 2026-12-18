import type { ComponentType, ReactNode } from 'react'

export interface EmptyStateProps {
  title: string
  description?: string
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** Primary way out of the empty state, usually a Button. */
  action?: ReactNode
  /** Heading level of the title (defaults to h2). */
  headingLevel?: 2 | 3
}

/**
 * Empty state: says what is missing and offers the next step.
 * Left-aligned with an accent tile icon, not a centred gray glyph.
 */
export function EmptyState({ title, description, icon: Icon, action, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  return (
    <section className="flex flex-col items-start gap-3 py-6">
      {Icon ? (
        <span className="flex size-11 items-center justify-center rounded-control bg-accent-surface text-accent-strong">
          <Icon className="size-5" aria-hidden />
        </span>
      ) : null}
      <div className="flex flex-col gap-1">
        <Heading className="text-lg font-semibold text-ink text-balance">{title}</Heading>
        {description ? <p className="max-w-[60ch] text-sm text-ink-soft">{description}</p> : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </section>
  )
}
