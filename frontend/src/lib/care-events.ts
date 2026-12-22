/**
 * Événements des soins, écoutés par le pont de l'app native pour reprogrammer les rappels du
 * téléphone.
 *  - `scheduled` : un soin à rappeler vient d'être créé (l'app peut proposer les notifications) ;
 *  - `changed`   : un soin a été coché, reporté, modifié ou supprimé, ou un réglage a changé ;
 *  - `time zone` : le fuseau du compte a changé, les écrans ouverts relisent l'agenda.
 */
export const CARE_SCHEDULED_EVENT = 'captivia:care-scheduled';
export const CARE_CHANGED_EVENT = 'captivia:care-changed';
export const TIME_ZONE_CHANGED_EVENT = 'captivia:time-zone-changed';

function emit(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(name));
  } catch {
    // environnement sans Event constructible : sans conséquence
  }
}

export function notifyCareScheduled(): void {
  emit(CARE_SCHEDULED_EVENT);
}

export function notifyCareChanged(): void {
  emit(CARE_CHANGED_EVENT);
}

export function notifyTimeZoneChanged(): void {
  emit(TIME_ZONE_CHANGED_EVENT);
}
