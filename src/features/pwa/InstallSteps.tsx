import type { ComponentType } from 'react'
import { FiMenu, FiPlusSquare, FiShare } from 'react-icons/fi'
import { useI18n, type MessageKey } from '../../shared/i18n'

export interface InstallStep {
  before: string
  strong?: string
  after?: string
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
}

/** Numbered rows with ink circles, thin dividers and an optional green icon on the right. */
export function InstallStepList({ steps }: { steps: InstallStep[] }) {
  return (
    <ol className="flex flex-col border-y border-line">
      {steps.map((step, index) => {
        const Icon = step.icon
        return (
          <li key={`${index}-${step.before}`} className="flex min-h-16 items-center gap-4 border-b border-line py-3 last:border-b-0">
            <span aria-hidden="true" className="num flex size-9 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-bold text-on-forest">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 text-base text-ink">
              {step.before}
              {step.strong ? <strong className="font-bold">{step.strong}</strong> : null}
              {step.after}
            </span>
            {Icon ? <Icon className="size-6 shrink-0 text-accent-strong" aria-hidden /> : null}
          </li>
        )
      })}
    </ol>
  )
}

function useSteps(rows: Array<[MessageKey, MessageKey | null, MessageKey | null, InstallStep['icon']]>): InstallStep[] {
  const { t } = useI18n()
  return rows.map(([before, strong, after, icon]) => ({
    before: t(before),
    strong: strong ? t(strong) : undefined,
    after: after ? t(after) : undefined,
    icon,
  }))
}

/** iPhone: Safari → Compartir → Añadir a pantalla de inicio → open from the new icon. */
export function IosInstallSteps() {
  const steps = useSteps([
    ['install.iosStep1Before', 'install.iosStep1Strong', 'install.iosStep1After', FiShare],
    ['install.iosStep2Before', 'install.iosStep2Strong', 'install.iosStep2After', FiPlusSquare],
    ['install.iosStep3', null, null, undefined],
  ])
  return <InstallStepList steps={steps} />
}

/** Android: Chrome → browser menu → Instalar app. */
export function AndroidInstallSteps() {
  const steps = useSteps([
    ['install.androidStep1Before', 'install.androidStep1Strong', 'install.androidStep1After', undefined],
    ['install.androidStep2Before', 'install.androidStep2Strong', 'install.androidStep2After', FiMenu],
    ['install.androidStep3Before', 'install.androidStep3Strong', 'install.androidStep3After', FiPlusSquare],
  ])
  return <InstallStepList steps={steps} />
}
