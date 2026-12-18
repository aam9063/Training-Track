import { FcGoogle } from 'react-icons/fc'
import { FiEye, FiEyeOff } from 'react-icons/fi'
import { useI18n } from '../../../shared/i18n'
import { Button } from '../../../shared/ui'

export interface PasswordToggleProps {
  shown: boolean
  onToggle: () => void
}

/** Show/hide button rendered inside a password Field (`trailing`). */
export function PasswordToggle({ shown, onToggle }: PasswordToggleProps) {
  const { t } = useI18n()
  const Icon = shown ? FiEyeOff : FiEye
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? t('auth.hidePassword') : t('auth.showPassword')}
      aria-pressed={shown}
      className="flex size-10 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    >
      <Icon className="size-5" aria-hidden />
    </button>
  )
}

export interface GoogleButtonProps {
  onClick: () => void
}

/** Outlined "Continuar con Google" action followed by the "o con tu email" divider. */
export function GoogleButton({ onClick }: GoogleButtonProps) {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-5">
      <Button variant="outline" size="lg" onClick={onClick} leadingIcon={<FcGoogle className="size-5" aria-hidden />} className="w-full">
        {t('auth.google')}
      </Button>
      <div className="flex items-center gap-3 text-sm text-ink-muted">
        <span className="h-px flex-1 bg-line" aria-hidden="true" />
        {t('auth.or')}
        <span className="h-px flex-1 bg-line" aria-hidden="true" />
      </div>
    </div>
  )
}
