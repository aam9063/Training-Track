import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import useLoginForm from '../hooks/useLoginForm';
import { AuthLayout, AuthNotice, GoogleButton, PasswordToggle, authLinkClass, postAuthPath } from '../features/auth';
import { useI18n } from '../shared/i18n';
import { Button, Field } from '../shared/ui';

export default function Login() {
  const { t } = useI18n();
  const { user, profile, profileLoaded } = useAuth();
  const { form, isLoading, error, onSubmit, handleGoogleLogin } = useLoginForm();
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const { errors } = form.formState;

  // Already signed in: go straight to the app (welcome flow until onboarding is completed).
  useEffect(() => {
    if (user && profileLoaded) {
      navigate(postAuthPath(profile?.athlete?.onboarding_completed), { replace: true });
    }
  }, [user, profile, profileLoaded, navigate]);

  return (
    <AuthLayout
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={
        <>
          {t('auth.noAccount')}{' '}
          <Link to="/register" className={authLinkClass}>
            {t('auth.toRegister')}
          </Link>
        </>
      }
    >
      <GoogleButton onClick={handleGoogleLogin} />

      {error ? <AuthNotice tone="error">{error}</AuthNotice> : null}

      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <Field
          label={t('auth.email')}
          type="email"
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          error={errors.email?.message}
          {...form.register('email')}
        />
        <Field
          label={t('auth.password')}
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          error={errors.password?.message}
          trailing={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
          {...form.register('password')}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" className="size-4 accent-accent-strong" {...form.register('rememberMe')} />
            {t('auth.rememberMe')}
          </label>
          <Link to="/forgot-password" className={`text-sm ${authLinkClass}`}>
            {t('auth.forgot')}
          </Link>
        </div>

        <Button type="submit" size="lg" loading={isLoading} className="w-full">
          {isLoading ? t('auth.loginLoading') : t('auth.loginSubmit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
