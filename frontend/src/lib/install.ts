/**
 * Installation du site comme app (manifeste + public/app-launch.js). Sans objet dans l'app native.
 * L'invitation n'apparaît qu'à partir du deuxième jour d'utilisation, et plus jamais une fois refusée.
 */
import { readStorage, writeStorage } from './session';
import { IS_MOBILE_BUILD, isNative } from './platform';

/** Événement Chromium absent des types du DOM. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    captiviaInstallPrompt?: InstallPromptEvent | null;
  }
}

/** `prompt` : le navigateur sait installer ; `ios` : ajout par le menu Partager ; `null` : rien à proposer. */
export type InstallMode = 'prompt' | 'ios' | null;

export const INSTALL_CHANGE_EVENT = 'captivia-install-change';

function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Tout navigateur d'iPhone ou d'iPad ; un iPad se présente comme un Mac tactile. */
function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function installMode(): InstallMode {
  if (typeof window === 'undefined' || IS_MOBILE_BUILD || isNative() || isStandalone()) return null;
  if (window.captiviaInstallPrompt) return 'prompt';
  return isIos() ? 'ios' : null;
}

export function subscribeInstall(listener: () => void): () => void {
  window.addEventListener(INSTALL_CHANGE_EVENT, listener);
  return () => window.removeEventListener(INSTALL_CHANGE_EVENT, listener);
}

/** Ouvre la fenêtre d'installation du navigateur ; elle ne peut servir qu'une fois. */
export async function promptInstall(): Promise<boolean> {
  const event = window.captiviaInstallPrompt;
  if (!event) return false;
  window.captiviaInstallPrompt = null;
  try {
    await event.prompt();
    return (await event.userChoice).outcome === 'accepted';
  } catch {
    return false;
  } finally {
    window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
  }
}

const INVITE_KEY = 'captivia.installInvite';

interface InviteState {
  /** Premier jour d'utilisation sur cet appareil (AAAA-MM-JJ). */
  firstDay: string;
  dismissed: boolean;
}

function readInvite(): InviteState | null {
  try {
    const value = JSON.parse(readStorage(INVITE_KEY) ?? 'null') as Partial<InviteState> | null;
    return value && typeof value.firstDay === 'string' ? { firstDay: value.firstDay, dismissed: value.dismissed === true } : null;
  } catch {
    return null;
  }
}

const dayOf = (date: Date) => date.toLocaleDateString('sv-SE');
const saveInvite = (state: InviteState) => writeStorage(INVITE_KEY, JSON.stringify(state));

/** Retient la première visite et dit si l'invitation peut s'afficher aujourd'hui. */
export function visitAllowsInvite(now = new Date()): boolean {
  const state = readInvite();
  if (!state) saveInvite({ firstDay: dayOf(now), dismissed: false });
  return state !== null && state.firstDay !== dayOf(now) && !state.dismissed;
}

/** « Ne plus proposer » : définitif sur cet appareil ; « Compte » garde la proposition. */
export function dismissInvite(now = new Date()) {
  saveInvite({ firstDay: readInvite()?.firstDay ?? dayOf(now), dismissed: true });
}
