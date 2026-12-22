'use client';

import { useEffect, useRef, type Ref } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { QrCode } from '@/components/animal-share/QrCode';
import { formatDay, isGroupOnly, sexKey, speciesLabel } from '@/components/animal-share/format';
import type { PublicAnimalProfile, PublicLostNotice } from '@/lib/api';

const STRIPS = 9;
/**
 * Tailles usuelles d'une médaille (mm). En 25 mm, un carré du QR code fait moins d'un demi-millimètre :
 * un léger flou suffit à le rendre illisible, cette taille n'est donc pas proposée.
 */
const LABEL_SIZES = [30, 35] as const;

function contactLength(value: string): 'short' | 'medium' | 'long' {
  if (value.length <= 16) return 'short';
  return value.length <= 24 ? 'medium' : 'long';
}

/** Place prise par un texte, en caractères : une ligne courte occupe toute la largeur de la feuille. */
const room = (text: string | null) => (text ? text.split('\n').reduce((sum, line) => sum + Math.max(line.length, LINE_CHARS), 0) : 0);
const LINE_CHARS = 70;
/** Lignes imprimées dans la plus petite taille ; au-delà de `MAX_LINES`, les retours à la ligne sautent. */
const printedLines = (text: string | null) => (text ? text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 90)), 0) : 0);
const MAX_LINES = 8;

/** Plus petite taille du texte libre, en proportion : au-dessous, il ne se lit plus sur un mur. */
const MIN_FIT = 0.6;

/** Réduit le texte libre jusqu'à ce qu'il tienne : jamais de fin de message perdue à l'impression. */
function useFittedText(content: string) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    const fit = () => {
      const block = ref.current;
      if (!current || !block) return;
      for (let size = 1; size >= MIN_FIT; size -= 0.05) {
        block.style.setProperty('--fit', size.toFixed(2));
        if (block.scrollHeight <= block.clientHeight + 1) return;
      }
    };
    fit();
    // Les polices changent la largeur des mots.
    void document.fonts?.ready.then(fit);
    return () => {
      current = false;
    };
  }, [content]);
  return ref;
}

/** Affiche A4 d'un avis de recherche : la photo prend la place que le texte laisse, sur une seule page. */
export function PosterSheet({ profile, lost, url, strips, ref }: { profile: PublicAnimalProfile; lost: PublicLostNotice; url: string; strips: boolean; ref?: Ref<HTMLElement> }) {
  const t = useTranslations();
  const locale = useLocale();
  const sex = sexKey(profile.sex);
  const title = t('poster.lost', { sex });
  const facts = [
    speciesLabel(profile.species, locale, (key) => t(key)),
    isGroupOnly(profile.species, locale) ? profile.species?.scientificName : null,
    sex === 'other' ? null : t(sex === 'male' ? 'animals.male' : 'animals.female'),
    lost.sterilized ? t('animalPublic.sterilized', { sex }) : null,
    lost.identified ? t('animalPublic.identified') : null,
  ].filter(Boolean);
  const length = room(lost.distinctiveMarks) + room(lost.message) + (lost.place?.length ?? 0);
  const flow = printedLines(lost.distinctiveMarks) + printedLines(lost.message) > MAX_LINES;
  const textRef = useFittedText([profile.name, lost.place, lost.distinctiveMarks, lost.message, strips].join('\n'));
  const phone = lost.contact?.kind === 'phone' ? lost.contact.value : null;

  return (
    <article ref={ref} className="poster-sheet" data-density={length > 520 ? 'high' : length > 240 ? 'medium' : 'low'} data-flow={flow || undefined}>
      <h2 className="poster-title" data-long={title.length > 8 || undefined}>
        {title}
      </h2>
      <div className="poster-photo">
        <div>
          {profile.photo ? (
            // Chargée d'emblée : une image différée manquerait à l'impression.
            <Image src={profile.photo} alt={profile.name} fill unoptimized loading="eager" />
          ) : (
            // Pas de silhouette de groupe : un lapin dessiné sur l'affiche d'un chat ferait chercher un lapin.
            <p className="poster-photo-spot">{t('poster.photoSpot')}</p>
          )}
        </div>
      </div>
      <div>
        <p className="poster-name" data-long={profile.name.length > 16 || undefined}>
          {profile.name}
        </p>
        {facts.length > 0 ? <p className="poster-facts">{facts.join(' · ')}</p> : null}
      </div>
      <div>
        <p className="poster-since">{t('animalPublic.lostSince', { sex, date: formatDay(lost.since, locale) })}</p>
        {lost.place ? <p className="poster-place">{lost.place}</p> : null}
      </div>
      {lost.distinctiveMarks || lost.message ? (
        <div ref={textRef} className="poster-text">
          {lost.distinctiveMarks ? (
            <p>
              <strong>{t('animalPublic.marks')}</strong>
              {'\n'}
              {lost.distinctiveMarks}
            </p>
          ) : null}
          {lost.message ? <p>{lost.message}</p> : null}
        </div>
      ) : null}
      <div className="poster-contact">
        <div>
          {lost.contact ? (
            <>
              <p className="poster-contact-label">{t(phone ? 'poster.call' : 'poster.write')}</p>
              <p className="poster-contact-value" data-length={contactLength(lost.contact.value)}>
                {lost.contact.value}
              </p>
            </>
          ) : null}
          <p className="poster-scan" data-alone={!lost.contact || undefined}>
            {t('poster.scan')}
          </p>
        </div>
        <QrCode url={url} label={t('animals.sheet.qrAlt', { name: profile.name })} />
      </div>
      {strips && phone ? (
        <div className="poster-strips" aria-hidden="true">
          {Array.from({ length: STRIPS }, (_, i) => (
            <span key={i} data-length={contactLength(phone)}>
              {phone}
              <small>{profile.name}</small>
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/** Étiquettes à découper : le QR code de la page permanente, en deux tailles, quelques exemplaires. */
export function LabelSheet({ name, url, ref }: { name: string; url: string; ref?: Ref<HTMLElement> }) {
  const t = useTranslations();
  const locale = useLocale();
  const millimetres = new Intl.NumberFormat(locale, { style: 'unit', unit: 'millimeter' });

  return (
    <article ref={ref} className="poster-sheet label-sheet">
      {LABEL_SIZES.map((size) => (
        <section key={size} className="label-group">
          <h2 className="label-size">{millimetres.format(size)}</h2>
          <div className="label-row">
            {Array.from({ length: size === 30 ? 5 : 4 }, (_, i) => (
              <div key={i} className="label-tag" data-size={size} aria-hidden={i > 0 || undefined}>
                <strong>{name}</strong>
                <QrCode url={url} label={t('animals.sheet.qrAlt', { name })} className="label-qr" />
                <span>{t('poster.labelText')}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
