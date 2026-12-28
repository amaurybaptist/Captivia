'use client';

import { useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { LocalPetShops } from '@/components/petshops/LocalPetShops';
import { Badge, Card, ExternalLink, Field, SectionHeader, buttonClasses } from '@/components/ui';
import { countryName } from '@/lib/country';
import { useHomeCountry } from '@/lib/home-country';
import { affiliateHref, isAffiliated } from '@/lib/shop/affiliate';
import { AISLES, SHOP_COUNTRIES, isAisle, shopCountry, shopHref, shopsOf } from '@/lib/shop/shops';
import { searchWords, shopLanguage, type ShopTerm } from '@/lib/shop/terms';

const EXAMPLE: Record<(typeof AISLES)[number], ShopTerm> = {
  mammals: 'small_mammal_cage',
  birds: 'perches',
  aquarium: 'filter',
  terrarium: 'thermostat',
};

function subscribeToLocation(callback: () => void) {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
}
const locationSearch = () => window.location.search;
const noSearch = () => '';

/**
 * Magasins en ligne du pays de la personne, par rayon. Un article saisi ouvre directement la
 * recherche de chaque magasin. Les liens affiliés portent leur mention, avec l'avertissement du
 * programme sous la liste ; sans programme actif, ce sont des liens ordinaires.
 */
export default function MagasinPage() {
  const t = useTranslations('store');
  const tPlans = useTranslations('plans');
  const tFooter = useTranslations('footer');
  const locale = useLocale();
  const [home, chooseHome] = useHomeCountry(locale);
  const country = shopCountry(home, locale);
  const requested = new URLSearchParams(useSyncExternalStore(subscribeToLocation, locationSearch, noSearch)).get('rayon');
  const [chosenAisle, setChosenAisle] = useState<string | null>(null);
  const selected = chosenAisle ?? requested;
  const aisle = isAisle(selected) ? selected : null;
  const [article, setArticle] = useState('');

  const shops = shopsOf(country, aisle);
  const affiliated = shops.filter((shop) => isAffiliated(country, shop));

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SectionHeader title={t('pageTitle')} description={t('lead')} />

      <LocalPetShops />
      <section aria-labelledby="online-shops-title" className="grid gap-6">
        <h2 id="online-shops-title" className="m-0 font-display text-h3 text-ink">{t('nearby.onlineStores')}</h2>

        <div className="grid items-start gap-4 min-[400px]:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
          <Field label={t('country')} id="shop-country">
            <select value={country} onChange={(event) => chooseHome(event.target.value)}>
              {SHOP_COUNTRIES.map((code) => (
                <option key={code} value={code}>
                  {countryName(code, locale)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('aisle')} id="shop-aisle">
            <select value={aisle ?? ''} onChange={(event) => setChosenAisle(event.target.value)}>
              <option value="">{t('allAisles')}</option>
              {AISLES.map((code) => (
                <option key={code} value={code}>
                  {t(`aisles.${code}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={t('article')}
            id="shop-article"
            hint={t('articleHint', { example: searchWords(EXAMPLE[aisle ?? 'terrarium'], shopLanguage(country)) })}
            className="min-[400px]:col-span-2 lg:col-span-1"
          >
            <input type="search" enterKeyHint="done" autoComplete="off" maxLength={80} value={article} onChange={(event) => setArticle(event.target.value)} />
          </Field>
        </div>

        <p role="status" className="m-0 text-ui text-ink-2">
          {t('count', { count: shops.length })}
        </p>

        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {shops.map((shop) => {
            const partner = isAffiliated(country, shop);
            const searching = Boolean(article.trim() && shop.search);
            return (
              <Card as="li" key={shop.id} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 font-display text-h4 font-semibold text-ink">{shop.name}</h3>
                  {partner ? <Badge>{t('affiliateLink')}</Badge> : null}
                </div>
                <p className="m-0 flex-1 text-ui text-ink-2">{shop.aisles.map((code) => t(`aisles.${code}`)).join(' · ')}</p>
                <ExternalLink
                  href={affiliateHref(country, shop, shopHref(shop, article))}
                  rel={partner ? 'sponsored' : undefined}
                  shareOrigin={partner}
                  className={buttonClasses({ variant: 'secondary', className: 'self-start' })}
                >
                  {t(searching ? 'searchStore' : 'visitStore')}
                  <span className="sr-only">
                    {' '}
                    {shop.name} {tPlans('newTab')}
                  </span>
                </ExternalLink>
              </Card>
            );
          })}
        </ul>

        <aside className="grid max-w-[68ch] gap-2 border-t border-line pt-4 text-meta text-ink-2">
          {affiliated.length > 0 ? <p className="m-0">{t('disclaimer')}</p> : null}
          {affiliated.some((shop) => shop.id === 'amazon') ? <p className="m-0">{t('buy.amazonStatement')}</p> : null}
          <p className="m-0">{t('advice')}</p>
          <Link href="/transparency" className="inline-flex min-h-6 items-center justify-self-start text-accent-text underline underline-offset-2 pointer-coarse:min-h-11">
            {tFooter('transparency')}
          </Link>
        </aside>
      </section>
    </div>
  );
}
