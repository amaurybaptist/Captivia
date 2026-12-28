'use client';

import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { MapPin, Search } from 'lucide-react';
import { Button, Card, Field } from '@/components/ui';
import type { Radius } from '@/lib/directory/geography';

const PetShopResults = lazy(() => import('./PetShopResults'));
const RADII = [5, 10, 20, 50] as const satisfies readonly Radius[];

/** Les données ouvertes et le moteur de recherche n'alourdissent pas les boutiques en ligne. */
export function LocalPetShops() {
  const t = useTranslations('store.nearby');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [radius, setRadius] = useState<Radius>(20);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(input.trim());
  }

  return (
    <Card as="section" title={t('title')} titleId="pet-shops-nearby">
      <div className="grid gap-4">
        <p className="m-0 text-ink-2">{t('lead')}</p>
        <form onSubmit={submit} role="search" aria-label={t('title')} className="grid items-start gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
          <Field label={t('city')} id="pet-shop-city">
            <input type="search" value={input} onChange={(event) => setInput(event.target.value)} placeholder={t('placeholder')} enterKeyHint="search" autoComplete="off" maxLength={100} />
          </Field>
          <Field label={t('radius')} id="pet-shop-radius">
            <select value={radius} onChange={(event) => setRadius(Number(event.target.value) as Radius)}>
              {RADII.map((km) => <option key={km} value={km}>{t('radiusValue', { km })}</option>)}
            </select>
          </Field>
          <Button type="submit" className="sm:mt-6" disabled={!input.trim()} iconStart={<Search size={18} />}>{t('search')}</Button>
        </form>
        <p className="m-0 flex items-start gap-2 text-meta text-ink-2"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{t('coverage')}</p>
        {query && (
          <Suspense fallback={<p role="status" className="m-0 text-ui text-ink-2">{t('loading')}</p>}>
            <PetShopResults key={`${query}:${radius}`} query={query} radius={radius} onChoose={(place) => { setInput(place); setQuery(place); }} />
          </Suspense>
        )}
      </div>
    </Card>
  );
}
