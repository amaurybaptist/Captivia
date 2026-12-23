import type { Metadata } from 'next';
import { Suspense } from 'react';
import HabitatStudio from '@/components/habitat/studio/HabitatStudio';
import { seoPageMetadata } from '@/lib/seo';

/** Atelier d'habitat : public, ouvert sans compte, indexable. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/habitat', titleKey: 'habitatTitle', descriptionKey: 'habitatDescription' });
}

export default function HabitatPage() {
  return (
    <Suspense fallback={null}>
      <HabitatStudio />
    </Suspense>
  );
}
