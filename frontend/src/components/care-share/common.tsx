'use client';

import { Phone } from 'lucide-react';
import { useLocale } from 'next-intl';
import { phoneHref } from '@/components/animal-share/format';
import { buttonClasses } from '@/components/ui';

/** « Kaa, Moka et Nala », dans la langue de la page. */
export function useNameList() {
  const locale = useLocale();
  return (names: string[]) => new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names);
}

/** Jour AAAA-MM-JJ écrit sans décalage de fuseau : « jeudi 31 décembre ». */
export const LONG_DAY: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
export const SHORT_DAY: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

/** Instant daté et horodaté dans un fuseau : « 22 déc., 09:12 ». */
export function formatMoment(value: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(value));
}

/** Lien d'appel, ou null : un numéro libre (« voir le frigo ») ne devient jamais un lien. */
export function callHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const href = phoneHref('tel', phone);
  return /^tel:\+?\d{3,20}$/.test(href) ? href : null;
}

/** Un contact à appeler : bouton si le numéro s'appelle, texte sinon. `inert` : aperçu. */
export function CallEntry({ label, name, phone, inert = false }: { label: string; name: string | null; phone: string | null; inert?: boolean }) {
  if (!name && !phone) return null;
  const href = callHref(phone);
  const body = (
    <>
      <Phone size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
      <span className="grid min-w-0 text-left">
        <span className="font-medium wrap-anywhere">{label}</span>
        {name ? <span className="text-meta wrap-anywhere">{name}</span> : null}
        {phone ? <span className="font-mono text-meta wrap-anywhere">{phone}</span> : null}
      </span>
    </>
  );
  const className = buttonClasses({ variant: 'secondary', wrap: true, fullWidth: true, className: 'min-h-14 justify-start py-2' });
  if (href && !inert) {
    return (
      <a href={href} className={className}>
        {body}
      </a>
    );
  }
  return <div className="flex min-h-14 items-center gap-3 rounded-control border border-line bg-surface px-4 py-2 text-ink">{body}</div>;
}
