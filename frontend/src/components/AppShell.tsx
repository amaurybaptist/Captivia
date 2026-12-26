'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, CalendarDays, CircleUserRound, LogOut, MessagesSquare, PawPrint, Stethoscope, Store, type LucideIcon } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { BrandMark } from '@/components/ui/BrandMark';
import { APP_HOME_PATH } from '@/lib/config';
import { GUEST_UPGRADE_PATH } from '@/lib/guest';
import { useCommunityAvailability } from '@/components/community/useCommunityAvailability';
import { ThemeToggle } from '@/components/ThemePreference';
import { QuickNavigation } from '@/components/QuickNavigation';

export interface AppDestination {
  href: string;
  /** Clé de traduction du libellé (onglet mobile et rail). */
  labelKey: string;
  icon: LucideIcon;
  /** Préfixes de chemin qui rendent la destination active. */
  match: string[];
  /** Destination annoncée mais pas encore ouverte : affichée « bientôt », sans lien (pas de lien mort). */
  soon?: boolean;
  /**
   * Volet ouvert seulement si l'API le confirme (`community` : drapeau de build + sonde de
   * `/community/rules`, src/lib/community.ts) ; « bientôt » tant que la réponse n'est pas venue.
   * Sans session, rien n'est sondé : le lien mène à la page, qui dit elle-même si le volet est ouvert.
   */
  feature?: 'community';
  /** Destination du rail et de la barre haute mobile, hors des cinq onglets du bas. */
  topbar?: boolean;
  /** Destination du rail et du menu permanent, hors de la barre mobile limitée à cinq onglets. */
  railOnly?: boolean;
}

/**
 * Destinations de l'app. Le rail les montre toutes ; sur mobile, cinq onglets gardent leur place :
 * Aujourd'hui, Agenda, Espèces, Magasin et Communauté (annoncée « Bientôt » tant qu'elle est fermée).
 * Compte reste accessible par la barre haute, près du thème, du menu et de la recherche.
 * « Aujourd'hui » est la page d'arrivée ; l'abonnement et les notifications vivent sous « Compte »,
 * et tout ce qui se consulte sans animal (fiches, atelier, guides, quiz) sous « Espèces », dont le
 * sommaire est `LearnNav`.
 */
export const APP_DESTINATIONS: AppDestination[] = [
  { href: APP_HOME_PATH, labelKey: 'nav.today', icon: PawPrint, match: ['/mes-animaux'] },
  { href: '/agenda', labelKey: 'nav.agenda', icon: CalendarDays, match: ['/agenda'] },
  {
    href: '/especes',
    labelKey: 'nav.species',
    icon: BookOpen,
    match: ['/especes', '/species', '/habitat', '/dangers', '/guides', '/jeu'],
  },
  { href: '/veterinaires', labelKey: 'nav.vets', icon: Stethoscope, match: ['/veterinaires'], railOnly: true },
  { href: '/magasin', labelKey: 'common.shop', icon: Store, match: ['/magasin'] },
  { href: '/communaute', labelKey: 'nav.community', icon: MessagesSquare, match: ['/communaute'], feature: 'community' },
  { href: '/parametres', labelKey: 'nav.account', icon: CircleUserRound, match: ['/parametres', '/depenses'], topbar: true },
];

const isActive = (path: string, prefixes: string[]) =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export interface AppShellProps {
  children: ReactNode;
  /** Destinations (défaut : `APP_DESTINATIONS`). 5 au maximum dans la barre d'onglets. */
  destinations?: AppDestination[];
}

/**
 * Coquille de l'application (mes animaux, agenda, espèces, paramètres, abonnement) — distincte
 * de l'en-tête marketing (`MarketingHeader`, landing et pages légales).
 *  - mobile (< 1024 px) : barre haute minimale + barre d'onglets en bas (safe areas, 56 px) ;
 *  - bureau (≥ 1024 px) : rail latéral de 240 px (marque, destinations, compte) + contenu.
 * Le bas du rail (et la barre haute en mobile) porte le profil, ou, en mode invité,
 * « Invité · Créer un compte » : l'app reste utilisable sans compte.
 * La coquille rend `<main id="main-content">` : le layout du groupe `(app)` ne doit pas en ajouter.
 */
