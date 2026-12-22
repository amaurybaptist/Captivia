import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { seoPageMetadata } from '@/lib/seo';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Page privée (dépenses du compte) : jamais indexée. */
export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: '/depenses',
    titleKey: 'expensesTitle',
    noindex: true,
  });
}

export default function ExpensesLayout({ children }: Pick<Props, 'children'>) {
  return children;
}
