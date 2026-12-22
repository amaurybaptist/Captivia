'use client';

import { useSyncExternalStore, type Ref } from 'react';
import { useLocale } from 'next-intl';
import { DANGER_ITEMS, DANGER_KINDS, dangerLocale, isDisputed, levelFor, type DangerItem } from '@/lib/dangers/data';
import type { DangerGroup } from '@/lib/dangers/groups';
import { OTHER_COUNTRY, defaultCountry, emergencyCountry, readCountry, subscribeCountry } from '@/lib/dangers/emergency';
import { webPageUrl } from '@/lib/site-url';
import type { DangerTexts } from './texts';
import { useDangerWords } from './useDangerWords';

/** Les dangers sourcés pour ces animaux, nom latin compris, rangés comme dans la maison. */
export function fridgeItems(selection: readonly DangerGroup[]): { kind: (typeof DANGER_KINDS)[number]; items: DangerItem[] }[] {
  const dangerous = DANGER_ITEMS.filter((item) => selection.some((group) => levelFor(item, group) === 'dangerous'));
  return DANGER_KINDS.map((kind) => ({ kind, items: dangerous.filter((item) => item.kinds[0] === kind) })).filter(({ items }) => items.length > 0);
}

export function FridgeList({ selection, texts, ref }: { selection: readonly DangerGroup[]; texts: DangerTexts; ref?: Ref<HTMLDivElement> }) {
  const locale = useLocale();
  const { t, or } = useDangerWords();
  const code = useSyncExternalStore(subscribeCountry, () => readCountry(locale), () => defaultCountry(locale));
  const entry = emergencyCountry(code);
  const services = entry?.services.filter((service) => !service.vetFirst) ?? [];
  const names = dangerLocale(locale);
  return (
    <div ref={ref} className="fridge">
      <h1>{t('print.title', { animal: or(selection) })}</h1>
      <div className="fridge-call">
        <span>{t(services.length > 0 ? 'call.title' : 'call.titleVet')}</span>
        {services.map((service) => (
          <span key={service.id}>
            <strong>{service.display}</strong> {service.name}, {t(`call.hours.${service.hours}`)}
          </span>
        ))}
        <span>{texts.vets[entry ? code : OTHER_COUNTRY]}</span>
        <span>{t('call.never')}</span>
      </div>
      {/* Avant la liste : en bas, elle pouvait passer seule sur une seconde page, loin du frigo. */}
      <p className="fridge-note">{t('print.note', { url: webPageUrl(locale, '/dangers').replace(/^https?:\/\//, '') })}</p>
      <div className="fridge-list">
        {fridgeItems(selection).map(({ kind, items }) => (
          <section key={kind}>
            <h2>{t(`kinds.${kind}`)}</h2>
            <ul>
              {items.map((item) => (
                <li key={item.id}>
                  {item.names[names]}
                  {item.latin ? <> <i lang="la">{item.latin}</i></> : null}
                  {selection.some((group) => isDisputed(item, group)) ? ` (${t('level.disputed').toLocaleLowerCase(locale)})` : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
