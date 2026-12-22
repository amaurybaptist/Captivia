import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SectionHeader } from '@/components/ui';
import { A } from '@/content/legal/ui';
import { quizLocale } from '@/lib/quiz/content';
import { quizPhotoCredits } from '@/lib/quiz/credits';
import { buildPageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'quiz' });
  // Liste de crédits : utile à qui la cherche, sans intérêt pour les moteurs.
  return buildPageMetadata({ locale, path: '/sources-et-licences/photos-du-quiz', title: t('creditsTitle'), noindex: true });
}

/** Crédits complets des photos du quiz : page rendue par le serveur, aucun manifeste envoyé au navigateur. */
export default async function QuizPhotoCreditsPage({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'quiz' });
  const { photos, licences } = await quizPhotoCredits(quizLocale(locale));

  return (
    <div className="cv-container py-8 sm:py-12">
      <SectionHeader title={t('creditsTitle')} description={t('creditsIntro', { count: photos.length })} />
      <div className="mt-10 grid gap-10 text-body text-ink">
        <section aria-labelledby="licences-title" className="grid gap-3">
          <h2 id="licences-title" className="m-0 text-h3">
            {t('creditsLicences')}
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-x-6 p-0 text-ui">
            {licences.map(({ name, url }) => (
              <li key={name} className="flex min-h-11 items-center">
                <A href={url}>{name}</A>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="photos-title" className="grid gap-3">
          <h2 id="photos-title" className="m-0 text-h3">
            {t('creditsPhotos')}
          </h2>
          <ul className="m-0 grid list-none gap-x-8 border-t border-line p-0 text-ui sm:grid-cols-2 lg:grid-cols-3">
            {photos.map(({ animal, creator, licence, source }) => (
              <li key={source} className="min-w-0 break-words border-b border-line py-3">
                <A href={source}>{animal}</A>
                <span className="mt-1 block text-meta text-ink-2">
                  {creator} · {licence}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
