import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AuthLayout, AuthNotice, authLinkClass } from '../features/auth';
import { useI18n } from '../shared/i18n';
import { Button, Field } from '../shared/ui';

export default function ForgotPassword() {
  const { t } = useI18n();
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const { error } = await resetPassword(email);
      if (error) throw error;
      setSent(true);
    } catch (err) {
      setError(err.message || t('auth.forgotError'));
    } finally {
      setIsLoading(false);
    }
  };

  const backToLogin = (
    <Link to="/login" className={authLinkClass}>
      {t('auth.backToLogin')}
    </Link>
  );

  if (sent) {
    return (
      <AuthLayout title={t('auth.forgotSentTitle')} subtitle={t('auth.forgotSentText', { email })}>
        {backToLogin}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('auth.forgotTitle')} subtitle={t('auth.forgotSubtitle')} footer={backToLogin}>
      {error ? <AuthNotice tone="error">{error}</AuthNotice> : null}
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <Field
          label={t('auth.email')}
          type="email"
          required
          autoComplete="email"
          placeholder={t('auth.emailPlaceholder')}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError('');
          }}
        />
        <Button type="submit" size="lg" loading={isLoading} className="w-full">
          {isLoading ? t('auth.forgotLoading') : t('auth.forgotSubmit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
