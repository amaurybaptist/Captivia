'use client';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PlaceScene, cx } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { GAME_PATH } from '@/lib/habitat/game/path';

/** Les autres jeux de la rubrique, chacun avec son décor, sous le quiz. Aucune donnée de jeu n'est chargée ici. */
export default function OtherGames({ className }: { className?: string }) {
  const t = useTranslations('quiz.otherGames');
  const habitat = useTranslations('habitatGame');
  const dangers = useTranslations('dangerGame');
  const riddle = useTranslations('whoAmI');
  const games = [
    { href: GAME_PATH, place: 'water', name: habitat('title'), text: t('habitat') },
    { href: '/jeu/dangers', place: 'dog', name: dangers('title'), text: t('dangers') },
    { href: '/jeu/qui-suis-je', place: 'garden', name: riddle('title'), text: t('riddle') },
  ] as const;
  return (
    <section aria-labelledby="other-games" className={cx('grid gap-3', className)}>
      <h2 id="other-games" className="m-0 font-display text-h3 font-semibold text-ink">
        {t('title')}
      </h2>
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-3">
        {games.map((game) => (
          <li key={game.href}>
            <Link href={game.href} data-place={game.place} className="group grid h-full min-h-24 grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-4 overflow-hidden rounded-card bg-tint pr-4 text-ink no-underline">
              <PlaceScene place={game.place} sizes="7rem" className="h-full" />
              <span className="grid min-w-0 gap-0.5 py-3">
                <span className="font-display text-h4 font-semibold group-hover:underline">{game.name}</span>
                <span className="text-ui text-ink-2">{game.text}</span>
              </span>
              <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-ink-2" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
