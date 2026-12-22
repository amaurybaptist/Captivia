import type { Metadata } from 'next';
import WhoAmI from '@/components/quiz/whoami/WhoAmI';
import { seoPageMetadata } from '@/lib/seo';

/** « Qui suis-je ? » : public, sans compte, indexable. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/jeu/qui-suis-je', titleKey: 'whoAmITitle', descriptionKey: 'whoAmIDescription' });
}

export default function WhoAmIPage() {
  return <WhoAmI />;
}
