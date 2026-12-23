import type { ReactNode } from 'react';
import { cx } from './cx';

export interface SectionHeaderProps {
  /** Nom commun ou titre de page (Fraunces). */
  title: ReactNode;
  /** Binôme latin, en italique (`lang="la"`) : « Boa constrictor ». */
  latin?: ReactNode;
  /** Autorité taxonomique, en romain après le binôme : « Linnaeus, 1758 ». */
  authority?: ReactNode;
  /** Repère au-dessus du titre : date, n° GBIF, n° de puce, « Pl. 03 »… */
  marginNote?: ReactNode;
  /** Ce que désigne `marginNote`, lu par les lecteurs d'écran (« Identifiant GBIF »). */
  marginLabel?: string;
  /** Niveau du titre (défaut 1) : règle aussi la taille. */
  level?: 1 | 2 | 3;
  /** Une phrase de contexte sous le titre. */
  description?: ReactNode;
  /** Actions de la section (un bouton principal au plus). */
  actions?: ReactNode;
  /** `id` du titre, pour `aria-labelledby` de la section englobante. */
  id?: string;
  className?: string;
}

const TITLE_SIZE = { 1: 'text-h1', 2: 'text-h2', 3: 'text-h3' } as const;

/**
 * En-tête de page ou de grande section : titre en Fraunces, grand et sans filet, binôme latin en
 * italique, repère (date, identifiant) au-dessus. Pas pour une carte.
 *
 * @example
 * <SectionHeader
 *   title="Boa constricteur"
 *   latin="Boa constrictor"
 *   authority="Linnaeus, 1758"
 *   marginNote="GBIF 2435099"
 *   marginLabel="Identifiant GBIF"
 *   actions={<Button>Ajouter à mes animaux</Button>}
 * />
 */
export default function SectionHeader({
  title,
  latin,
  authority,
  marginNote,
  marginLabel,
  level = 1,
  description,
  actions,
  id,
  className,
}: SectionHeaderProps) {
  const Heading = `h${level}` as const;
  const hasMargin = marginNote !== undefined && marginNote !== null && marginNote !== '';

  return (
    <header className={cx('grid min-w-0 gap-3', className)}>
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {hasMargin ? (
            <p className="m-0 mb-1.5 text-ui text-ink-2">
              {marginLabel ? <span className="sr-only">{marginLabel} : </span> : null}
              {marginNote}
            </p>
          ) : null}
          <Heading id={id} className={cx('m-0 text-ink', TITLE_SIZE[level])}>
            {title}
          </Heading>
          {latin ? (
            <p className="m-0 mt-1 text-h4 leading-snug text-ink-2">
              <i lang="la" className="latin">
                {latin}
              </i>
              {authority ? <span className="font-sans text-ui not-italic"> {authority}</span> : null}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {description ? <p className="m-0 max-w-prose text-body text-ink-2">{description}</p> : null}
    </header>
  );
}

export { SectionHeader };
