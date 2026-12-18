import { useState } from 'react';
import { Link } from 'react-router-dom';
import useResetPasswordForm from '../hooks/useResetPasswordForm';
import { AuthLayout, AuthNotice, PasswordToggle, authLinkClass } from '../features/auth';
import { useI18n } from '../shared/i18n';
import { Button, Field } from '../shared/ui';

export default function ResetPassword() {
  const { t } = useI18n();
  const { form, isLoading, success, sessionReady, onSubmit } = useResetPasswordForm();
  const [showPassword, setShowPassword] = useState(false);
  const { errors } = form.formState;

  if (success) {
    return (
      <AuthLayout title={t('auth.resetDoneTitle')} subtitle={t('auth.resetDoneText')}>
        <Link to="/login" className={authLinkClass}>
          {t('auth.backToLogin')}
        </Link>
      </AuthLayout>
    );
  }

  if (!sessionReady) {
    return (
      <AuthLayout title={t('auth.resetTitle')} subtitle={t('auth.resetChecking')}>
        <div role="status" className="flex justify-center py-2">
          <span aria-hidden="true" className="size-8 animate-spin rounded-full border-2 border-line border-t-accent-strong" />
          <span className="sr-only">{t('auth.resetChecking')}</span>
        </div>
        <p className="text-sm text-ink-soft">
          {t('auth.resetInvalidText')}{' '}
          <Link to="/forgot-password" className={authLinkClass}>
            {t('auth.resetRequestNew')}
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('auth.resetTitle')} subtitle={t('auth.resetSubtitle')}>
      {errors.root ? <AuthNotice tone="error">{errors.root.message}</AuthNotice> : null}
      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <Field
          label={t('auth.newPassword')}
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          error={errors.password?.message}
          trailing={<PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
          {...form.register('password')}
        />
        <Field
          label={t('auth.confirmPassword')}
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...form.register('confirmPassword')}
        />
        <Button type="submit" size="lg" loading={isLoading} className="w-full">
          {isLoading ? t('auth.resetLoading') : t('auth.resetSubmit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
