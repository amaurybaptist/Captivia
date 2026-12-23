import type { Metadata } from 'next';
import { getMessages, setRequestLocale } from 'next-intl/server';
import DangersExplorer from '@/components/dangers/DangersExplorer';
import type { DangerTexts } from '@/components/dangers/texts';
import { seoPageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

/** Aliments, plantes, médicaments et produits dangereux : public, sans compte, entièrement statique. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/dangers', titleKey: 'dangersTitle', descriptionKey: 'dangersDescription' });
}

export default async function DangersPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { dangersData } = await getMessages({ locale });
  return <DangersExplorer texts={dangersData as unknown as DangerTexts} />;
}
