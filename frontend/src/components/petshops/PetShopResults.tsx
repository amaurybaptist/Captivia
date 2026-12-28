'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Clock, Globe, Mail, MapPin, Phone } from 'lucide-react';
import { Button, Card, ExternalLink, buttonClasses } from '@/components/ui';
import { localityMatches, localitySuggestions, type Radius } from '@/lib/directory/geography';
import { mapSearchLink, safeEmail, safePhone, safeWebsite } from '@/lib/directory/contact';
import { findPetShops, petShopMapLink, PETSHOP_DATA_DATE, type ShopResult } from '@/lib/petshops/directory';
import { publishedHours } from '@/lib/petshops/hours';
import { useIsNative } from '@/lib/platform';

const PAGE_SIZE = 20;
function ShopCard({ shop }: { shop: ShopResult }) {
  const t = useTranslations('store.nearby');
  const locale = useLocale();
  const address = [[shop.street, shop.number].filter(Boolean).join(' '), [shop.postcode, shop.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const name = shop.name ?? t('unnamed');
  const phone = safePhone(shop.phone);
  const website = safeWebsite(shop.website);
  const email = safeEmail(shop.email);
  const source = safeWebsite(shop.source);
  const actionClass = buttonClasses({ variant: 'secondary', wrap: true });
  const hourWords = { closed: t('closed'), allDay: t('allDay'), publicHolidays: t('publicHolidays'), schoolHolidays: t('schoolHolidays') };
  return (
    <Card as="li" tone="outline" className="flex min-w-0 flex-col gap-3">
      <div className="grid gap-1">
        <h3 className="m-0 wrap-anywhere text-h4 text-ink">{name}</h3>
        {address && <p className="m-0 wrap-anywhere text-ui text-ink-2">{address}</p>}
        <p className="m-0 text-meta text-ink-2">{shop.approximate
          ? t('approximate')
          : t('distance', { km: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(shop.distance) })}</p>
      </div>
      <div className="grid gap-1">
        <p className="m-0 flex items-center gap-2 text-ui font-medium text-ink"><Clock size={16} aria-hidden="true" />{t('hours')}</p>
        <p className="m-0 wrap-anywhere text-ui text-ink-2">{shop.hours ? publishedHours(shop.hours, locale, hourWords) : t('hoursUnknown')}</p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        {phone && <a className={actionClass} href={phone} aria-label={t('callShop', { name, phone: shop.phone ?? '' })}><Phone size={16} aria-hidden="true" />{shop.phone}</a>}
        {website && <ExternalLink className={actionClass} href={website} aria-label={t('websiteShop', { name })}><Globe size={16} aria-hidden="true" />{t('website')}</ExternalLink>}
        {email && <a href={email} className={actionClass} aria-label={t('emailShop', { name })}><Mail size={16} aria-hidden="true" />{t('email')}</a>}
        <ExternalLink className={actionClass} href={petShopMapLink(shop)} aria-label={t('mapShop', { name })}><MapPin size={16} aria-hidden="true" />{t('map')}</ExternalLink>
      </div>
      {!phone && !website && !email && <p className="m-0 text-meta text-ink-2">{t('noContact')}</p>}
      {source && <p className="m-0 text-meta text-ink-2"><ExternalLink href={source} className="text-accent-text underline">{t('checkedSource', { date: shop.checked ?? '' })}</ExternalLink></p>}
    </Card>
  );
}

export default function PetShopResults({ query, radius, onChoose }: { query: string; radius: Radius; onChoose: (place: string) => void }) {
  const t = useTranslations('store.nearby');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const native = useIsNative();
  const places = localityMatches(query);
  const suggestions = places.length ? [] : localitySuggestions(query);
  const results = findPetShops(places, radius);
  const label = places.length === 1 ? `${places[0].name} (${places[0].postcode})` : query;
  return (
    <section className="grid gap-3" aria-label={t('results')}>
      <p role="status" aria-live="polite" className="m-0 text-ink">
        {places.length ? `${t('count', { count: results.length })} · ${label}` : t('unknown')}
      </p>
      {suggestions.length > 0 && <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {suggestions.map((place) => <li key={`${place.name}:${place.postcode}:${place.point.join(',')}`}><Button variant="secondary" wrap onClick={() => onChoose(`${place.name} ${place.postcode}`)}>{place.name} ({place.postcode})</Button></li>)}
      </ul>}
      {places.length > 0 && results.length === 0 && <p className="m-0 text-ui text-ink-2">{t('empty')}</p>}
      {results.length > 0 && (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {results.slice(0, limit).map((shop) => <ShopCard key={shop.id} shop={shop} />)}
        </ul>
      )}
      {results.length > limit && <Button variant="secondary" className="justify-self-start" onClick={() => setLimit((previous) => previous + PAGE_SIZE)}>{t('more')}</Button>}
      <ExternalLink className={buttonClasses({ variant: 'secondary', wrap: true, className: 'justify-self-start' })} href={mapSearchLink(places.length ? `${query} Belgium` : query, t('mapQueryWord'))}><MapPin size={16} aria-hidden="true" />{t('moreOnMap')}</ExternalLink>
      <aside className="grid gap-2 border-t border-line pt-3 text-meta text-ink-2">
        <p className="m-0">{t('disclaimer')}</p>
        <p className="m-0">{t('sourceDate', { date: PETSHOP_DATA_DATE })} · <ExternalLink href="https://www.openstreetmap.org/copyright" rel="license" className="text-accent-text underline">© OpenStreetMap</ExternalLink> · <ExternalLink href="https://www.geonames.org/" rel="license" className="text-accent-text underline">GeoNames</ExternalLink></p>
        <p className="m-0">{native
          ? <ExternalLink href="https://captivia.net/data/belgium-petshops.json" className="text-accent-text underline">{t('downloadData')}</ExternalLink>
          : <a href="/data/belgium-petshops.json" download className="text-accent-text underline">{t('downloadData')}</a>}</p>
      </aside>
    </section>
  );
}
