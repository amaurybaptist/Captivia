'use client';

import { MarketingFrame } from '@/components/frames/MarketingFrame';
import { NotFoundContent } from '@/components/NotFoundContent';

/**
 * 404 d'une page existante dont le contenu manque (`notFound()` appelé par la page), rendue dans le
 * layout [locale]. Elle apporte son propre cadre : aucun layout de groupe ne l'enveloppe.
 * Une adresse inconnue passe, elle, par `app/global-not-found.tsx`.
 */
export default function LocaleNotFound() {
  return (
    <MarketingFrame>
      <NotFoundContent />
    </MarketingFrame>
  );
}
