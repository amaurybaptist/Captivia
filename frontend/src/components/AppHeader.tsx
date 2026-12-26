'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CircleUserRound, Menu, X } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { LanguageSelector } from '@/components/LanguageSelector';
import { BrandMark } from '@/components/ui/BrandMark';
import { ThemeToggle } from '@/components/ThemePreference';
import { QuickNavigation } from '@/components/QuickNavigation';
import { useCommunityAvailability } from '@/components/community/useCommunityAvailability';
import { APP_HOME_PATH } from '@/lib/config';
import { GUEST_UPGRADE_PATH } from '@/lib/guest';
import { IS_MOBILE_BUILD } from '@/lib/platform';

type NavItem = {
  href: string;
  label: string;
  /** Préfixes de chemin qui rendent l'entrée active. */
  match: string[];
};

const startsWithSegment = (path: string, segment: string) =>
  path === segment || path.startsWith(`${segment}/`);

/**
 * En-tête du site (« carnet de terrain ») : papier plein, filet fin, page active soulignée
 * sur le filet. Trois états selon la largeur — mesurés de 320 à 1920 px dans les 6 langues :
 *  - < 900 px : marque · langue · thème · menu · recherche ;
 *  - 900 px → seuil : + actions de compte (initiales, ou Connexion / S'inscrire) ;
 *  - ≥ seuil : navigation complète, menu et recherche toujours disponibles.
 * Un seul sélecteur de langue est rendu, quelle que soit la largeur.
 */
