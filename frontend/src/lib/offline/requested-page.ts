import { APP_HOME_PATH } from '../config';

/** Page demandée sans réseau (`/hors-ligne?from=`, posé par public/sw.js) ; jamais une adresse d'un autre site. */
export function requestedPage(search: string): string {
  const from = new URLSearchParams(search).get('from') ?? '';
  return /^\/(?![/\\])/.test(from) && !from.includes('/hors-ligne') ? from : APP_HOME_PATH;
}
