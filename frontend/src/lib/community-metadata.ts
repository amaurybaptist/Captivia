import type { Metadata } from 'next';
import { seoPageMetadata } from './seo';

/**
 * Titre d'onglet d'une page de la communauté (`generateMetadata` du layout de sa route) : les pages
 * sont des composants client. Réservées aux comptes connectés, elles ne sont jamais indexées.
 */
export function communityMetadata(path: string, titleKey: string) {
  return async ({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> => {
    const { locale } = await params;
    return seoPageMetadata({ locale, path, titleKey, noindex: true });
  };
}
