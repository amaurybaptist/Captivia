'use client';

import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { MapPin, Search, Phone, Globe, Mail, Heart } from 'lucide-react';
import { Badge, Button, Card, ExternalLink, Field, buttonClasses } from '@/components/ui';
import { findVets, localityMatches, localitySuggestions, mapSearchLink, officeMapLink, RADII, safeEmail, safePhone, safeWebsite, VET_DATA_DATE, VET_OFFICES, type Radius, type VetOffice } from '@/lib/vets/directory';
import { vetSearchQuery } from '@/lib/vets/search-query';

const KEY = 'captivia.preferred-vet';
const CHANGE = 'captivia:preferred-vet';
let volatileChoice: string | null = null;
const serverChoice = () => null;
function readChoice() {
  try { return localStorage.getItem(KEY); } catch { return volatileChoice; }
}
function subscribeChoice(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(CHANGE, callback);
  return () => { window.removeEventListener('storage', callback); window.removeEventListener(CHANGE, callback); };
}
function saveChoice(id: string | null) {
  volatileChoice = id;
  try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* choix valable pendant la visite */ }
  window.dispatchEvent(new Event(CHANGE));
}

function OfficeCard({ office, distance, chosen, onChoose }: { office: VetOffice; distance?: number; chosen: boolean; onChoose: () => void }) {
  const t = useTranslations('vetDirectory');
  const locale = useLocale();
  const address = [[office.street, office.number].filter(Boolean).join(' '), [office.postcode, office.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const name = office.name ?? t('unnamed');
  const website = safeWebsite(office.website);
  const phone = safePhone(office.phone);
  const email = safeEmail(office.email);
  const actionClass = buttonClasses({ variant: 'secondary', wrap: true });
  return (
    <Card as="li" className="flex min-w-0 flex-col gap-3">
      <div className="grid gap-1">
        <h2 className="m-0 wrap-anywhere text-h4 text-ink">{name}</h2>
        {address && <p className="m-0 wrap-anywhere text-ui text-ink-2">{address}</p>}
        {distance !== undefined && !office.approximate && <p className="m-0 text-meta text-ink-2">{t('distance', { km: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(distance) })}</p>}
      </div>
      {office.approximate && <p className="m-0 text-meta text-ink-2">{t('approximate')}</p>}
      {office.nac && <div><Badge>{t('exotic')}</Badge></div>}
      <div className="flex flex-wrap gap-2">
        {phone && <a className={actionClass} href={phone} aria-label={t('callOffice', { name, phone: office.phone ?? '' })}><Phone size={16} aria-hidden="true" />{office.phone}</a>}
        {website && <ExternalLink className={actionClass} href={website} aria-label={t('websiteOffice', { name })}><Globe size={16} aria-hidden="true" />{t('website')}</ExternalLink>}
        {email && <a href={email} className={actionClass} aria-label={t('emailOffice', { name })}><Mail size={16} aria-hidden="true" />{t('email')}</a>}
        <ExternalLink href={officeMapLink(office)} className={actionClass} aria-label={t('mapOffice', { name })}><MapPin size={16} aria-hidden="true" />{t('map')}</ExternalLink>
      </div>
      {office.source && <p className="m-0 text-meta text-ink-2"><ExternalLink href={office.source} className="text-accent-text underline">{t('checkedSource', { date: office.checked ?? '' })}</ExternalLink></p>}
      {!phone && !website && !email && <p className="m-0 text-meta text-ink-2">{t('noContact')}</p>}
      <Button className="mt-auto self-start" variant={chosen ? 'quiet' : 'secondary'} wrap iconStart={<Heart size={16} />} onClick={onChoose} aria-pressed={chosen}>{t(chosen ? 'selected' : 'choose')}</Button>
    </Card>
  );
}

function Explorer({ initial }: { initial: string }) {
  const t = useTranslations('vetDirectory');
  const [input, setInput] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [radius, setRadius] = useState<Radius>(10);
  const choice = useSyncExternalStore(subscribeChoice, readChoice, serverChoice);
  const preferred = VET_OFFICES.find((office) => office.id === choice);
  const city = (vetSearchQuery(query) ?? query).trim();
  const places = localityMatches(city);
  const results = findVets(places, radius);
  const suggestions = city && places.length === 0 ? localitySuggestions(city) : [];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(input.trim());
  }
  return (
    <>
      {preferred && <section aria-label={t('preferred')} className="grid gap-2">
        <h2 className="m-0 text-h3">{t('preferred')}</h2>
        <p className="m-0 text-meta text-ink-2">{t('savedLocally')}</p>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          <OfficeCard office={preferred} chosen onChoose={() => saveChoice(null)} />
        </ul>
      </section>}
      <form onSubmit={submit} role="search" aria-label={t('searchLabel')} className="grid items-start gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label={t('city')} hint={t('hint')}>
          <input type="search" value={input} onChange={(event) => setInput(event.target.value)} placeholder={t('placeholder')} enterKeyHint="search" autoComplete="off" maxLength={100} />
        </Field>
        <Field label={t('radius')}>
          <select value={radius} onChange={(event) => setRadius(Number(event.target.value) as Radius)}>
            {RADII.map((km) => <option key={km} value={km}>{t('radiusValue', { km })}</option>)}
          </select>
        </Field>
        <Button type="submit" className="justify-self-start" iconStart={<Search size={18} />} disabled={!input.trim()}>{t('search')}</Button>
      </form>
      <p className="m-0 text-meta text-ink-2">{t('coverage')}</p>
      {query && <section className="grid gap-4" aria-label={t('results')}>
        <div role="status" aria-live="polite">
          {places.length > 0 ? <p className="m-0 text-ink">{t('count', { count: results.length })} · {places.length === 1 ? `${places[0].name} (${places[0].postcode})` : city}</p> : <p className="m-0 text-ink">{t('unknown')}</p>}
        </div>
        {suggestions.length > 0 && <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {suggestions.map((place) => <li key={`${place.name}-${place.postcode}-${place.point.join(',')}`}><Button variant="secondary" wrap onClick={() => { const next = `${place.name} ${place.postcode}`; setInput(next); setQuery(next); }}>{place.name} ({place.postcode})</Button></li>)}
        </ul>}
        {places.length > 0 && results.length === 0 && <p className="m-0 text-ui text-ink-2">{t('empty')}</p>}
        {results.length > 0 && <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((office) => <OfficeCard key={office.id} office={office} distance={office.distance} chosen={choice === office.id} onChoose={() => saveChoice(choice === office.id ? null : office.id)} />)}
        </ul>}
        {places.some((place) => place.postcode === '5300') && <ExternalLink className={buttonClasses({ variant: 'secondary', wrap: true, className: 'justify-self-start' })} href="https://annuaire.andenne.be/nomenclaturedepois/veterinaires/">{t('municipalDirectory')}</ExternalLink>}
        <ExternalLink className={buttonClasses({ variant: 'secondary', wrap: true, className: 'justify-self-start' })} href={mapSearchLink(city, t('mapQueryWord'))}><Search size={16} aria-hidden="true" />{t('moreOnMap')}</ExternalLink>
      </section>}
      <aside className="grid gap-2 border-t border-line pt-4 text-meta text-ink-2">
        <p className="m-0">{t('disclaimer')}</p>
        <p className="m-0">{t('sourceDate', { date: VET_DATA_DATE })} · <ExternalLink href="https://www.openstreetmap.org/copyright" rel="license" className="text-accent-text underline">© OpenStreetMap</ExternalLink> · <ExternalLink href="https://www.geonames.org/" rel="license" className="text-accent-text underline">GeoNames</ExternalLink></p>
      </aside>
    </>
  );
}

export function VetDirectory() {
  const params = useSearchParams();
  const initial = (params.get('q') ?? '').slice(0, 100);
  return <Explorer key={initial} initial={initial} />;
}
