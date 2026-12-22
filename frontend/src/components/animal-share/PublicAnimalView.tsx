'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Mail, MessageSquare, Phone } from 'lucide-react';
import type { PublicAnimalProfile, PublicLostNotice } from '@/lib/api';
import { speciesGroupOf } from '@/lib/species';
import { Badge, Card, Figure, SectionHeader, Skeleton, buttonClasses, cx, type ButtonVariant } from '@/components/ui';
import { formatDay, phoneHref, sexKey, speciesLabel } from './format';

export interface PublicAnimalViewProps {
  profile: PublicAnimalProfile;
  /** Aperçu dans une modale : mêmes informations, boutons inertes, titres de niveau inférieur. */
  preview?: boolean;
  /** Formulaire « J'ai vu cet animal » (page publique seulement). */
  children?: ReactNode;
}

function Action({ href, variant, icon, preview, children }: { href: string; variant: ButtonVariant; icon: ReactNode; preview?: boolean; children: ReactNode }) {
  const className = buttonClasses({ variant, wrap: true, fullWidth: true, className: 'py-2' });
  const content = (
    <>
      <span aria-hidden="true" className="inline-flex shrink-0">
        {icon}
      </span>
      {children}
    </>
  );
  return preview ? <span className={className}>{content}</span> : <a href={href} className={className}>{content}</a>;
}

/**
 * Action principale : tant qu'elle est plus bas que l'écran, un téléphone en garde une copie sous le
 * pouce. `position: sticky` est sans effet ici (le corps de page est déjà un conteneur de défilement).
 */
