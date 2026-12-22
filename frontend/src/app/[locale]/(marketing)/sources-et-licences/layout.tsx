import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Titre dans la langue de la page : le document, lui, peut n'exister qu'en français et en anglais.
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/sources-et-licences', titleKey: 'sourcesTitle', descriptionKey: 'sourcesDescription' });
}

export default function SourcesLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
