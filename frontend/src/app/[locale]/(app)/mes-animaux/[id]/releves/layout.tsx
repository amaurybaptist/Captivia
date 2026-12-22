import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string; id: string }> };

/** Page privée (animal du compte) : jamais indexée. */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale, id } = await params;
  return seoPageMetadata({
    locale,
    path: `/mes-animaux/${id}/releves`,
    titleKey: 'readingsTitle',
    noindex: true,
  });
}

export default function ReadingsLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
