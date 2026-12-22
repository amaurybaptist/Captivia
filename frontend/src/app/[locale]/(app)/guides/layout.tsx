import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Guides d'aménagement : publics et indexables. */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/guides', titleKey: 'guidesTitle', descriptionKey: 'guidesDescription' });
}

export default function GuidesLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
