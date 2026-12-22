import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { buttonClasses } from '@/components/ui/Button';
import PlaceScene from '@/components/ui/PlaceScene';

/** Trois sorties utiles à qui s'est trompé d'adresse : elles s'ouvrent sans compte. */
const ELSEWHERE = [
  { href: '/especes', key: 'species' },
  { href: '/habitat', key: 'habitat' },
  { href: '/guides', key: 'guides' },
] as const;

/**
 * Contenu de la 404 : un perchoir vide. Partagé par `global-not-found.tsx` (adresse inconnue) et `[locale]/not-found.tsx`
 * (`notFound()` appelé par une page). Sans `'use client'` : se rend côté serveur.
 */
export function NotFoundContent() {
  const t = useTranslations('errors');
  const tf = useTranslations('footer');

  return (
    <div className="cv-container py-12 sm:py-20">
      <section
        aria-labelledby="not-found-title"
        data-place="aviary"
        className="mx-auto max-w-3xl overflow-hidden rounded-card bg-tint"
      >
        <PlaceScene place="aviary" sizes="(min-width: 768px) 48rem, 100vw" className="aspect-[2/1] sm:aspect-[5/2]" />
        <div className="grid gap-6 px-5 pt-6 pb-6 sm:px-10 sm:pt-8 sm:pb-8">
        <div className="grid gap-3">
          <h1 id="not-found-title" className="m-0 text-h1 text-ink">
            {t('notFoundTitle')}
          </h1>
          <p className="m-0 max-w-prose text-body text-ink-2">{t('notFoundDescription')}</p>
          <p className="m-0 pt-2">
            <Link href="/" className={buttonClasses()}>
              {t('backHome')}
            </Link>
          </p>
        </div>
        <nav aria-labelledby="not-found-elsewhere" className="border-t border-line pt-4">
          <h2 id="not-found-elsewhere" className="m-0 font-sans text-ui font-medium text-ink-2">
            {t('notFoundElsewhere')}
          </h2>
          <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-6 p-0">
            {ELSEWHERE.map(({ href, key }) => (
              <li key={href}>
                <Link href={href} className="inline-flex min-h-11 items-center text-accent-text underline decoration-1 underline-offset-2">
                  {tf(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        </div>
      </section>
    </div>
  );
}
