import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '../../i18n/routing';
import { buildPageMetadata } from './seo';

/** `generateMetadata` d'une page de « Compte » : son propre titre d'onglet, celui affiché sur la page. */
export function settingsMetadata(path: string, titleKey: 'accountTitle' | 'notificationsTitle' | 'subscriptionTitle' | 'gradeTitle') {
  return async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> => {
    const { locale } = await params;
    if (!hasLocale(routing.locales, locale)) return {};
    const t = await getTranslations({ locale, namespace: 'settings' });
    return buildPageMetadata({ locale, path, title: t(titleKey), noindex: true });
  };
}
