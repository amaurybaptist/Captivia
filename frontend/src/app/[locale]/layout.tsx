import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '../../../i18n/routing';
import { buildPageMetadata, defaultShareImage, getSiteUrl, SITE_NAME } from '@/lib/seo';
import { AuthProvider } from '@/contexts/AuthContext';
import { NativeWelcome } from '@/components/guest/NativeWelcome';
import { NativeBridge } from '@/components/native/NativeBridge';
import ErrorBoundary from '@/components/ui/ErrorBoundary';
import { bodyClasses, fontVariables } from '../fonts';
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
    openGraph: { ...base.openGraph, title: t('defaultTitle') },
    twitter: { ...base.twitter, title: t('defaultTitle') },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  // `theme-init.js` adapte la barre du navigateur au thème choisi.
  themeColor: '#f6f3ec',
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
  // Les textes de la landing sont rendus côté serveur : seuls `landing.search` (composant client
  // de recherche) et `landing.photos` (textes alternatifs de `CommonsPhoto`, écrans de compte et
  // essai) sont transmis au navigateur, pour ne pas alourdir chaque page de ~11 Ko.
  const { landing, ...shared } = await getMessages({ locale });
  const landingMessages = landing as Record<string, unknown> | undefined;
  const messages = { ...shared, landing: { search: landingMessages?.search, photos: landingMessages?.photos } };

  return (
    <html lang={locale} suppressHydrationWarning className={fontVariables}>
      <body className={bodyClasses}>
        {/* Next injecte ce script dans le head ; le layout garde le head implicite pour l'hydratation Netlify. */}
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            {/* Aucun cadre ici : chaque groupe de routes apporte le sien — (app) AppShell, (marketing)
                MarketingFrame, (auth) AccountFrame — ; error.tsx et not-found.tsx portent MarketingFrame. */}
            <ErrorBoundary>{children}</ErrorBoundary>
            {/* App mobile : premier lancement sans session → essai sans compte proposé. */}
            <NativeWelcome />
            {/* App mobile : liens universels, rappels locaux, bouton retour Android (rien sur le web). */}
            <NativeBridge />
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
