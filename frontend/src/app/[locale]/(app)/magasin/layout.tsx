import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SHOP_ENABLED } from '@/lib/config';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: '/magasin',
    titleKey: 'storeTitle',
    descriptionKey: 'storeDescription',
    noindex: !SHOP_ENABLED,
  });
}

export default function StoreLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
