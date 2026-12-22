import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string; id: string }> };

/** Page privée : jamais indexée. */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale, id } = await params;
  return seoPageMetadata({ locale, path: `/mes-animaux/${id}/affiche`, titleKey: 'posterTitle', noindex: true });
}

export default function PosterLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
