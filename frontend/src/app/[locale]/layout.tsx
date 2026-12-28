import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import { preconnect } from 'react-dom';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '../../../i18n/routing';
import { buildPageMetadata, defaultShareImage, getSiteUrl, SITE_NAME } from '@/lib/seo';
import { API_URL } from '@/lib/config';
import { apiOrigin } from '@/lib/csp';
import { AuthProvider } from '@/contexts/AuthContext';
import { NativeMount } from '@/components/native/NativeMount';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { WakeNotice } from '@/components/WakeNotice';
import { bodyClasses, fontVariables } from '../fonts';
import { IntlProvider } from './IntlProvider';
import '../globals.css';

/**
 * Métadonnées par défaut, traduites. Chaque segment public les affine via son propre
 * `generateMetadata` (titre + canonical + hreflang) ; le template ajoute « · Captivia » aux titres.
 * Pas de canonical ici : une page qui oublierait le sien se déclarerait copie de l'accueil.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const [t, tl] = await Promise.all([
    getTranslations({ locale, namespace: 'seo' }),
    getTranslations({ locale, namespace: 'landing.meta' }),
  ]);
  const base = buildPageMetadata({ locale, description: t('description'), image: defaultShareImage(locale, tl('ogAlt')) });

  return {
    ...base,
    metadataBase: new URL(getSiteUrl()),
    title: { default: t('defaultTitle'), template: `%s · ${SITE_NAME}` },
    applicationName: SITE_NAME,
    // Installation depuis le navigateur ; l'app native n'a pas de manifeste.
    ...(process.env.NEXT_PUBLIC_MOBILE_BUILD === '1' ? {} : { manifest: `/manifest-${locale}.webmanifest` }),
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
    openGraph: { ...base.openGraph, title: t('defaultTitle') },
    twitter: { ...base.twitter, title: t('defaultTitle') },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // Papier clair et sombre ; `theme-init.js` les aligne ensuite sur le thème choisi dans l'app.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#121714' },
  ],
  viewportFit: 'cover',
};

/** Pré-rend une version par locale ; toute autre valeur (ex. /robots.txt) tombe sur notFound(). */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Connexion à l'API ouverte pendant le téléchargement du code : le premier appel n'attend plus
  // la résolution du nom ni la poignée de main.
  const api = apiOrigin(API_URL);
  if (api) preconnect(api, { crossOrigin: 'anonymous' });

  return (
    <html lang={locale} suppressHydrationWarning className={fontVariables}>
      <body className={bodyClasses}>
        {/* Balise directe, premier élément du body : le thème est posé avant tout affichage. `beforeInteractive` attend
            le code de Next et laissait voir la page en clair. Le head reste implicite, pour l'hydratation Netlify. */}
        <script src="/theme-init.js?v=2" async={false} />
        <Script src="/app-launch.js" strategy="beforeInteractive" />
        <IntlProvider locale={locale}>
          <AuthProvider>
            {/* Aucun cadre ici : chaque groupe de routes apporte le sien — (app) AppShell, (marketing)
                MarketingFrame, (auth) AccountFrame — ; error.tsx et not-found.tsx portent MarketingFrame. */}
            <ErrorBoundary>{children}</ErrorBoundary>
            {/* App installée : premier lancement, liens universels, rappels, bouton retour (rien sur le site). */}
            <NativeMount />
            <WakeNotice />
          </AuthProvider>
        </IntlProvider>
      </body>
    </html>
  );
}
