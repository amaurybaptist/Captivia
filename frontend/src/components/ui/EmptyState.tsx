import type { ReactNode } from 'react';
import type { Place } from '@/lib/place';
import { cx } from './cx';
import PlaceScene from './PlaceScene';

export interface EmptyStateProps {
  /** Ce qui manque, dit simplement (« Aucun traitement en cours »). */
  title: ReactNode;
  /** Ce que l'utilisateur gagne à agir — une phrase, concrète (« Captivia rappelle chaque prise à l'heure prévue. »). */
  benefit: ReactNode;
  /** Une seule action (un `Button` ou un `Link` stylé `buttonClasses()`). */
  action?: ReactNode;
  /** Silhouette au trait, décorative (format `inline` ; en pleine page, le décor la remplace). */
  illustration?: ReactNode;
  /** Décor de la pleine page : l'endroit qui parle de ce qui manque. */
  place?: Place;
  /** 1 quand l'état vide est toute la page (fiche introuvable). */
  headingLevel?: 1 | 2 | 3 | 4;
  /** `inline` : version compacte dans une carte ; `page` : bloc d'une page vide. */
  size?: 'inline' | 'page';
  className?: string;
}

/**
 * État vide : un constat, un bénéfice, une action. En pleine page, le décor d'un animal au-dessus
 * (`place`) ; dans une carte, une simple teinte. Pas de pictogramme générique, pas de deuxième bouton.
 *
 * @example
 * <EmptyState
 *   title="Aucune pesée enregistrée"
 *   benefit="Une pesée par mois suffit à repérer une perte de poids avant les premiers symptômes."
 *   action={<Button size="sm" onClick={openForm}>Ajouter une pesée</Button>}
 * />
 */
export default function EmptyState({
  title,
  benefit,
  action,
  illustration,
  place = 'garden',
  headingLevel = 3,
  size = 'inline',
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  const page = size === 'page';
  return (
    <div data-place={page ? place : undefined} className={cx('overflow-hidden rounded-card text-left', page ? 'bg-tint lg:grid lg:grid-cols-2' : 'bg-sunken', className)}>
      {page ? <PlaceScene place={place} sizes="(min-width: 1024px) 45vw, 100vw" className="aspect-[2/1] sm:aspect-[3/1] lg:order-2 lg:aspect-auto lg:min-h-80" /> : null}
      <div
        className={cx(
          'grid items-start gap-x-6 gap-y-3',
          page ? 'px-5 pt-5 pb-7 sm:px-8 sm:pt-6 sm:pb-9 lg:content-center lg:px-10 lg:py-12' : 'px-5 py-6',
          illustration && !page ? 'sm:grid-cols-[auto_minmax(0,1fr)]' : undefined,
        )}
      >
        {illustration && !page ? (
          <div aria-hidden="true" className="text-ink-3 sm:row-span-3">
            {illustration}
          </div>
        ) : null}
        <Heading className={cx('m-0 font-display font-semibold text-ink', page ? 'text-h2' : 'text-h4')}>{title}</Heading>
        <p className="m-0 max-w-prose text-body text-ink-2">{benefit}</p>
        {action ? <div className="pt-1">{action}</div> : null}
      </div>
    </div>
  );
}

export { EmptyState };
