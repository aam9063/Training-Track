import { Button, Field, cx } from '../../../shared/ui'
import { useI18n } from '../../../shared/i18n'
import type { SportOption } from '../api/profileClient'
import {
  PROFILE_SPORTS,
  SEX_OPTIONS,
  SPORT_LABEL,
  formatPaceSeconds,
  toggleSport,
  type ProfileFormErrors,
  type ProfileFormValues,
} from '../model/profileForm'

/** Chip order of the design: Running, Ciclismo, Triatlón, Fuerza. */
const CHIP_ORDER: readonly SportOption[] = ['running', 'cycling', 'triathlon', 'strength']

export interface ProfileDataFormProps {
  form: ProfileFormValues
  errors: ProfileFormErrors
  saving: boolean
  disabled: boolean
  hint: string
  onChange: (values: ProfileFormValues) => void
  onSubmit: () => void
}

/** "Tus datos": sport chips, the six training fields, the remaining personal data folded away, and save. */
export function ProfileDataForm({ form, errors, saving, disabled, hint, onChange, onSubmit }: ProfileDataFormProps) {
  const { t } = useI18n()

  const errorText = (code: string | undefined): string | undefined => {
    if (!code) return undefined
    if (code === 'pace') return t('profile.errorPace')
    if (code === 'not_in_sports') return t('profile.errorPrimary')
    return t('profile.errorRange')
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('profile.sports')}</legend>
        <div className="flex flex-wrap gap-2.5">
          {CHIP_ORDER.map((sport) => {
            const selected = form.sports.includes(sport)
            return (
              <button
                key={sport}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ ...form, sports: toggleSport(form.sports, sport) })}
                className={cx(
                  'min-h-12 rounded-full px-5 text-base font-semibold transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  selected ? 'bg-forest text-on-accent' : 'border border-line-strong bg-paper text-ink hover:bg-sunken',
                )}
              >
                {t(SPORT_LABEL[sport])}
              </button>
            )
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
        <Field type="date" label={t('profile.birthDate')} value={form.birthDate} onChange={(e) => onChange({ ...form, birthDate: e.target.value })} />
        <Field
          type="number"
          inputMode="decimal"
          label={t('profile.weightKg')}
          value={form.weightKg}
          error={errorText(errors.weightKg)}
          onChange={(e) => onChange({ ...form, weightKg: e.target.value })}
        />
        <Field
          type="number"
          inputMode="numeric"
          label={t('profile.hrMaxBpm')}
          value={form.hrMax}
          error={errorText(errors.hrMax)}
          onChange={(e) => onChange({ ...form, hrMax: e.target.value })}
        />
        <Field
          type="number"
          inputMode="numeric"
          label={t('profile.thresholdHrBpm')}
          value={form.thresholdHr}
          error={errorText(errors.thresholdHr)}
          onChange={(e) => onChange({ ...form, thresholdHr: e.target.value })}
        />
        <Field
          label={t('profile.thresholdPace')}
          placeholder={formatPaceSeconds(270)}
          value={form.thresholdPace}
          error={errorText(errors.thresholdPace)}
          onChange={(e) => onChange({ ...form, thresholdPace: e.target.value })}
        />
        <Field
          type="number"
          inputMode="numeric"
          label={t('profile.ftpW')}
          value={form.ftpW}
          error={errorText(errors.ftpW)}
          onChange={(e) => onChange({ ...form, ftpW: e.target.value })}
        />
      </div>

      <details className="group rounded-control border border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-ink">{t('profile.moreData')}</summary>
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 pt-4 sm:grid-cols-2">
          <Field label={t('profile.firstName')} value={form.firstName} onChange={(e) => onChange({ ...form, firstName: e.target.value })} />
          <Field label={t('profile.lastName')} value={form.lastName} onChange={(e) => onChange({ ...form, lastName: e.target.value })} />
          <Field as="select" label={t('profile.sex')} value={form.sex} onChange={(e) => onChange({ ...form, sex: e.target.value })}>
            <option value="">{t('profile.sexUnset')}</option>
            {SEX_OPTIONS.map((sex) => (
              <option key={sex} value={sex}>
                {t(sex === 'female' ? 'profile.sexFemale' : sex === 'male' ? 'profile.sexMale' : 'profile.sexOther')}
              </option>
            ))}
          </Field>
          <Field
            type="number"
            inputMode="decimal"
            label={t('profile.heightCm')}
            value={form.heightCm}
            error={errorText(errors.heightCm)}
            onChange={(e) => onChange({ ...form, heightCm: e.target.value })}
          />
          <Field
            type="number"
            inputMode="numeric"
            label={t('profile.restingHr')}
            value={form.restingHr}
            error={errorText(errors.restingHr)}
            onChange={(e) => onChange({ ...form, restingHr: e.target.value })}
          />
          <Field as="select" label={t('profile.primarySport')} value={form.primarySport} error={errorText(errors.primarySport)} onChange={(e) => onChange({ ...form, primarySport: e.target.value })}>
            <option value="">{t('profile.primaryNone')}</option>
            {PROFILE_SPORTS.map((sport) => (
              <option key={sport} value={sport}>
                {t(SPORT_LABEL[sport])}
              </option>
            ))}
          </Field>
          <Field as="select" label={t('profile.units')} value={form.units} onChange={(e) => onChange({ ...form, units: e.target.value === 'imperial' ? 'imperial' : 'metric' })}>
            <option value="metric">{t('profile.unitMetric')}</option>
            <option value="imperial">{t('profile.unitImperial')}</option>
          </Field>
          <Field as="select" label={t('profile.locale')} value={form.locale} onChange={(e) => onChange({ ...form, locale: e.target.value === 'en' ? 'en' : 'es' })}>
            <option value="es">{t('profile.localeEs')}</option>
            <option value="en">{t('profile.localeEn')}</option>
          </Field>
        </div>
      </details>

      <p className="text-sm text-ink-soft">{hint}</p>

      <div>
        <Button type="submit" variant="primary" size="lg" loading={saving} disabled={disabled}>
          {saving ? t('profile.saving') : t('profile.save')}
        </Button>
      </div>
    </form>
  )
}
