'use client';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { GAME_PATH } from '@/lib/habitat/game/path';

/** Les autres jeux de la rubrique, en liste sobre sous le quiz. Aucune donnée de jeu n'est chargée ici. */
export default function OtherGames() {
  const t = useTranslations('quiz.otherGames');
  const habitat = useTranslations('habitatGame');
  const dangers = useTranslations('dangerGame');
  const riddle = useTranslations('whoAmI');
  const games = [
    { href: GAME_PATH, name: habitat('title'), text: t('habitat') },
    { href: '/jeu/dangers', name: dangers('title'), text: t('dangers') },
    { href: '/jeu/qui-suis-je', name: riddle('title'), text: t('riddle') },
  ];
  return (
    <section aria-labelledby="other-games" className="grid gap-2">
      <h2 id="other-games" className="m-0 font-display text-h3 font-semibold text-ink">
        {t('title')}
      </h2>
      <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
        {games.map((game) => (
          <li key={game.href}>
            <Link href={game.href} className="group flex min-h-16 items-center justify-between gap-3 py-3 text-ink no-underline">
              <span className="grid min-w-0 gap-0.5">
                <span className="text-body font-semibold group-hover:text-accent-text group-hover:underline">{game.name}</span>
                <span className="text-ui text-ink-2">{game.text}</span>
              </span>
              <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-accent-text" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
