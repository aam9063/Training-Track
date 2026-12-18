import { useCallback, useEffect, useMemo, useState } from 'react'
import { FiDownload, FiLink, FiRefreshCw, FiTrash2 } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { Button, EmptyState, ErrorState, Field } from '../../../shared/ui'
import type { AthleteProfileData, ConnectionRow, ProfileClient, Provider, RecentAnalysis, SportOption } from '../api/profileClient'
import {
  PROFILE_SPORTS,
  SEX_OPTIONS,
  formatPaceSeconds,
  toggleSport,
  toFormValues,
  toPatch,
  validateForm,
  type ProfileFormErrors,
  type ProfileFormValues,
} from '../model/profileForm'

export interface ProfileScreenProps {
  client: ProfileClient | null
  athleteId: string | null
  /** URL search params of a connection callback (injected in tests). */
  callbackParams?: URLSearchParams | null
  /** Called after a successful connection callback; defaults to history.replaceState of the URL. */
  onCallbackHandled?: () => void
}

interface LoadedProfile {
  key: string
  status: 'ready' | 'error'
  profile: AthleteProfileData | null
  connections: ConnectionRow[]
  analyses: RecentAnalysis[]
  error: string | null
}

const CONNECT_PROVIDER_KEY = 'tt.connect.provider'
const SPORT_LABEL: Record<SportOption, 'profile.sportRunning' | 'profile.sportCycling' | 'profile.sportStrength' | 'profile.sportTriathlon'> = {
  running: 'profile.sportRunning',
  cycling: 'profile.sportCycling',
  strength: 'profile.sportStrength',
  triathlon: 'profile.sportTriathlon',
}

