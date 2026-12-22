import { useEffect, useState, useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * Reprend ce qui a été tapé ou coché avant que la page réponde. Sur un téléphone lent, on remplit un
 * formulaire dès qu'il s'affiche ; React remettrait alors chaque champ à sa valeur de départ.
 *
 * Seulement quand la page arrive du serveur : après un lien interne, l'écran précédent est encore là
 * pendant le rendu, et ses champs (un mot de passe) passeraient dans le nouveau formulaire.
 */
function useEarly<T extends string | boolean>(id: string, read: (input: HTMLInputElement) => T, apply: (value: T) => void) {
  const fromServer = useSyncExternalStore(never, () => false, () => true);
  const [early] = useState(() => {
    const input = fromServer && typeof document !== 'undefined' ? document.getElementById(id) : null;
    return input instanceof HTMLInputElement ? read(input) : null;
  });
  useEffect(() => {
    if (early) apply(early);
    // Une seule reprise, au montage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export const useEarlyText = (id: string, apply: (value: string) => void) => useEarly(id, (input) => input.value, apply);

export const useEarlyCheck = (id: string, apply: (value: boolean) => void) => useEarly(id, (input) => input.checked, apply);
