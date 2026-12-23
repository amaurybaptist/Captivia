'use client';

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, Phone } from 'lucide-react';
import { ExternalLink, buttonClasses } from '@/components/ui';
import { countryName } from '@/lib/country';
import { sourceName, type EmergencyService } from '@/lib/dangers/data';
import { EMERGENCY_COUNTRIES, OTHER_COUNTRY, defaultCountry, emergencyCountry, isOpen, readCountry, subscribeCountry, writeCountry } from '@/lib/dangers/emergency';
import { onScreen } from './early';
import type { DangerTexts } from './texts';

/** Page belge qui porte la consigne : ne pas faire vomir, ne rien faire prendre. */
const NEVER_SOURCE = 'https://www.centreantipoisons.be/animaux/';

/** Hauteur de la barre du haut sur téléphone, en pixels. */
const TOPBAR = 56;
const currentMinute = () => Math.floor(Date.now() / 60_000);
function everyMinute(callback: () => void) {
  const timer = setInterval(callback, 20_000);
  return () => clearInterval(timer);
}

function useEmergency(locale: string) {
  const code = useSyncExternalStore(subscribeCountry, () => readCountry(locale), () => defaultCountry(locale));
  // Inconnu pendant le rendu statique : la page affiche alors l'horaire, sans dire si c'est ouvert.
  const minute = useSyncExternalStore(everyMinute, currentMinute, () => null);
  const entry = emergencyCountry(code);
  const services = (entry?.services ?? []).map((service) => ({ service, open: minute === null ? null : isOpen(service, new Date(minute * 60_000), entry?.timeZone, entry?.holidays) }));
  const lead = services.find(({ service, open }) => !service.vetFirst && open !== false) ?? null;
  return { code, entry, lead, others: services.filter((candidate) => candidate !== lead) };
}

export function CallButton({ service, className }: { service: Pick<EmergencyService, 'name' | 'dial' | 'display'>; className?: string }) {
  const t = useTranslations('dangers.call');
  return (
    <a href={`tel:${service.dial}`} aria-label={t('action', { name: service.name, number: service.display })} className={buttonClasses({ variant: 'danger', className })}>
      <Phone size={18} strokeWidth={2} aria-hidden="true" />
      <span className="font-mono">{service.display}</span>
    </a>
  );
}

/** Nom, ouverture, coût et horaires tels que la source les donne. */
function ServiceFacts({ service, open, holidays, texts }: { service: EmergencyService; open: boolean | null; holidays: boolean; texts: DangerTexts }) {
  const t = useTranslations('dangers.call');
  const extra = texts.services[service.id];
  const facts = [
    <ExternalLink key="name" href={service.url}>{service.name}</ExternalLink>,
    ...(service.open && service.open !== 'always' && open !== null ? [<strong key="open" className={open ? 'text-ok' : undefined}>{t(open ? 'openNow' : 'closedNow')}</strong>] : []),
    <span key="cost">{extra?.cost ?? t(`cost.${service.cost}`)}</span>,
    <span key="hours">{t(`hours.${service.hours}`)}</span>,
    // Sans calendrier officiel relié au centre, « ouvert » n'est pas sûr un jour férié.
    ...(Array.isArray(service.open) && !holidays ? [<span key="holidays">{t('holidays')}</span>] : []),
  ];
  return (
    <p className="danger-call__facts">
      {facts.map((fact, at) => (
        <Fragment key={fact.key}>
          {at > 0 ? '\u00a0· ' : null}
          {fact}
        </Fragment>
      ))}
    </p>
  );
}

/** À qui s'adresse le centre : dit pour chaque numéro, avec la réserve que la source y met. */
function ServiceScope({ service, texts }: { service: EmergencyService; texts: DangerTexts }) {
  const t = useTranslations('dangers.call');
  const note = texts.services[service.id]?.note;
  return (
    <p className="danger-call__note">
      {`${service.animalsOnly ? t('animalsOnly') : t('alsoAnimals')}.`}
      {service.vetFirst ? ` ${t('vetFirst')}` : null}
      {note ? ` ${note}` : null}
    </p>
  );
}

/**
 * Le numéro à appeler, en tête de page. Quand aucun centre ne répond (pays sans centre ouvert aux
 * particuliers, ou heure de fermeture), la consigne vétérinaire sourcée du pays prend la place.
 */