function MainAction({ preview, href, icon, children }: { preview?: boolean; href: string; icon: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (preview || !element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, [preview]);

  return (
    <>
      <div ref={ref}>
        <Action href={href} variant="primary" icon={icon} preview={preview}>
          {children}
        </Action>
      </div>
      {below ? (
        // Copie visuelle : le lecteur d'écran et le clavier passent par l'action de la page.
        <div aria-hidden="true" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
          <a href={href} tabIndex={-1} className={buttonClasses({ wrap: true, fullWidth: true, className: 'py-2' })}>
            <span className="inline-flex shrink-0">{icon}</span>
            {children}
          </a>
        </div>
      ) : null}
    </>
  );
}

function ContactActions({ notice, name, preview }: { notice: PublicLostNotice; name: string; preview?: boolean }) {
  const t = useTranslations('animalPublic');
  const { contact } = notice;
  if (!contact) return null;
  if (contact.kind === 'phone') {
    return (
      <>
        <MainAction href={phoneHref('tel', contact.value)} icon={<Phone size={18} strokeWidth={1.75} />} preview={preview}>
          {t('call', { number: contact.value })}
        </MainAction>
        <Action href={phoneHref('sms', contact.value)} variant="secondary" icon={<MessageSquare size={18} strokeWidth={1.75} />} preview={preview}>
          {t('sms')}
        </Action>
      </>
    );
  }
  return (
    <>
      <MainAction
        href={`mailto:${encodeURIComponent(contact.value).replace('%40', '@')}?subject=${encodeURIComponent(t('mailSubject', { name }))}`}
        icon={<Mail size={18} strokeWidth={1.75} />}
        preview={preview}
      >
        {t('write')}
      </MainAction>
      <p className="m-0 text-center font-mono text-meta wrap-anywhere text-ink-2">{contact.value}</p>
    </>
  );
}

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="m-0 mt-3 grid gap-4">
      {items.map((item) => (
        <div key={item.label} className="grid gap-0.5">
          <dt className="text-meta text-ink-2">{item.label}</dt>
          <dd className="m-0 text-body whitespace-pre-line wrap-anywhere text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Ce que voit une personne qui ouvre le lien ou scanne le QR code d'un animal. Pendant un avis de
 * recherche : la photo, depuis quand et où, comment le reconnaître, comment prévenir. Sinon une
 * présentation courte. L'aperçu montré au propriétaire avant de publier est ce même composant.
 */
export function PublicAnimalView({ profile, preview, children }: PublicAnimalViewProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { lost } = profile;
  const sex = sexKey(profile.sex);
  const Heading = preview ? 'h4' : 'h2';
  const kind = speciesGroupOf({ category: profile.species?.category })?.silhouette ?? 'other';
  const species = speciesLabel(profile.species, locale, (key) => t(key));
  const summary = [
    species,
    sex === 'other' ? null : t(sex === 'male' ? 'animals.male' : 'animals.female'),
    profile.birthYear ? t('publicLink.bornIn', { year: profile.birthYear, sex }) : null,
  ].filter(Boolean);

  const photo = profile.photoLater ? (
    // La place est réservée : rien ne bouge sous le doigt quand la photo arrive.
    <Skeleton shape="block" className="aspect-square w-full" />
  ) : profile.photo ? (
    <Figure ratio="1/1" sizes="(min-width: 768px) 24rem, 100vw" priority fallbackKind={kind} src={profile.photo} alt={profile.name} userPhoto />
  ) : (
    <Figure ratio="1/1" fallbackKind={kind} />
  );
  const hasPhoto = Boolean(profile.photo) || profile.photoLater === true;
  const header = (
    <SectionHeader
      level={preview ? 3 : 1}
      title={<span className="wrap-anywhere">{profile.name}</span>}
      latin={profile.species?.scientificName || undefined}
      description={summary.length > 0 ? summary.join(' · ') : undefined}
    />
  );

  if (lost) {
    const facts = [
      lost.distinctiveMarks ? { label: t('animalPublic.marks'), value: lost.distinctiveMarks } : null,
      lost.message ? { label: t('animalPublic.message'), value: lost.message } : null,
    ].filter((fact) => fact !== null);

    return (
      <article className={cx('grid gap-6', !preview && (hasPhoto ? 'md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:items-start md:gap-10' : 'max-w-prose'))}>
        {/* Sans photo, aucune silhouette : celle du groupe (un lapin pour un chat) ferait chercher un autre animal. */}
        {hasPhoto ? <div className={cx('w-full', preview && 'max-w-56')}>{photo}</div> : null}
        <div className="flex min-w-0 flex-col gap-3">
          {header}
          <div className="mt-3 grid gap-1 rounded-control bg-danger-soft px-4 py-3 shadow-[inset_3px_0_0_var(--danger)]">
            <p className="m-0 text-h4 font-semibold text-ink">{t('animalPublic.lostSince', { sex, date: formatDay(lost.since, locale) })}</p>
            {lost.place ? (
              <p className="m-0 text-body wrap-anywhere text-ink">
                <span className="block text-meta text-ink-2">{t('animalPublic.place')}</span>
                {lost.place}
              </p>
            ) : null}
          </div>
          {facts.length > 0 ? <Facts items={facts} /> : null}
          {lost.sterilized || lost.identified ? (
            <div className="mt-3 grid gap-2">
              <div className="flex flex-wrap gap-2">
                {lost.identified ? <Badge tone="neutral">{t('animalPublic.identified')}</Badge> : null}
                {lost.sterilized ? <Badge tone="neutral">{t('animalPublic.sterilized', { sex })}</Badge> : null}
              </div>
              {lost.identified ? <p className="m-0 text-ui text-ink-2">{t('animalPublic.identifiedHelp')}</p> : null}
            </div>
          ) : null}
          {lost.contact ? (
            <>
              <Heading className="m-0 mt-3 border-t border-line pt-4 font-display text-h4 font-semibold text-ink">{t('animalPublic.contactTitle', { sex })}</Heading>
              <ContactActions notice={lost} name={profile.name} preview={preview} />
            </>
          ) : null}
          {preview && lost.relay ? (
            <span className={buttonClasses({ variant: lost.contact ? 'secondary' : 'primary', wrap: true, fullWidth: true, className: 'py-2' })}>
              {t('animalPublic.sightingTitle')}
            </span>
          ) : null}
          {children}
        </div>
      </article>
    );
  }

  return (
    <article className="grid gap-8">
      <div className="grid items-end gap-6 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="w-48 sm:w-full">{photo}</div>
        {header}
      </div>

      {/* Vaccins : uniquement si le propriétaire a choisi de les afficher. */}
      {profile.vaccinations ? (
        <Card as="section" title={t('publicLink.vaccinations')} titleId="public-vaccinations">
          {profile.vaccinations.length === 0 ? (
            <p className="m-0 text-ui text-ink-2">{t('publicLink.noVaccinations')}</p>
          ) : (
            <ul className="m-0 grid list-none p-0">
              {profile.vaccinations.map((v, i) => (
                <li key={`${v.name}-${v.date}-${i}`} className="flex items-baseline justify-between gap-4 border-b border-line py-3 last:border-b-0">
                  <span className="min-w-0 font-medium wrap-anywhere text-ink">{v.name}</span>
                  <time dateTime={v.date} className="shrink-0 font-mono text-ui text-ink-2">
                    {formatDay(v.date, locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      <section className="grid max-w-prose gap-1 border-t border-line pt-4">
        <Heading className="m-0 font-display text-h4 font-semibold text-ink">{t('animalPublic.foundTitle', { name: profile.name })}</Heading>
        <p className="m-0 text-body text-ink-2">{t('animalPublic.foundBody')}</p>
      </section>
    </article>
  );
}
