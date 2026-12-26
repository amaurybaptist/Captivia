import { Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { getTranslations } from 'next-intl/server';
import { VetDirectory } from '@/components/vets/VetDirectory';
import { SectionHeader } from '@/components/ui';

export default async function VetsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'vetDirectory' });
  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('title')} description={t('lead')} />
      <Suspense fallback={<p role="status">{t('loading')}</p>}>
        <VetDirectory />
      </Suspense>
    </div>
  );
}
