import type { Metadata } from 'next';
import { getMessages, setRequestLocale } from 'next-intl/server';
import DangerGame from '@/components/dangers/game/DangerGame';
import type { DangerTexts } from '@/components/dangers/texts';
import { seoPageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

/** « Dangereux ou pas ? » : public, sans compte, indexable. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/jeu/dangers', titleKey: 'dangerGameTitle', descriptionKey: 'dangerGameDescription' });
}

export default async function DangerGamePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { dangersData } = await getMessages({ locale });
  return <DangerGame texts={dangersData as unknown as DangerTexts} />;
}