export function AppHeader() {
  const t = useTranslations();
  const pathname = usePathname() ?? '/';
  const { user, isLoading: authLoading, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = () => setMenuOpen(false);

  // Menu en feuille modale : focus sur la première entrée, Échap ferme (focus rendu au bouton),
  // Tab confiné au menu et à son bouton, défilement de la page bloqué.
  useEffect(() => {
    if (!menuOpen) return;
    const menu = menuRef.current;
    const focusables = () =>
      Array.from(menu?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), select') ?? []);
    focusables()[0]?.focus();

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      const button = menuButtonRef.current;
      if (items.length === 0 || !button) return;
      const cycle = [button, ...items];
      const index = cycle.indexOf(document.activeElement as HTMLElement);
      if (index === -1) {
        event.preventDefault();
        items[0].focus();
      } else if (!event.shiftKey && index === cycle.length - 1) {
        event.preventDefault();
        cycle[0].focus();
      } else if (event.shiftKey && index === 0) {
        event.preventDefault();
        cycle[cycle.length - 1].focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      root.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  const communityOpen = useCommunityAvailability(Boolean(user)) === 'available';
  // Connecté : les destinations de l'app, sous les mêmes noms. Visiteur : ce qui se consulte sans
  // compte. Les pages légales et la transparence sont au pied de page.
  const items: NavItem[] = user
    ? [
        { href: APP_HOME_PATH, label: t('nav.today'), match: ['/mes-animaux'] },
        { href: '/agenda', label: t('nav.agenda'), match: ['/agenda'] },
        { href: '/especes', label: t('nav.species'), match: ['/especes', '/species', '/habitat', '/dangers', '/guides', '/jeu'] },
        { href: '/magasin', label: t('common.shop'), match: ['/magasin'] },
        ...(communityOpen ? [{ href: '/communaute', label: t('nav.community'), match: ['/communaute'] }] : []),
      ]
    : [
        { href: '/especes', label: t('nav.species'), match: ['/especes', '/species'] },
        { href: '/habitat', label: t('nav.habitat'), match: ['/habitat'] },
        { href: '/guides', label: t('learnNav.guides'), match: ['/guides'] },
        { href: '/jeu', label: t('learnNav.quiz'), match: ['/jeu'] },
        { href: '/magasin', label: t('common.shop'), match: ['/magasin'] },
        // L'app native n'a pas de page d'accueil commerciale : l'offre s'y ouvre depuis le compte.
        ...(IS_MOBILE_BUILD ? [] : [{ href: '/#landing-offer', label: t('nav.pricing'), match: [] }]),
      ];
  const isActive = (item: NavItem) => item.match.some((segment) => startsWithSegment(pathname, segment));

  const settingsActive = startsWithSegment(pathname, '/parametres') || startsWithSegment(pathname, '/depenses');
  // Invité (sans e-mail) : pictogramme de profil au trait plutôt que des initiales factices.
  const initials = user?.email ? user.email.slice(0, 2).toUpperCase() : <CircleUserRound className="size-4" strokeWidth={1.5} />;
  const authState = user ? 'user' : 'guest';
  // Session invité : pas de déconnexion (elle ferait perdre l'accès aux données), mais l'invitation
  // à créer un compte, qui conserve l'animal et son carnet.
  const guestSession = user?.isGuest === true;

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t('home.skipToContent')}
      </a>
      <header className="site-header noprint" data-auth={authState}>
        <div className="cv-container site-header__bar">
          <Link href="/" prefetch={false} className="site-brand" onClick={closeMenu}>
            <BrandMark className="site-brand__mark" />
            <span className="site-brand__name">{t('common.appName')}</span>
          </Link>

          <nav className="site-nav" aria-label={t('home.mainNavigation')}>
            <ul className="site-nav__list">
              {items.map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link href={item.href} className="site-nav__link" aria-current={active ? 'page' : undefined}>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="site-header__tools">
            <LanguageSelector />
            <ThemeToggle />
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="site-menu-button"
              aria-label={menuOpen ? t('home.closeMenu') : t('home.openMenu')}
              aria-expanded={menuOpen}
              aria-controls="site-menu"
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
            <QuickNavigation communityOpen={communityOpen} communityMember={Boolean(user && !guestSession)} showMenu={false} onOpen={closeMenu} />
            {!authLoading &&
              (user ? (
                <>
                  <Link
                    href="/parametres"
                    className="site-account site-header__auth"
                    title={user.email ?? t('nav.guest')}
                    aria-current={settingsActive ? 'page' : undefined}
                  >
                    <span className="site-account__initials" aria-hidden="true">
                      {initials}
                    </span>
                    <span className="site-account__label">{t('nav.account')}</span>
                  </Link>
                  {guestSession ? (
                    <Link href={GUEST_UPGRADE_PATH} className="site-header__cta site-header__nav-only">
                      {t('nav.createAccount')}
                    </Link>
                  ) : (
                    <button type="button" onClick={logout} className="site-header__quiet site-header__nav-only">
                      {t('common.logout')}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <Link href="/login" className="site-header__quiet site-header__auth">
                    {t('common.login')}
                  </Link>
                  <Link href="/register" className="site-header__cta site-header__auth">
                    {t('common.register')}
                  </Link>
                </>
              ))}
          </div>
        </div>

        {menuOpen && (
          <div
            id="site-menu"
            ref={menuRef}
            className="site-menu"
            role="dialog"
            aria-modal="true"
            aria-label={t('home.mobileNavigation')}
          >
            <nav className="cv-container" aria-label={t('home.mobileNavigation')}>
              <ul className="site-menu__list">
                {items.map((item) => {
                  const active = isActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="site-menu__link"
                        aria-current={active ? 'page' : undefined}
                        onClick={closeMenu}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
                {!communityOpen && (
                  <li>
                    <span className="site-menu__link text-ink-2" aria-disabled="true">
                      {t('nav.community')} <span className="text-meta">{t('nav.soon')}</span>
                    </span>
                  </li>
                )}
                {user && !guestSession && communityOpen && (
                  <li>
                    <Link href="/communaute/messages" className="site-menu__link" onClick={closeMenu}>
                      {t('nav.quick.communityMessages')}
                    </Link>
                  </li>
                )}
                {user && (
                  <li>
                    <Link
                      href="/parametres"
                      className="site-menu__link"
                      aria-current={settingsActive ? 'page' : undefined}
                      onClick={closeMenu}
                    >
                      {t('nav.account')}
                    </Link>
                  </li>
                )}
              </ul>

              {!authLoading && (
                <div className="site-menu__account">
                  {guestSession ? (
                    <>
                      <p className="site-menu__email m-0">{t('nav.guest')}</p>
                      <Link href={GUEST_UPGRADE_PATH} className="site-header__cta" onClick={closeMenu}>
                        {t('nav.createAccount')}
                      </Link>
                    </>
                  ) : user ? (
                    <>
                      <p className="site-menu__email m-0">{user.email}</p>
                      <button
                        type="button"
                        onClick={() => {
                          logout();
                          closeMenu();
                        }}
                        className="site-header__quiet"
                      >
                        {t('common.logout')}
                      </button>
                    </>
                  ) : (
                    <>
                      <Link href="/login" className="site-header__quiet" onClick={closeMenu}>
                        {t('common.login')}
                      </Link>
                      <Link href="/register" className="site-header__cta" onClick={closeMenu}>
                        {t('common.register')}
                      </Link>
                    </>
                  )}
                </div>
              )}
            </nav>
          </div>
        )}
      </header>
    </>
  );
}

/** En-tête de la couche marketing (landing, pages légales). L'app utilise `AppShell`. */
export { AppHeader as MarketingHeader };
