'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, Badge, ExternalLink, Field } from '@/components/ui';
import { LEGAL_AUTHORITIES } from '@/content/legal-sources';
import { countryName } from '@/lib/country';
import { LEGAL_COUNTRIES, useHomeCountry } from '@/lib/home-country';
import { countryOf, isCited, type LegalCitation, type LegislationDetails, type LegislationItem, type RegimeRule } from '@/lib/legislation';

const LINK = 'text-accent-text underline decoration-1 underline-offset-2';
const EU_MEMBERS = new Set(['FR', 'BE', 'LU', 'DE', 'ES', 'IT', 'PT']);

const useDate = () => {
  const locale = useLocale();
  return (iso: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
};

/** Pays, ou Région belge : chacune a ses propres listes. */
function usePlaceName() {
  const t = useTranslations('species.law');
  const locale = useLocale();
  return (code: string) => (code.includes('-') ? t(`region.${code}`) : countryName(code, locale));
}

/** Régime en une phrase, puis ce qui change au-delà du seuil. */
function useRuleSentence() {
  const t = useTranslations('species.law');
  return (rule: RegimeRule, adultsOnly = false): string => {
    const above = rule.above ? ` ${t(`above.${rule.above}`)}` : '';
    if (rule.regime === 'free_up_to') {
      const next = rule.declarationUpTo ? ` ${t('above.declarationUpTo', { count: rule.declarationUpTo })}` : '';
      return t(adultsOnly ? 'rule.freeUpToAdults' : 'rule.freeUpTo', { count: rule.freeUpTo ?? 0 }) + next + above;
    }
    if (rule.regime === 'declaration' && rule.declarationUpTo) return t(adultsOnly ? 'rule.declarationUpToAdults' : 'rule.declarationUpTo', { count: rule.declarationUpTo }) + above;
    return t(`rule.${rule.regime}`);
  };
}

function CitedText({ citation, children }: { citation: LegalCitation; children?: string }) {
  const locale = useLocale();
  return (
    <ExternalLink href={citation.text.url} lang={citation.lang === locale ? undefined : citation.lang} className={LINK}>
      {children ?? citation.text.title}
    </ExternalLink>
  );
}

/** Extraits exacts, dans la langue du texte : chacun peut juger de la lecture qui en est faite. */
function Citations({ citations }: { citations: LegalCitation[] }) {
  const t = useTranslations('species.law');
  const locale = useLocale();
  const date = useDate();
  return (
    <details className="group">
      <summary className={`inline-flex min-h-11 cursor-pointer items-center text-ui ${LINK}`}>{t('quotes', { count: citations.length })}</summary>
      <ul className="m-0 grid list-none gap-4 p-0 pt-2">
        {citations.map((c) => (
          <li key={`${c.text.url}|${c.article}|${c.quote}`} className="grid gap-1 border-l-2 border-line-strong pl-3">
            <blockquote lang={c.lang === locale ? undefined : c.lang} cite={c.text.url} className="m-0 max-w-prose text-body break-words text-ink">
              {c.quote}
            </blockquote>
            <p className="m-0 max-w-prose text-meta text-ink-2">
              <CitedText citation={c} />, <span lang={c.lang === locale ? undefined : c.lang}>{c.article}</span>, {t('version', { date: date(c.text.version) })}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function AskAuthority({ authority }: { authority: { name: string; url: string; lang?: string } }) {
  const t = useTranslations('species.law');
  const locale = useLocale();
  return (
    <p className="m-0 max-w-prose text-body text-ink">
      {t('ask')}{' '}
      <ExternalLink href={authority.url} lang={authority.lang === locale ? undefined : authority.lang} className={LINK}>
        {authority.name}
      </ExternalLink>
    </p>
  );
}

function CitedRule({ details, lang }: { details: LegislationDetails; lang?: string }) {
  const t = useTranslations('species.law');
  const date = useDate();
  const sentence = useRuleSentence();
  const adults = details.conditions?.includes('adults_only');
  const conditions = (details.conditions ?? []).filter((code) => code !== 'adults_only' && t.has(`condition.${code}`));
  const variants = (details.variants ?? []).filter((v) => v.regime && t.has(`variant.${v.code}`));
  const breed = details.breedRule;
  // Les obligations de la faune sauvage ne visent pas une forme domestique.
  const wildOnly = details.regime !== 'domestic' && variants.some((v) => v.code === 'domestic_form');
  const citations = [...(breed?.citations ?? []), ...(details.citations ?? [])];
  const reason = `unknown.${details.reasonCode ?? 'default'}`;
  return (
    <>
      {breed ? <p className="m-0 max-w-prose border-l-2 border-warn pl-3 text-body font-medium text-ink">{t(`breed.${breed.rule}`)}</p> : null}
      <p className="m-0 max-w-prose text-body text-ink">{details.regime ? sentence(details, adults) : t(t.has(reason) ? reason : 'unknown.default')}</p>
      {variants.length > 0 ? (
        <div className="grid gap-1">
          <p className="m-0 text-ui text-ink-2">{t('variants')}</p>
          <dl className="m-0 grid max-w-prose gap-2 text-body text-ink">
            {variants.map((v) => (
              <div key={v.code} className="border-l-2 border-line-strong pl-3">
                <dt className="font-medium">{t(`variant.${v.code}`)}</dt>
                <dd className="m-0">{sentence(v, adults)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {conditions.length > 0 ? (
        <div className="grid gap-1">
          <p className="m-0 text-ui text-ink-2">{t(wildOnly ? 'conditionsWild' : 'conditions')}</p>
          <ul className="m-0 grid max-w-prose list-disc gap-1 pl-5 text-body text-ink">
            {conditions.map((code) => (
              <li key={code}>{t(`condition.${code}`)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {details.ambiguous ? <p className="m-0 max-w-prose text-ui text-ink-2">{t('ambiguous')}</p> : null}
      {citations[0] ? (
        <p className="m-0 max-w-prose text-ui text-ink-2">
          {t('basis')} <CitedText citation={citations[0]} />, {t('version', { date: date(citations[0].text.version) })}.
        </p>
      ) : null}
      {details.authority ? <AskAuthority authority={{ ...details.authority, lang }} /> : null}
      {citations.length > 0 ? <Citations citations={citations} /> : null}
    </>
  );
}

function Place({ code, item }: { code: string; item?: LegislationItem }) {
  const t = useTranslations('species.law');
  const review = useTranslations('species.review');
  const place = usePlaceName()(code);
  const authority = LEGAL_AUTHORITIES.find((a) => a.country === code);
  const cited = item && isCited(item) ? item.details : null;
  return (
    <section className="grid gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 font-display text-h4 font-semibold text-ink">{place}</h3>
        {cited && item?.needsReview ? <Badge tone="neutral">{review('badge')}</Badge> : null}
      </div>
      {cited ? (
        <CitedRule details={cited} lang={authority?.lang} />
      ) : (
        <>
          <p className="m-0 max-w-prose text-body text-ink">{t('nothing', { place })}</p>
          {authority ? <AskAuthority authority={authority} /> : null}
        </>
      )}
    </section>
  );
}

/** Précision d'annexe qui n'est pas une affaire de population d'origine. */
const ANNEX_NOTES: Record<string, string> = { wild_only: 'trade.wildOnly', captive_exempt: 'trade.captiveExempt' };

/** Règles de l'Union : commerce (règlement (CE) n° 338/97) et voyages. Elles ne disent rien de la détention. */
function UnionTrade({ item }: { item: LegislationItem & { details: LegislationDetails } }) {
  const t = useTranslations('species.law');
  const { regime, euAnnex, citesAppendix, annexNote, conditions = [], citations = [] } = item.details;
  const { breedRule } = item.details;
  const notes = [
    regime === 'prohibited' ? 'trade.prohibited' : null,
    conditions.includes('eu_ban_2027') ? 'trade.ban2027' : null,
    annexNote ? (ANNEX_NOTES[annexNote] ?? 'trade.population') : null,
    breedRule ? 'trade.hybrid' : null,
    conditions.includes('eu_travel') ? 'trade.travel' : null,
  ].filter((key) => key !== null);
  const chip = conditions.includes('eu_chip_dog_2036') ? 'trade.chipDog' : conditions.includes('eu_chip_cat_2041') ? 'trade.chipCat' : null;
  if (!euAnnex && !chip && notes.length === 0) return null;
  const cited = [...citations, ...(breedRule?.citations ?? [])];
  return (
    <section className="grid gap-3 border-t border-line pt-4">
      <h3 className="m-0 font-display text-h4 font-semibold text-ink">{t('trade.title')}</h3>
      {euAnnex ? (
        <p className="m-0 max-w-prose text-body text-ink">
          {citesAppendix ? t('trade.listedCites', { annex: euAnnex, appendix: citesAppendix }) : t('trade.listed', { annex: euAnnex })} {t(`trade.${euAnnex}`)}
        </p>
      ) : null}
      {notes.map((key) => (
        <p key={key} className="m-0 max-w-prose text-body text-ink">
          {t(key)}
        </p>
      ))}
      {chip ? (
        <p className="m-0 max-w-prose text-body text-ink">
          {t(chip)} {t('trade.chipNational')}
        </p>
      ) : null}
      {cited.length > 0 ? <Citations citations={cited} /> : null}
    </section>
  );
}

/**
 * Ce que les textes officiels prévoient, le pays de la personne d'abord. Rien ici n'est un verdict :
 * tant qu'une personne qualifiée n'a pas relu une ligne, elle porte « À confirmer » et renvoie au
 * texte et à l'administration, sans vert ni rouge.
 */
export function LegislationByCountry({ items }: { items: LegislationItem[] }) {
  const t = useTranslations('species.law');
  const locale = useLocale();
  const selectId = useId();
  const [home, choose] = useHomeCountry(locale);
  const placeName = usePlaceName();
  const sentence = useRuleSentence();
  const codes = LEGAL_AUTHORITIES.map((a) => a.country);
  const of = (code: string) => items.find((item) => item.country === code);
  const homeCodes = codes.filter((code) => countryOf({ country: code }) === home);
  const elsewhere = items.filter(isCited).filter((item) => codes.includes(item.country) && countryOf(item) !== home);
  const union = EU_MEMBERS.has(home) ? items.filter(isCited).find((item) => item.country === 'EU') : undefined;
  const options = LEGAL_COUNTRIES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <div className="grid gap-5">
      <Field label={t('country')} hint={t('countryHint')} id={selectId} className="max-w-sm">
        <select value={home} onChange={(event) => choose(event.target.value)}>
          {options.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-5" aria-live="polite">
        {homeCodes.map((code) => (
          <Place key={code} code={code} item={of(code)} />
        ))}
        {union ? <UnionTrade item={union} /> : null}
      </div>
      <Alert severity="info" title={t('caution.title')}>
        <p className="m-0 max-w-prose">{t('caution.body')}</p>
      </Alert>
      {elsewhere.length > 0 ? (
        <details>
          <summary className={`inline-flex min-h-11 cursor-pointer items-center text-ui ${LINK}`}>{t('elsewhere')}</summary>
          <dl className="m-0 grid gap-x-6 gap-y-1 pt-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
            {elsewhere.map(({ country, details }) => (
              <div key={country} className="contents">
                <dt className="text-ui font-medium text-ink">{placeName(country)}</dt>
                <dd className="m-0 mb-2 text-ui text-ink-2">
                  {details.breedRule ? `${t(`breed.${details.breedRule.rule}`)} ` : ''}
                  {details.regime ? sentence(details, details.conditions?.includes('adults_only')) : details.breedRule ? '' : t('unknown.short')}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </div>
  );
}
