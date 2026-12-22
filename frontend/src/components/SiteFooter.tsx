import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { LEGAL, LEGAL_ROUTES, contactMailto } from '@/lib/legal';
import { isShipped } from '@/lib/shipped-features';
import { BrandMark } from '@/components/ui/BrandMark';

/** Pages ouvertes à tous, sans compte ni animal enregistré. */
const OPEN_PAGES = [
  { key: 'species', path: '/especes' },
  { key: 'habitat', path: '/habitat' },
  ...(isShipped('dangers') ? ([{ key: 'dangers', path: '/dangers' }] as const) : []),
  { key: 'guides', path: '/guides' },
  { key: 'quiz', path: '/jeu' },
] as const;

const LEGAL_PAGES = [
  { key: 'legalNotice', path: LEGAL_ROUTES.legalNotice },
  { key: 'privacy', path: LEGAL_ROUTES.privacy },
  { key: 'terms', path: LEGAL_ROUTES.terms },
  { key: 'sources', path: LEGAL_ROUTES.sources },
  { key: 'accessibility', path: LEGAL_ROUTES.accessibility },
  { key: 'transparency', path: LEGAL_ROUTES.transparency },
  { key: 'accountDeletion', path: LEGAL_ROUTES.accountDeletion },
] as const;

/** Liste de liens titrée : le titre visible nomme la zone de navigation. */
function FooterNav({ id, title, links, children }: { id: string; title: string; links: { label: string; path: string }[]; children?: ReactNode }) {
  return (
    <nav aria-labelledby={id}>
      <h2 id={id} className="site-footer__heading">
        {title}
      </h2>
      <ul className="site-footer__links max-sm:grid-cols-1">
        {links.map((link) => (
          <li key={link.path}>
            {/* Rarement suivis : les précharger ferait télécharger l'atelier et le quiz à qui lit un pied de page. */}
            <Link href={link.path} prefetch={false} className="min-h-11">
              {link.label}
            </Link>
          </li>
        ))}
        {children}
      </ul>
    </nav>
  );
}

/**
 * Pied de page global : colophon du carnet — marque et une ligne de description, pages ouvertes à
 * tous, liens légaux en colonnes et copyright en mono. Aucune mention d'affiliation : aucun lien
 * affilié n'est affiché (elle accompagne les liens eux-mêmes, cf. magasin).
 *
 * Sans `'use client'` ni `async` : rendu côté serveur dans le layout `(marketing)`, mais aussi
 * importable depuis `error.tsx` (composant client), d'où `useTranslations` plutôt que `getTranslations`.
 */
export function SiteFooter() {
  const t = useTranslations('footer');
  const tc = useTranslations('common');
  const mailto = contactMailto();
  const labelled = (pages: readonly { key: string; path: string }[]) => pages.map(({ key, path }) => ({ label: t(key), path }));

  return (
    <footer className="site-footer noprint">
      <div className="cv-container">
        <div className="site-footer__top">
          <div className="site-footer__brand">
            {/* Le Link next-intl ajoute lui-même le préfixe de locale. */}
            <Link href="/" prefetch={false} className="site-brand">
              <BrandMark className="site-brand__mark" />
              <span className="site-brand__name">{tc('appName')}</span>
            </Link>
            <p className="site-footer__description">{t('description')}</p>
          </div>

          <div className="grid gap-x-6 gap-y-8 min-[380px]:grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <FooterNav id="site-footer-explore" title={t('exploreLabel')} links={labelled(OPEN_PAGES)} />
            <FooterNav id="site-footer-legal" title={t('navLabel')} links={labelled(LEGAL_PAGES)}>
              <li>
                {mailto ? (
                  <a href={mailto} className="min-h-11">
                    {t('contact')}
                  </a>
                ) : (
                  <Link href={LEGAL_ROUTES.legalNotice} className="min-h-11">
                    {t('contact')}
                  </Link>
                )}
              </li>
            </FooterNav>
          </div>
        </div>

        <div className="site-footer__colophon">
          <p className="site-footer__legal">
            © {new Date().getFullYear()} {LEGAL.serviceName} · {t('tagline')}
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Pied de page de la couche marketing (landing, pages légales, 404, erreurs). L'app n'en a pas. */
export { SiteFooter as MarketingFooter };
