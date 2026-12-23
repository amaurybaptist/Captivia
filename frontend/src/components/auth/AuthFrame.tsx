'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { PlaceScene, cx } from '@/components/ui';
import type { Place } from '@/lib/place';
import { CommonsPhoto } from '@/components/CommonsPhoto';
import type { PhotoKey } from '@/content/photos';

export interface AuthFrameProps {
  /** Titre de la page (h1, Fraunces). */
  title: ReactNode;
  /** Une phrase sous le titre : ce que la personne retrouve ou gagne. */
  lead?: ReactNode;
  /** Formulaire, messages, liens. */
  children: ReactNode;
  /** Panneau de droite (bureau) ; défaut : la planche Captivia (`AuthPlate`) ouverte par `photo`. */
  aside?: ReactNode;
  /** Photo Commons de la planche par défaut (`content/photos.ts`) : une par écran de compte. */
  photo?: PhotoKey;
  className?: string;
}

/** Milieu de l'animal photographié : sa teinte sur la planche, son décor sur téléphone. */
const PHOTO_PLACE: Partial<Record<PhotoKey, Place>> = { catStraw: 'cat', rabbitStraw: 'garden', budgerigars: 'aviary', cockatiels: 'aviary', leopardGecko: 'desert' };

/**
 * Habillage des écrans de compte (connexion, inscription, mot de passe, vérification d'e-mail,
 * passage invité → compte) : le formulaire sur le papier, à gauche ; à partir de 1024 px, une
 * planche teintée à droite, ouverte par une vraie photo Wikimedia Commons créditée (`Figure`,
 * crédit en légende). Sur téléphone, le décor de l'animal en bandeau.
 */
export function AuthFrame({ title, lead, children, aside, photo = 'catStraw', className }: AuthFrameProps) {
  const place = PHOTO_PLACE[photo] ?? 'cat';
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const shownTitle = useRef(title);

  // L'écran change d'étape (envoyé, terminé, lien périmé) et le bouton utilisé a disparu : le
  // nouveau titre prend le focus, sinon rien n'est annoncé et la tabulation repart du haut.
  useEffect(() => {
    if (shownTitle.current === title) return;
    shownTitle.current = title;
    // Perdu : sur la page, ou sur `main` après un double clic. Un champ que l'on remplit est laissé.
    const focused = document.activeElement;
    if (!focused || focused.contains(heading.current)) heading.current?.focus();
  }, [title]);

  return (
    <div className={cx('cv-container py-8 sm:py-12 lg:py-16', className)}>
      <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-x-6">
        <section aria-labelledby={headingId} data-place={place} className="mx-auto w-full max-w-md min-w-0 lg:col-span-5 lg:mx-0 lg:max-w-none lg:py-6">
          {/* Sur téléphone, un aperçu de chez lui ; le premier champ reste visible sans défiler. */}
          <PlaceScene place={place} className="cv-bleed -mt-8 mb-6 aspect-[3/1] sm:mt-0 sm:rounded-card lg:hidden" />
          <header className="mb-8 grid gap-3">
            <h1 id={headingId} ref={heading} tabIndex={-1} className="m-0 text-h1 text-balance text-ink outline-none">
              {title}
            </h1>
            {lead ? <p className="m-0 max-w-prose text-body text-ink-2">{lead}</p> : null}
          </header>
          {children}
        </section>
        <div className="hidden min-w-0 lg:col-span-6 lg:col-start-7 lg:flex">{aside ?? <AuthPlate photo={photo} />}</div>
      </div>
    </div>
  );
}

/** Cadre commun aux panneaux de droite : la teinte du milieu de l'animal montré. */
export function AuthPanel({ children, photo = 'catStraw', className }: { children: ReactNode; photo?: PhotoKey; className?: string }) {
  return (
    <aside
      data-place={PHOTO_PLACE[photo] ?? 'cat'}
      className={cx(
        'flex w-full flex-col gap-8 overflow-hidden rounded-card bg-tint p-6 text-ink xl:p-8',
        className,
      )}
    >
      {children}
    </aside>
  );
}

/**
 * Planche de droite : une photo d'animal (Commons, créditée), puis trois raisons de tenir le
 * carnet. Les textes restent lisibles (pas d'aria-hidden).
 */
export function AuthPlate({ photo = 'catStraw' }: { photo?: PhotoKey }) {
  const t = useTranslations();
  return (
    <AuthPanel photo={photo}>
      <CommonsPhoto photo={photo} />
      <div className="grid gap-5">
        <p className="m-0 font-display text-h2 font-semibold text-ink">{t('authFrame.title')}</p>
        <ul className="m-0 grid list-none gap-0 p-0">
          {[1, 2, 3].map((n) => (
            <li key={n} className="border-t border-line py-3 text-ui leading-6 text-ink-2">
              {t(`authFrame.point${n}`)}
            </li>
          ))}
        </ul>
      </div>
    </AuthPanel>
  );
}

/** Séparateur « ou » entre le formulaire et l'essai sans compte. */
export function OrDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-meta text-ink-2">
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      <span>{label}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </div>
  );
}

export default AuthFrame;