export function EmergencyCall({ texts }: { texts: DangerTexts }) {
  const t = useTranslations('dangers.call');
  const locale = useLocale();
  const { code, entry, lead, others } = useEmergency(locale);
  const block = useRef<HTMLElement>(null);
  const [out, setOut] = useState(false);
  const [early] = useState(() => onScreen('.danger-call select'));

  useEffect(() => {
    if (early && early !== defaultCountry(locale)) writeCountry(early);
    // Un choix fait avant l'installation de la page : repris une fois, au montage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La nuit, sans centre ouvert, la consigne reste sous les yeux : le numéro d'urgence vétérinaire s'il existe, sinon les mots.
  const quick = lead?.service ?? entry?.vetPhone ?? null;
  // Le numéro reste sous la main dès qu'il a défilé hors de l'écran, même si le bas du bloc se voit encore.
  useEffect(() => {
    const number = block.current?.querySelector('.danger-call__button, .danger-call__vet');
    if (!number || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const seen = entries[entries.length - 1];
      setOut(!seen.isIntersecting && seen.boundingClientRect.top < TOPBAR);
      // Caché derrière la barre du haut, il n'est déjà plus lisible.
    }, { rootMargin: `-${TOPBAR}px 0px 0px 0px` });
    observer.observe(number);
    return () => observer.disconnect();
  }, [quick?.dial]);

  const vet = texts.vets[entry ? code : OTHER_COUNTRY];
  const vetLink = entry ? <ExternalLink href={entry.vetUrl}>{sourceName(entry.vetUrl)}</ExternalLink> : null;
  const neverSource = (
    <p className="danger-call__note">
      {t('neverSource')} <ExternalLink href={NEVER_SOURCE}>{sourceName(NEVER_SOURCE)}</ExternalLink>
    </p>
  );
  const countries = EMERGENCY_COUNTRIES.map((value) => ({ value, label: countryName(value, locale) })).sort((a, b) => a.label.localeCompare(b.label, locale));

  return (
    <>
      {/* Avant le bloc : collé en haut, il ne descend jamais sur le champ de recherche. */}
      {out ? (
        <aside aria-label={t('strip')} className="danger-strip noprint">
          <div>
            <span>{t(quick ? 'strip' : 'titleVet')}</span>
            {quick ? <CallButton service={quick} className="min-h-11" /> : null}
          </div>
        </aside>
      ) : null}
      <section ref={block} aria-labelledby="danger-call" className="danger-call noprint">
        <div className="danger-call__head">
          <h2 id="danger-call">{t(lead ? 'title' : 'titleVet')}</h2>
          <label className="danger-call__country">
            <span className="sr-only">{t('country')}</span>
            <select value={entry ? code : OTHER_COUNTRY} onChange={(event) => writeCountry(event.target.value)}>
              {countries.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
              <option value={OTHER_COUNTRY}>{t('otherCountry')}</option>
            </select>
          </label>
        </div>

        {lead ? (
          <div className="danger-call__lead">
            <CallButton service={lead.service} className="danger-call__button" />
            <div>
              <ServiceFacts service={lead.service} open={lead.open} holidays={entry?.holidays !== undefined} texts={texts} />
              {lead.service.animalsOnly && !texts.services[lead.service.id]?.note ? null : <ServiceScope service={lead.service} texts={texts} />}
            </div>
          </div>
        ) : (
          <>
            {entry?.vetPhone ? <CallButton service={entry.vetPhone} className="danger-call__button" /> : null}
            <p className="danger-call__vet">
              {vet} {vetLink}
            </p>
            {others.length === 0 && entry ? <p className="danger-call__note">{t('noCentre')}</p> : null}
          </>
        )}
        <p className="danger-call__never">{t('never')}</p>

        {lead || others.length > 0 ? (
          <details className="danger-call__more">
            <summary>
              <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
              {lead ? t('vetAnd', { count: others.length }) : t('more', { count: others.length })}
            </summary>
            <div>
              {lead ? (
                <p>
                  {vet} {vetLink}
                </p>
              ) : null}
              {others.length > 0 ? (
                <ul>
                  {others.map(({ service, open }) => (
                    <li key={service.id}>
                      <a href={`tel:${service.dial}`} aria-label={t('action', { name: service.name, number: service.display })} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                        <Phone size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span className="font-mono">{service.display}</span>
                      </a>
                      <div>
                        <ServiceFacts service={service} open={open} holidays={entry?.holidays !== undefined} texts={texts} />
                        <ServiceScope service={service} texts={texts} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {neverSource}
            </div>
          </details>
        ) : (
          neverSource
        )}
      </section>
    </>
  );
}
