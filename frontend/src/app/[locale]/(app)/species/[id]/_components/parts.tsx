'use client';

/**
 * Pièces communes des sections de la fiche espèce : carte de section ancrée, liste de repères
 * (dl), sources en note, libellés de valeurs éditoriales et plages chiffrées.
 */
import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Card, ExternalLink, cx } from '@/components/ui';
import { SpeciesName } from '@/components/species/SpeciesName';
import { speciesPath } from '@/lib/platform';
import { speciesDisplayName } from '@/lib/species';
import type { InheritedFrom, SourceRef } from './types';

type T = ReturnType<typeof useTranslations>;

/** Clé de traduction d'une valeur éditoriale : « semi-grégaire » → « semi_gregaire ». */
export function valueKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/**
 * Libellé traduit d'une valeur éditoriale (`species.values.<groupe>.<valeur>`) ; une valeur
 * inconnue est affichée telle que saisie (contenu éditorial), avec une majuscule.
 */
export function valueLabel(t: T, group: string, value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const key = `species.values.${group}.${valueKey(value)}`;
  if (t.has(key)) return t(key);
  const raw = value.trim();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Valeur du vocabulaire de la fiche : traduite si elle est connue, sinon citée dans sa langue. */
export function EditorialValue({ group, value, lang }: { group: string; value: string | null | undefined; lang?: string }) {
  const t = useTranslations();
  const label = valueLabel(t, group, value);
  if (!label) return null;
  const translated = t.has(`species.values.${group}.${valueKey(value!)}`);
  return !translated && lang ? <span lang={lang}>{label}</span> : <>{label}</>;
}

/** Langue à annoncer pour un texte rédigé : `undefined` quand c'est celle de l'app. */
export function useContentLang(contentLocale: string | null | undefined): string | undefined {
  const locale = useLocale();
  const lang = contentLocale || 'fr';
  return lang === locale ? undefined : lang;
}

/**
 * Ce qu'il faut savoir avant de lire une section : texte resté en français dans une app en une
 * autre langue, repères repris de l'espèce par une race.
 */
export function ContentNotes({ contentLocale, inheritedFrom }: { contentLocale?: string | null; inheritedFrom?: InheritedFrom | null }) {
  const t = useTranslations();
  const locale = useLocale();
  const inFrench = useContentLang(contentLocale) === 'fr';
  if (!inFrench && !inheritedFrom) return null;
  return (
    <div className="grid gap-1 text-ui text-ink-2">
      {inheritedFrom ? (
        <p className="m-0">
          {t('species.inherited')}{' '}
          <Link href={speciesPath(inheritedFrom.speciesId)} className="text-accent-text underline decoration-1 underline-offset-2">
            <SpeciesName display={speciesDisplayName(locale, inheritedFrom.commonNameFr, inheritedFrom.scientificName, inheritedFrom.names)} />
          </Link>
        </p>
      ) : null}
      {inFrench ? <p className="m-0">{t('species.contentInFrench')}</p> : null}
    </div>
  );
}

export { formatRange } from '@/lib/units';

/** Section ancrée de la fiche : carte titrée, cible du sommaire. */
export function SheetSection({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: ReactNode;
  /** Mention à droite du titre (badge « À confirmer », date de mise à jour). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card as="section" id={id} title={title} titleId={`${id}-title`} actions={aside} className="scroll-mt-20 lg:scroll-mt-6" data-sheet-section="">
      <div className="grid gap-5">{children}</div>
    </Card>
  );
}

export interface FactItem {
  label: ReactNode;
  value: ReactNode;
  /** Valeur chiffrée : mono, chiffres tabulaires. */
  mono?: boolean;
  /** Occupe toute la largeur (texte long). */
  wide?: boolean;
  /** Langue de la valeur, si ce n'est pas celle de l'app. */
  lang?: string;
}

/** Repères d'une section : libellé discret, valeur à l'encre ; deux colonnes au-delà de 640 px. */
export function FactList({ items, label }: { items: Array<FactItem | null | false | undefined | ''>; label?: string }) {
  const facts = items.filter((i): i is FactItem => Boolean(i));
  if (facts.length === 0) return null;
  return (
    <dl aria-label={label} className="m-0 grid gap-x-8 gap-y-5 sm:grid-cols-2">
      {facts.map((fact, i) => (
        <div key={i} className={cx('grid content-start gap-1', fact.wide && 'sm:col-span-2')}>
          <dt className="text-meta text-ink-2">{fact.label}</dt>
          <dd lang={fact.lang} className={cx('m-0 max-w-prose text-body text-ink', fact.mono && 'font-mono')}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Domaine lisible d'une URL de source (« lafeber.com »). */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Sources d'une section, en note mono sous un filet pointillé. */
export function SourceNote({ sources }: { sources: Array<SourceRef | string> | null | undefined }) {
  const t = useTranslations();
  const list = (sources ?? [])
    .map((s) => (typeof s === 'string' ? { url: s, title: undefined } : s))
    .map((s) => ({ url: safeUrl(s.url), title: s.title?.trim() }))
    .filter((s) => s.url || s.title);
  if (list.length === 0) return null;
  return (
    <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 border-t border-dotted border-line-strong pt-3 font-mono text-meta text-ink-2">
      <span>{t('species.sources')}</span>
      {list.map((s, i) =>
        s.url ? (
          <ExternalLink key={i} href={s.url} className="break-all text-accent-text underline decoration-1 underline-offset-2">
            {s.title || hostOf(s.url) || s.url}
          </ExternalLink>
        ) : (
          <span key={i}>{s.title}</span>
        ),
      )}
    </p>
  );
}

/** Liste à puces fines (aliments, permis, restrictions). */
export function InkList({ items, marker = 'dot', lang }: { items: string[]; marker?: 'dot' | 'cross'; lang?: string }) {
  return (
    <ul className="m-0 grid list-none gap-1.5 p-0">
      {items.map((item, i) => (
        <li key={i} className="grid grid-cols-[0.75rem_minmax(0,1fr)] items-baseline gap-2 text-body text-ink">
          <span aria-hidden="true" className="font-mono text-ink-2">
            {marker === 'cross' ? '×' : '·'}
          </span>
          <span lang={lang}>{item}</span>
        </li>
      ))}
    </ul>
  );
}
