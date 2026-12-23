import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/**
 * Jamais indexée, et sans referrer : le lien vaut accès. Le titre reste général, l'aperçu d'un
 * lien est gardé par les messageries.
 */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  const metadata = await seoPageMetadata({ locale, path: '/garde', titleKey: 'gardeTitle', descriptionKey: 'gardeDescription', noindex: true });
  return { ...metadata, referrer: 'no-referrer' };
}

export default function GardeLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
