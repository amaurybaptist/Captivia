import { PLACE_IMAGES, type Place } from '@/lib/place';
import { cx } from './cx';

export interface PlaceSceneProps {
  place: Place;
  /** Photo de l'animal : elle prend la place du décor. */
  photo?: string;
  /** Texte de la photo ; vide quand le nom est écrit à côté. */
  alt?: string;
  sizes?: string;
  /** Petite vignette : cadrage serré sur le repère du décor. */
  thumb?: boolean;
  className?: string;
}

const srcSet = (name: string) => `/images/places/${name}-800.webp 800w, /images/places/${name}-1560.webp 1560w`;

/**
 * Haut d'un écran d'animal : sa photo, ou l'endroit où il vit. Deux lumières, choisies par le thème ;
 * `loading="lazy"` : celle qui reste masquée n'est jamais téléchargée.
 */
export default function PlaceScene({ place, photo, alt = '', sizes = '(min-width: 1024px) 60vw, 100vw', thumb = false, className }: PlaceSceneProps) {
  const { day, night } = PLACE_IMAGES[place];
  return (
    <div className={cx('cv-scene', thumb && 'cv-scene--thumb', className)}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo de l'utilisateur (data URL ou adresse libre)
        <img src={photo} alt={alt} />
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- variantes produites à l'avance */}
          <img className="cv-scene__day" src={`/images/places/${day}-800.webp`} srcSet={srcSet(day)} sizes={sizes} alt="" loading="lazy" decoding="async" />
          {/* eslint-disable-next-line @next/next/no-img-element -- variantes produites à l'avance */}
          <img className="cv-scene__night" src={`/images/places/${night}-800.webp`} srcSet={srcSet(night)} sizes={sizes} alt="" loading="lazy" decoding="async" />
        </>
      )}
    </div>
  );
}

export { PlaceScene };
