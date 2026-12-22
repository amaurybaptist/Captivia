import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { MarketingFrame } from '@/components/frames/MarketingFrame';
import { NotFoundContent } from '@/components/NotFoundContent';
import { FRAME_MESSAGES, pickMessages } from '@/lib/route-messages';
import { getSiteUrl, SITE_NAME } from '@/lib/seo';
import { bodyClasses, fontVariables } from './fonts';
import './globals.css';

/**
 * 404 de toute adresse inconnue, rendue côté serveur avec le statut 404 (`experimental.globalNotFound`
 * dans next.config.ts). Un `notFound()` lancé depuis une page donne aussi un statut 404, mais un
 * document vide tant que JavaScript n'a pas tourné, avec le titre et le canonical de l'accueil :
 * un robot ou un lecteur sans JavaScript n'y lirait rien.
 *
 * Next contourne ici les layouts : le document (langue, polices, thème, session) est complet.
 * La langue est celle de l'adresse, transmise par le middleware next-intl (`getLocale`).
 * Écartée du build mobile (scripts/build-mobile.mjs) : l'app n'a pas de serveur.
 *
 * Repli si Next retire l'option : supprimer ce fichier et `globalNotFound`, puis créer
 * `[locale]/[...rest]/page.tsx` qui appelle `notFound()` ; `[locale]/not-found.tsx` affiche la page.
 */

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('errors');
  // Ni canonical ni hreflang : cette page n'a pas d'adresse à elle. Next ajoute le `noindex`.
  return {
    metadataBase: new URL(getSiteUrl()),
    title: `${t('notFoundTitle')} · ${SITE_NAME}`,
    description: t('notFoundDescription'),
    applicationName: SITE_NAME,
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f3ec' },
    { media: '(prefers-color-scheme: dark)', color: '#121714' },
  ],
  viewportFit: 'cover',
};

export default async function GlobalNotFound() {
  const locale = await getLocale();
  const messages = pickMessages(await getMessages({ locale }), FRAME_MESSAGES);

  return (
    <html lang={locale} suppressHydrationWarning className={fontVariables}>
      <body className={bodyClasses}>
        <Script src="/theme-init.js" strategy="beforeInteractive" />
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AuthProvider>
            <MarketingFrame>
              <NotFoundContent />
            </MarketingFrame>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
