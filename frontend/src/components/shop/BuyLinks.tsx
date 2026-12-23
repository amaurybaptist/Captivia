'use client';

import type { ReactNode } from 'react';
import { ShoppingCart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ExternalLink } from '@/components/ui';
import { useHomeCountry } from '@/lib/home-country';
import { affiliateHref, buyShop, isAffiliated } from '@/lib/shop/affiliate';
import { preyShop, type Food, type Prey } from '@/lib/shop/food';
import { shopCountry, shopHref, type Aisle } from '@/lib/shop/shops';
import { searchWords, shopLanguage, type ShopTerm } from '@/lib/shop/terms';

/** Magasin des listes, selon le pays de la personne et le rayon ; `undefined` si aucun ne vend de proies. */
function useBuyShop(aisle?: Aisle | null, prey?: Prey) {
  const locale = useLocale();
  const [home] = useHomeCountry(locale);
  const country = shopCountry(home, locale);
  const shop = prey ? preyShop(country, prey) : buyShop(country, aisle);
  return { country, shop, affiliated: Boolean(shop && isAffiliated(country, shop)) };
}

interface BuyLinkProps {
  term: ShopTerm | null | undefined;
  item: string;
  aisle?: Aisle | null;
  prey?: Prey;
}

/** Lien d'achat d'un article : ouvre la recherche du magasin. Rien quand aucune recherche ne lui convient. */
export function BuyLink({ term, item, aisle, prey }: BuyLinkProps) {
  const t = useTranslations('store.buy');
  const { country, shop, affiliated } = useBuyShop(aisle, prey);
  if (!term || !shop) return null;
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

/** Où mènent les liens d'une liste, s'ils rapportent une commission, et les autres magasins. */
export function BuyNote({ aisle, food }: { aisle?: Aisle | null; food?: Food }) {
  const t = useTranslations('store.buy');
  const { shop, affiliated } = useBuyShop(aisle, food?.prey);
  if (!shop) return null;
  return (
    <p className="noprint m-0 max-w-[68ch] text-meta text-ink-2">
      {affiliated ? `${t('affiliateNote', { shop: shop.name })} ` : null}
      {affiliated && shop.id === 'amazon' ? `${t('amazonStatement')} ` : null}
      {t(food ? 'foodNote' : 'note', { shop: shop.name })} <ShopsLink aisle={aisle}>{t('others')}</ShopsLink>
    </p>
  );
}

/** Aliment à acheter, sous la section Alimentation. Rien si aucun magasin du pays n'en vend. */
export function BuyFood({ food }: { food: Food }) {
  const t = useTranslations('store.buy');
  const { shop } = useBuyShop(food.aisle, food.prey);
  if (!shop) return null;
  const label = t(`food.${food.label}`);
  return (
    <div className="noprint grid gap-1.5 border-t border-line pt-4">
      <h3 className="m-0 font-sans text-ui font-semibold text-ink">{t('foodTitle')}</h3>
      <p className="m-0 flex flex-wrap items-center gap-x-3 text-body text-ink">
        {label}
        <BuyLink term={food.term} item={label} aisle={food.aisle} prey={food.prey} />
      </p>
      <BuyNote aisle={food.aisle} food={food} />
    </div>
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
