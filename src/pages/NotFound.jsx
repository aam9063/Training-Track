import { Link } from 'react-router-dom';
import useSEO from '../hooks/useSEO';
import { useI18n } from '../shared/i18n';
import { BrandMark, buttonClass } from '../shared/ui';

export default function NotFound() {
  const { t } = useI18n();
  useSEO({ title: t('notFound.seoTitle'), description: t('notFound.seoDescription') });

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-mist px-4 py-10 text-ink">
      <main className="flex w-full max-w-md flex-col items-start gap-5 rounded-panel bg-paper p-6 shadow-scene sm:p-8">
        <BrandMark className="size-10" />
        <p className="num text-sm font-semibold text-ink-muted">{t('notFound.code')}</p>
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight">{t('notFound.title')}</h1>
        <p className="text-base leading-relaxed text-ink-soft">{t('notFound.text')}</p>
        <div className="flex flex-wrap gap-3">
          <Link to="/" className={buttonClass({ variant: 'primary', size: 'lg' })}>
            {t('notFound.home')}
          </Link>
          <Link to="/athlete/calendar" className={buttonClass({ variant: 'outline', size: 'lg' })}>
            {t('notFound.app')}
          </Link>
        </div>
      </main>
    </div>
  );
}
