import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { AnimalSilhouette } from '@/components/ui/AnimalSilhouette';
import { buttonClasses } from '@/components/ui/Button';

/** Trois sorties utiles à qui s'est trompé d'adresse : elles s'ouvrent sans compte. */
const ELSEWHERE = [
  { href: '/especes', key: 'species' },
  { href: '/habitat', key: 'habitat' },
  { href: '/guides', key: 'guides' },
] as const;

/**
 * Contenu de la 404 : une page de carnet restée blanche (cadre en pointillés, silhouette au trait,
 * code en mono). Partagé par `global-not-found.tsx` (adresse inconnue) et `[locale]/not-found.tsx`
 * (`notFound()` appelé par une page). Sans `'use client'` : se rend côté serveur.
 */
export function NotFoundContent() {
  const t = useTranslations('errors');
  const tf = useTranslations('footer');

  return (
    <div className="cv-container py-12 sm:py-20">
      <section
        aria-labelledby="not-found-title"
        className="mx-auto grid max-w-3xl items-center gap-x-10 gap-y-6 rounded-card border border-dashed border-line-strong px-6 py-10 sm:grid-cols-[auto_minmax(0,1fr)] sm:px-12 sm:py-14"
      >
        <div aria-hidden="true" className="grid justify-items-start gap-3 text-ink-3 sm:justify-items-center">
          <AnimalSilhouette kind="bird" size={96} />
          <span className="font-mono text-meta text-ink-2">fig. 404</span>
        </div>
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
        <nav aria-labelledby="not-found-elsewhere" className="border-t border-line pt-4 sm:col-span-2">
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
      </section>
    </div>
  );
}
