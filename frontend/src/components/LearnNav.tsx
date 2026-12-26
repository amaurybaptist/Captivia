'use client';

import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

interface LearnSection {
  href: string;
  labelKey: string;
  match: string[];
}

/** Rubriques réunies sous « Espèces » : tout ce qui se consulte sans animal enregistré. */
export const LEARN_SECTIONS: LearnSection[] = [
  { href: '/especes', labelKey: 'learnNav.sheets', match: ['/especes'] },
  { href: '/habitat', labelKey: 'learnNav.habitat', match: ['/habitat'] },
  { href: '/dangers', labelKey: 'learnNav.dangers', match: ['/dangers'] },
  { href: '/guides', labelKey: 'learnNav.guides', match: ['/guides'] },
  { href: '/jeu', labelKey: 'learnNav.quiz', match: ['/jeu'] },
  // Un onglet à lui ailleurs (`AppShell`) : le sommaire y mène, sans s'afficher sur sa page.
  { href: '/veterinaires', labelKey: 'nav.vets', match: [] },
  { href: '/magasin', labelKey: 'common.shop', match: [] },
];

const within = (path: string, prefixes: string[]) => prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

/** Sommaire de la rubrique « Espèces », en tête de ses pages. Absent partout ailleurs. */
export function LearnNav() {
  const t = useTranslations();
  const pathname = usePathname() ?? '/';
  const list = useRef<HTMLUListElement>(null);
  const shown = LEARN_SECTIONS.some((section) => within(pathname, section.match));

  // Sur un écran étroit, la rubrique ouverte reste visible dans la bande défilante.
  useEffect(() => {
    const current = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && list.current) list.current.scrollLeft = current.offsetLeft - 40;
  }, [pathname]);

  if (!shown) return null;
  return (
    <nav aria-label={t('learnNav.label')} className="learn-nav noprint">
      <ul ref={list} className="learn-nav__list cv-container">
        {LEARN_SECTIONS.map((section) => (
          <li key={section.href}>
            <Link href={section.href} className="learn-nav__link" aria-current={within(pathname, section.match) ? 'page' : undefined}>
              {t(section.labelKey)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default LearnNav;
