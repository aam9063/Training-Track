import { useState } from 'react';
import { Link } from 'react-router-dom';
import useRegisterForm from '../hooks/useRegisterForm';
import { AuthLayout, AuthNotice, GoogleButton, PasswordToggle, authLinkClass } from '../features/auth';
import { useI18n } from '../shared/i18n';
import { Button, Field } from '../shared/ui';

export default function Register() {
  const { t } = useI18n();
  const { form, isLoading, successMessage, onSubmit, handleGoogleRegister } = useRegisterForm();
  const [showPassword, setShowPassword] = useState(false);
  const { errors } = form.formState;

  return (
    <AuthLayout
      title={t('auth.registerTitle')}
      subtitle={t('auth.registerSubtitle')}
      footer={
        <>
          {t('auth.haveAccount')}{' '}
          <Link to="/login" className={authLinkClass}>
            {t('auth.toLogin')}
          </Link>
        </>
      }
    >
      <GoogleButton onClick={handleGoogleRegister} />

      {successMessage ? <AuthNotice tone="success">{successMessage}</AuthNotice> : null}
      {errors.root ? <AuthNotice tone="error">{errors.root.message}</AuthNotice> : null}

      <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t('auth.firstName')} autoComplete="given-name" error={errors.firstName?.message} {...form.register('firstName')} />
          <Field label={t('auth.lastName')} autoComplete="family-name" error={errors.lastName?.message} {...form.register('lastName')} />
        </div>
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
          autoComplete="new-password"
          hint={t('auth.passwordHint')}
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

        <div className="flex flex-col gap-1.5">
          <label className="flex items-start gap-2.5 text-sm leading-relaxed text-ink-soft">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-accent-strong" {...form.register('acceptTerms')} />
            <span>
              {t('auth.acceptBefore')}
              <Link to="/terminos-y-condiciones" className={authLinkClass}>
                {t('auth.acceptTerms')}
              </Link>
              {t('auth.acceptMiddle')}
              <Link to="/privacidad" className={authLinkClass}>
                {t('auth.acceptPrivacy')}
              </Link>
            </span>
          </label>
          {errors.acceptTerms ? <p className="text-sm text-danger">{errors.acceptTerms.message}</p> : null}
        </div>

        <Button type="submit" size="lg" loading={isLoading} className="w-full">
          {isLoading ? t('auth.registerLoading') : t('auth.registerSubmit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
