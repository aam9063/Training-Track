import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { FiX } from 'react-icons/fi'
import { useI18n } from '../../../shared/i18n'

export interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
}

/** Bottom sheet on mobile, centred dialog on desktop. Escape and the backdrop close it. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const { t } = useI18n()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panelRef.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-sheet-close])')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center lg:items-center">
      <button type="button" aria-label={t('common.close')} onClick={onClose} className="absolute inset-0 bg-ink/40" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[90dvh] w-full max-w-xl flex-col gap-5 overflow-y-auto rounded-t-panel bg-paper p-6 pb-[calc(24px+env(safe-area-inset-bottom))] shadow-overlay lg:rounded-panel lg:p-8"
      >
        <span aria-hidden className="mx-auto -mt-2 h-1.5 w-12 shrink-0 rounded-full bg-line lg:hidden" />
        <header className="flex items-center justify-between gap-3">
          <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
          <button
            type="button"
            data-sheet-close
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-sunken hover:text-ink"
          >
            <FiX className="size-5" aria-hidden />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}
