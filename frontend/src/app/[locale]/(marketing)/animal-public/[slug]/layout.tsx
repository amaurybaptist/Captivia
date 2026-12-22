import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string; slug: string }> };

/**
 * Aperçu du lien dans une messagerie : titre générique. Ni nom, ni photo, ni avis : l'aperçu est gardé
 * par les services de messagerie bien après que le propriétaire a retiré la page. Jamais indexée.
 */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale, slug } = await params;
  const metadata = await seoPageMetadata({
    locale,
    path: `/animal-public/${encodeURIComponent(slug)}`,
    titleKey: 'publicAnimalTitle',
    descriptionKey: 'publicAnimalDescription',
    noindex: true,
  });
  const image = { url: '/icon-512.png', width: 512, height: 512, alt: '' };
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images: [image] },
    twitter: { ...metadata.twitter, images: [image] },
  };
}

export default function PublicAnimalSlugLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