export function AppShell({ children, destinations = APP_DESTINATIONS }: AppShellProps) {
  const t = useTranslations();
  const pathname = usePathname() ?? '/';
  const { user, isLoading, logout } = useAuth();
  const community = useCommunityAvailability(Boolean(user));
  const communityOpen = community === 'available' || (!isLoading && !user && community === 'unknown');
  const tabs = destinations.filter((item) => !item.railOnly && !item.topbar).slice(0, 5);
  const topbarDestinations = destinations.filter((item) => item.topbar);
  // Invité (sans e-mail) : pictogramme de profil au trait plutôt que des initiales factices.
  const initials = user?.email ? user.email.slice(0, 2).toUpperCase() : <CircleUserRound className="size-4" strokeWidth={1.5} />;
  // Session invité (sans e-mail) : même emplacement que sans session, mais l'invitation mène à la
  // conversion sans perte de données, et aucune déconnexion n'est proposée (elle les perdrait).
  const guestSession = user?.isGuest === true;
  const createAccountHref = guestSession ? GUEST_UPGRADE_PATH : '/register';

  const account = isLoading ? null : user && !guestSession ? (
    <div className="app-shell__account" data-state="user">
      <Link href="/parametres" className="app-shell__profile" title={user.email ?? undefined}>
        <span className="site-account__initials" aria-hidden="true">
          {initials}
        </span>
        <span className="app-shell__profile-email">{user.email}</span>
      </Link>
      <button type="button" onClick={logout} className="app-shell__logout" aria-label={t('common.logout')}>
        <LogOut size={18} aria-hidden="true" />
      </button>
    </div>
  ) : (
    <div className="app-shell__account" data-state="guest">
      <p className="app-shell__guest">
        <span className="app-shell__guest-label">{t('nav.guest')}</span>
        <Link href={createAccountHref} className="app-shell__guest-cta">
          {t('nav.createAccount')}
        </Link>
      </p>
    </div>
  );

  // Destination « bientôt » : pas de lien (aucun lien mort), marquée désactivée et annoncée.
  const renderItem = ({ href, labelKey, icon: Icon, match, soon: announced, feature }: AppDestination, className: string, size: number) => {
    const soon = announced || (feature === 'community' && !communityOpen);
    const content = (
      <>
        <Icon size={size} strokeWidth={1.75} aria-hidden="true" />
        <span className="app-shell__destination-label">{t(labelKey)}</span>
        {soon ? <span className="app-shell__soon">{t('nav.soon')}</span> : null}
      </>
    );
    if (soon) {
      return (
        <span className={className} aria-disabled="true" data-soon="">
          {content}
        </span>
      );
    }
    return (
      <Link href={href} className={className} aria-current={isActive(pathname, match) ? 'page' : undefined}>
        {content}
      </Link>
    );
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        {t('home.skipToContent')}
      </a>

      {/* Rail (bureau) */}
      <div className="app-shell__rail noprint">
        <Link href={APP_HOME_PATH} className="site-brand app-shell__brand">
          <BrandMark className="site-brand__mark" />
          <span className="site-brand__name">{t('common.appName')}</span>
        </Link>
        <nav aria-label={t('home.mainNavigation')} className="app-shell__rail-nav">
          <ul className="app-shell__rail-list">
            {destinations.map((item) => (
              <li key={item.href}>{renderItem(item, 'app-shell__rail-link', 18)}</li>
            ))}
          </ul>
        </nav>
        <div className="app-shell__rail-foot">
          <div className="app-shell__controls">
            <ThemeToggle />
            <QuickNavigation communityOpen={community === 'available'} communityMember={Boolean(user && !guestSession)} createAccountHref={!isLoading && (!user || guestSession) ? createAccountHref : undefined} onLogout={user && !guestSession ? logout : undefined} />
          </div>
          {account}
        </div>
      </div>

      {/* Barre haute (mobile) */}
      <header className="app-shell__topbar noprint">
        <Link href={APP_HOME_PATH} className="site-brand mr-auto">
          <BrandMark className="site-brand__mark" />
          <span className="site-brand__name">{t('common.appName')}</span>
        </Link>
        {!isLoading && (!user || guestSession) ? (
          <Link href={createAccountHref} className="app-shell__guest-cta">
            {t('nav.createAccount')}
          </Link>
        ) : null}
        <div className="app-shell__controls">
          {topbarDestinations.map(({ href, labelKey, icon: Icon, match }) => (
            <Link
              key={href}
              href={href}
              className="theme-toggle app-shell__topbar-destination"
              aria-label={t(labelKey)}
              title={t(labelKey)}
              aria-current={isActive(pathname, match) ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          ))}
          <ThemeToggle />
          <QuickNavigation communityOpen={community === 'available'} communityMember={Boolean(user && !guestSession)} createAccountHref={!isLoading && (!user || guestSession) ? createAccountHref : undefined} onLogout={user && !guestSession ? logout : undefined} />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="app-shell__content">
        {children}
      </main>

      {/* Barre d'onglets (mobile) */}
      <nav className="app-shell__tabbar noprint" aria-label={t('home.mobileNavigation')}>
        <ul className="app-shell__tabs">
          {tabs.map((item) => (
            <li key={item.href}>{renderItem(item, 'app-shell__tab', 22)}</li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

export default AppShell;
