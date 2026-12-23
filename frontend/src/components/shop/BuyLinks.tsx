'use client';

import type { ReactNode } from 'react';
import { ShoppingCart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ExternalLink } from '@/components/ui';
import { useHomeCountry } from '@/lib/home-country';
import { affiliateHref, buyShop, isAffiliated } from '@/lib/shop/affiliate';
import { shopCountry, shopHref, type Aisle } from '@/lib/shop/shops';
import { searchWords, shopLanguage, type ShopTerm } from '@/lib/shop/terms';

/** Magasin des listes de matériel, selon le pays de la personne et le rayon. */
function useBuyShop(aisle?: Aisle | null) {
  const locale = useLocale();
  const [home] = useHomeCountry(locale);
  const country = shopCountry(home, locale);
  const shop = buyShop(country, aisle);
  return { country, shop, affiliated: isAffiliated(country, shop) };
}

/** Lien d'achat d'un article : ouvre la recherche du magasin. Rien quand aucune recherche ne lui convient. */
export function BuyLink({ term, item, aisle }: { term: ShopTerm | null; item: string; aisle?: Aisle | null }) {
  const t = useTranslations('store.buy');
  const { country, shop, affiliated } = useBuyShop(aisle);
  if (!term) return null;
  return (
    <ExternalLink
      href={affiliateHref(country, shop, shopHref(shop, searchWords(term, shopLanguage(country))))}
      rel={affiliated ? 'sponsored' : undefined}
      shareOrigin={affiliated}
      aria-label={t('label', { shop: shop.name, item })}
      className="noprint inline-flex min-h-6 flex-none items-center gap-1.5 whitespace-nowrap text-meta text-accent-text underline underline-offset-2 pointer-coarse:min-h-11"
    >
      <ShoppingCart size={14} strokeWidth={1.75} aria-hidden="true" />
      {shop.name}
    </ExternalLink>
  );
}

/** Sous (ou sur) une liste : où mènent les liens, s'ils rapportent une commission, et les autres magasins. */
export function BuyNote({ aisle }: { aisle?: Aisle | null }) {
  const t = useTranslations('store.buy');
  const { shop, affiliated } = useBuyShop(aisle);
  return (
    <p className="noprint m-0 max-w-[68ch] text-meta text-ink-2">
      {affiliated ? `${t('affiliateNote', { shop: shop.name })} ` : null}
      {affiliated && shop.id === 'amazon' ? `${t('amazonStatement')} ` : null}
      {t('note', { shop: shop.name })} <ShopsLink aisle={aisle}>{t('others')}</ShopsLink>
    </p>
  );
}

/** Lien vers la page Magasin, ouverte au bon rayon. */
export function ShopsLink({ aisle, children }: { aisle?: Aisle | null; children: ReactNode }) {
  return (
    <Link href={aisle ? `/magasin?rayon=${aisle}` : '/magasin'} className="noprint inline-flex min-h-6 items-center text-accent-text underline underline-offset-2 pointer-coarse:min-h-11">
      {children}
    </Link>
  );
}
