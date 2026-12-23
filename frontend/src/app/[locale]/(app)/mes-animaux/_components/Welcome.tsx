'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui';
import { CommonsPhoto } from '@/components/CommonsPhoto';
import AddAnimalFlow, { type AddAnimalFlowProps } from './AddAnimalFlow';

/** Premier animal : le parcours dans la page, avec ce qu'il ouvre à côté. */
export function Welcome(props: Pick<AddAnimalFlowProps, 'token' | 'isGuest' | 'preselected' | 'onCreated' | 'onRoutinesAdded' | 'onClose'>) {
  const t = useTranslations('onboarding');
  return (
    <section aria-labelledby="onboarding-title" className="grid gap-8 md:grid-cols-12">
      <Card padding="lg" className="md:col-span-7">
        <div className="mb-6 grid gap-2">
          <h2 id="onboarding-title" className="m-0 font-display text-h2 text-ink">
            {t('title')}
          </h2>
          <p className="m-0 max-w-prose text-body text-ink-2">{t('text')}</p>
        </div>
        <AddAnimalFlow key={props.preselected?.id ?? 'new'} {...props} cancellable={false} />
      </Card>
      <div className="grid content-start gap-5 md:col-span-5 md:pt-4">
        {/* Une vraie photo plutôt qu'une silhouette : l'essai prolonge la landing. */}
        <CommonsPhoto photo="dogGoldenRetriever" ratio="4/3" />
        <h2 id="perks-title" className="m-0 font-display text-h3 text-ink">
          {t('perksTitle')}
        </h2>
        <ul className="m-0 grid list-none gap-4 p-0">
          {[1, 2, 3].map((n) => (
            <li key={n} className="grid gap-1 border-t border-line pt-4">
              <p className="m-0 font-semibold text-ink">{t(`perk${n}Title`)}</p>
              <p className="m-0 text-ui text-ink-2">{t(`perk${n}`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
