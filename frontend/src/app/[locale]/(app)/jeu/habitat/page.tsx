import type { Metadata } from 'next';
import HabitatGame from '@/components/habitat/game/HabitatGame';
import { seoPageMetadata } from '@/lib/seo';

/** Jeu « Qu'est-ce qui cloche ? » : public, ouvert sans compte, indexable. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/jeu/habitat', titleKey: 'habitatGameTitle', descriptionKey: 'habitatGameDescription' });
}

export default function HabitatGamePage() {
  return <HabitatGame />;
}