export function ProfileScreen({ client, athleteId, callbackParams, onCallbackHandled }: ProfileScreenProps) {
  const { t, locale } = useI18n()
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<LoadedProfile | null>(null)
  const [formState, setFormState] = useState<{ key: string; values: ProfileFormValues } | null>(null)
  const [errors, setErrors] = useState<ProfileFormErrors>({})
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmText, setConfirmText] = useState('')

  const loadKey = `${athleteId ?? ''}:${reloadKey}`
  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  useEffect(() => {
    if (!client || !athleteId) return
    let cancelled = false
    Promise.all([client.loadProfile(athleteId), client.loadConnections(athleteId), client.loadRecentAnalyses(athleteId)])
      .then(([profile, connections, analyses]) => {
        if (cancelled) return
        setLoaded({ key: loadKey, status: 'ready', profile, connections, analyses, error: null })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoaded({
          key: loadKey,
          status: 'error',
          profile: null,
          connections: [],
          analyses: [],
          error: err instanceof Error ? err.message : 'profile load failed',
        })
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId, loadKey])

  // Connection callback: the provider redirects back with code + state; the provider name was saved
  // before leaving the app.
  useEffect(() => {
    if (!client || !callbackParams) return
    const code = callbackParams.get('code')
    const state = callbackParams.get('state')
    if (!code || !state) return
    let provider: Provider | null = null
    try {
      const stored = window.sessionStorage.getItem(CONNECT_PROVIDER_KEY)
      provider = stored === 'strava' || stored === 'intervals_icu' ? stored : null
      window.sessionStorage.removeItem(CONNECT_PROVIDER_KEY)
    } catch {
      provider = null
    }
    if (!provider) return
    const scope = callbackParams.get('scope') ?? undefined
    let cancelled = false
    client
      .completeConnect(provider, { code, state, scope })
      .then((ok) => {
        if (cancelled) return
        setNotice(ok ? { tone: 'ok', text: t('profile.connected') } : { tone: 'error', text: t('profile.connectError') })
        if (onCallbackHandled) onCallbackHandled()
        else window.history.replaceState({}, '', window.location.pathname)
        setReloadKey((k) => k + 1)
      })
      .catch(() => {
        if (!cancelled) setNotice({ tone: 'error', text: t('profile.connectError') })
      })
    return () => {
      cancelled = true
    }
  }, [client, callbackParams, onCallbackHandled, t])

  const current = loaded && loaded.key === loadKey ? loaded : null
  const profile = current?.profile ?? null
  const form = formState && formState.key === loadKey && profile ? formState.values : profile ? toFormValues(profile) : null

  const setForm = (values: ProfileFormValues) => setFormState({ key: loadKey, values })

  const errorText = (code: string | undefined): string | undefined => {
    if (!code) return undefined
    if (code === 'pace') return t('profile.errorPace')
    if (code === 'not_in_sports') return t('profile.errorPrimary')
    return t('profile.errorRange')
  }

  const handleSave = async () => {
    if (!client || !athleteId || !form) return
    const validation = validateForm(form)
    setErrors(validation)
    if (Object.keys(validation).length > 0) return
    setBusy('save')
    setNotice(null)
    try {
      await client.saveProfile(athleteId, toPatch(form))
      setNotice({ tone: 'ok', text: t('profile.saved') })
    } catch {
      setNotice({ tone: 'error', text: t('profile.saveFailed') })
    } finally {
      setBusy(null)
    }
  }

  const handleConnect = async (provider: Provider) => {
    if (!client) return
    setNotice(null)
    try {
      const url = await client.startConnect(provider)
      try {
        window.sessionStorage.setItem(CONNECT_PROVIDER_KEY, provider)
      } catch {
        // sessionStorage unavailable: the callback cannot resolve the provider
      }
      window.location.assign(url)
    } catch {
      setNotice({ tone: 'error', text: t('profile.connectFailed') })
    }
  }

  const handleDisconnect = async (provider: Provider) => {
    if (!client) return
    setBusy(`disconnect-${provider}`)
    setNotice(null)
    try {
      await client.disconnect(provider)
      reload()
    } catch {
      setNotice({ tone: 'error', text: t('profile.connectError') })
    } finally {
      setBusy(null)
    }
  }

  const handleSync = async (provider: Provider) => {
    if (!client) return
    setBusy(`sync-${provider}`)
    setNotice(null)
    try {
      await client.syncNow(provider)
      setNotice({ tone: 'ok', text: t('profile.syncDone') })
      reload()
    } catch {
      setNotice({ tone: 'error', text: t('profile.syncFailed') })
    } finally {
      setBusy(null)
    }
  }

  const handleExport = async () => {
    if (!client || !athleteId) return
    setBusy('export')
    setNotice(null)
    try {
      const data = await client.exportData(athleteId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = t('profile.exportFileName')
      link.click()
      URL.revokeObjectURL(url)
      setNotice({ tone: 'ok', text: t('profile.exportDone') })
    } catch {
      setNotice({ tone: 'error', text: t('profile.exportFailed') })
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    if (!client) return
    if (confirmText.trim() !== 'ELIMINAR') {
      setNotice({ tone: 'error', text: t('profile.deleteWrongConfirm') })
      return
    }
    setBusy('delete')
    setNotice(null)
    try {
      await client.deleteAccount(confirmText.trim())
      setNotice({ tone: 'ok', text: t('profile.saved') })
    } catch {
      setNotice({ tone: 'error', text: t('profile.deleteFailed') })
    } finally {
      setBusy(null)
    }
  }

  const connectionOf = (provider: Provider): ConnectionRow | null =>
    current?.connections.find((connection) => connection.provider === provider) ?? null

  const sportsLabel = useMemo(() => t('profile.sports'), [t])

  if (!current) {
    return (
      <div aria-busy="true" aria-label={t('profile.loading')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
        <div className="h-10 animate-pulse rounded-control bg-sunken" />
        <div className="h-32 animate-pulse rounded-control bg-sunken" />
      </div>
    )
  }

  if (current.status === 'error' || !profile || !form) {
    return <ErrorState title={t('profile.errorTitle')} description={current.error ?? undefined} onRetry={reload} retryLabel={t('profile.retry')} />
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold text-ink">{t('profile.title')}</h1>

      {notice ? (
        <p
          role="status"
          className={
            notice.tone === 'ok'
              ? 'rounded-control bg-accent-surface px-3 py-2 text-sm text-accent-strong'
              : 'rounded-control bg-danger-surface px-3 py-2 text-sm text-danger'
          }
        >
          {notice.text}
        </p>
      ) : null}

      <section aria-label={t('profile.dataTitle')} className="rounded-panel bg-paper p-4 shadow-scene">
        <h2 className="pb-3 text-sm font-semibold text-ink">{t('profile.dataTitle')}</h2>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSave()
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('profile.firstName')} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            <Field label={t('profile.lastName')} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            <Field as="select" label={t('profile.sex')} value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
              <option value="">{t('profile.sexUnset')}</option>
              {SEX_OPTIONS.map((sex) => (
                <option key={sex} value={sex}>
                  {t(sex === 'female' ? 'profile.sexFemale' : sex === 'male' ? 'profile.sexMale' : 'profile.sexOther')}
                </option>
              ))}
            </Field>
            <Field type="date" label={t('profile.birthDate')} value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            <Field
              type="number"
              inputMode="decimal"
              label={t('profile.weightKg')}
              value={form.weightKg}
              error={errorText(errors.weightKg)}
              onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
            />
            <Field
              type="number"
              inputMode="decimal"
              label={t('profile.heightCm')}
              value={form.heightCm}
              error={errorText(errors.heightCm)}
              onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
            />
            <Field
              type="number"
              inputMode="numeric"
              label={t('profile.hrMax')}
              value={form.hrMax}
              error={errorText(errors.hrMax)}
              onChange={(e) => setForm({ ...form, hrMax: e.target.value })}
            />
            <Field
              type="number"
              inputMode="numeric"
              label={t('profile.restingHr')}
              value={form.restingHr}
              error={errorText(errors.restingHr)}
              onChange={(e) => setForm({ ...form, restingHr: e.target.value })}
            />
            <Field
              type="number"
              inputMode="numeric"
              label={t('profile.ftpW')}
              value={form.ftpW}
              error={errorText(errors.ftpW)}
              onChange={(e) => setForm({ ...form, ftpW: e.target.value })}
            />
            <Field
              label={t('profile.thresholdPace')}
              placeholder={formatPaceSeconds(270)}
              value={form.thresholdPace}
              error={errorText(errors.thresholdPace)}
              onChange={(e) => setForm({ ...form, thresholdPace: e.target.value })}
            />
            <Field as="select" label={t('profile.units')} value={form.units} onChange={(e) => setForm({ ...form, units: e.target.value as 'metric' | 'imperial' })}>
              <option value="metric">{t('profile.unitMetric')}</option>
              <option value="imperial">{t('profile.unitImperial')}</option>
            </Field>
            <Field as="select" label={t('profile.locale')} value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value as 'es' | 'en' })}>
              <option value="es">{t('profile.localeEs')}</option>
              <option value="en">{t('profile.localeEn')}</option>
            </Field>
            <Field as="select" label={t('profile.primarySport')} value={form.primarySport} onChange={(e) => setForm({ ...form, primarySport: e.target.value })}>
              <option value="">{t('profile.primaryNone')}</option>
              {PROFILE_SPORTS.map((sport) => (
                <option key={sport} value={sport}>
                  {t(SPORT_LABEL[sport])}
                </option>
              ))}
            </Field>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1 text-sm font-medium text-ink-soft">{sportsLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {PROFILE_SPORTS.map((sport) => {
                const checked = form.sports.includes(sport)
                return (
                  <label
                    key={sport}
                    className={
                      checked
                        ? 'flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-accent-surface px-3 text-sm font-medium text-accent-strong'
                        : 'flex min-h-11 cursor-pointer items-center gap-2 rounded-control bg-sunken px-3 text-sm text-ink-soft'
                    }
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-accent-strong)]"
                      checked={checked}
                      onChange={() => setForm({ ...form, sports: toggleSport(form.sports, sport) })}
                    />
                    {t(SPORT_LABEL[sport])}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" variant="primary" loading={busy === 'save'} disabled={busy !== null}>
              {busy === 'save' ? t('profile.saving') : t('profile.save')}
            </Button>
          </div>
        </form>
      </section>

      <section aria-label={t('profile.connectionsTitle')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
        <h2 className="text-sm font-semibold text-ink">{t('profile.connectionsTitle')}</h2>
        {(['intervals_icu', 'strava'] as const).map((provider) => {
          const connection = connectionOf(provider)
          const connected = connection?.status === 'active'
          const statusLabel = !connection
            ? t('profile.notConnected')
            : connection.status === 'active'
              ? t('profile.connected')
              : connection.status === 'revoked'
                ? t('profile.statusRevoked')
                : connection.status === 'expired'
                  ? t('profile.statusExpired')
                  : t('profile.statusError')
          return (
            <article key={provider} className="flex flex-col gap-2 rounded-control bg-raised p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">{provider === 'strava' ? t('profile.stravaName') : t('profile.intervalsName')}</h3>
                  <p className="text-xs text-ink-soft">{provider === 'strava' ? t('profile.stravaNote') : t('profile.intervalsNote')}</p>
                </div>
                <span className="shrink-0 rounded-control bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-soft">{statusLabel}</span>
              </div>
              <p className="text-xs text-ink-muted">
                {connection?.lastSyncAt
                  ? t('profile.lastSync', { date: new Date(connection.lastSyncAt).toLocaleString(locale === 'es' ? 'es-ES' : 'en-GB') })
                  : t('profile.neverSynced')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {connected ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void handleSync(provider)} loading={busy === `sync-${provider}`} leadingIcon={<FiRefreshCw className="size-4" aria-hidden />}>
                      {busy === `sync-${provider}` ? t('profile.syncing') : t('profile.syncNow')}
                    </Button>
                    {provider === 'strava' ? (
                      <Button variant="ghost" size="sm" onClick={() => void handleDisconnect(provider)} loading={busy === `disconnect-${provider}`}>
                        {t('profile.disconnect')}
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => void handleConnect(provider)} leadingIcon={<FiLink className="size-4" aria-hidden />}>
                    {t('profile.connect')}
                  </Button>
                )}
              </div>
            </article>
          )
        })}
      </section>

      <section aria-label={t('profile.analysesTitle')} className="rounded-panel bg-paper p-4 shadow-scene">
        <h2 className="pb-3 text-sm font-semibold text-ink">{t('profile.analysesTitle')}</h2>
        {current.analyses.length === 0 ? (
          <EmptyState title={t('profile.analysesEmptyTitle')} description={t('profile.analysesEmptyDescription')} headingLevel={3} />
        ) : (
          <ul className="flex flex-col gap-2">
            {current.analyses.map((analysis) => (
              <li key={analysis.id}>
                <Link
                  to={`/athlete/activity/${analysis.activityId}`}
                  className="flex flex-col gap-0.5 rounded-control bg-raised px-3 py-2 hover:bg-sunken"
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
                    {new Date(analysis.createdAt).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-GB')}
                    <span className="text-xs font-medium text-accent-strong">{t('profile.viewAnalysis')}</span>
                  </span>
                  {analysis.summary ? <span className="line-clamp-2 text-xs text-ink-soft">{analysis.summary}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t('profile.accountTitle')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
        <h2 className="text-sm font-semibold text-ink">{t('profile.accountTitle')}</h2>
        <div>
          <Button variant="secondary" onClick={() => void handleExport()} loading={busy === 'export'} leadingIcon={<FiDownload className="size-4" aria-hidden />}>
            {busy === 'export' ? t('profile.exporting') : t('profile.export')}
          </Button>
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-ink">{t('profile.deleteTitle')}</h3>
          <p className="text-xs text-ink-soft">{t('profile.deleteDescription')}</p>
          <Field
            label={t('profile.deletePrompt')}
            aria-label={t('profile.deleteConfirmLabel')}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <div>
            <Button variant="danger" onClick={() => void handleDelete()} loading={busy === 'delete'} leadingIcon={<FiTrash2 className="size-4" aria-hidden />}>
              {busy === 'delete' ? t('profile.deleting') : t('profile.deleteButton')}
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}
