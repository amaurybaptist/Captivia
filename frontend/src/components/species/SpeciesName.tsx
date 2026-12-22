import type { SpeciesDisplayName } from '@/lib/species';

/**
 * Nom d'une espèce tel que `speciesDisplayName` l'a choisi, avec la langue qu'il faut annoncer :
 * italique pour un nom latin, `lang="fr"` pour un nom français montré dans une autre langue.
 */
export function SpeciesName({ display }: { display: SpeciesDisplayName }) {
  if (display.isLatin) {
    return (
      <i lang="la" className="latin">
        {display.name}
      </i>
    );
  }
  return display.lang ? <span lang={display.lang}>{display.name}</span> : <>{display.name}</>;
}

export default SpeciesName;
