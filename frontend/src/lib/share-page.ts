/**
 * Partage d'une page du site : feuille de partage du téléphone (app native, puis navigateur), sinon
 * copie de l'adresse. L'adresse est celle du site public, jamais celle de la WebView.
 */
import { copyText } from './clipboard';
import { isShareCancelled } from './save-file';
import { isNative } from './platform';
import { webPageUrl } from './site-url';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** `path` : chemin web sans locale (`/communaute/publication/<id>`). */
export async function shareWebPage({ locale, path, title }: { locale: string; path: string; title: string }): Promise<ShareOutcome> {
  const url = webPageUrl(locale, path);
  try {
    if (isNative()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, url, dialogTitle: title });
      return 'shared';
    }
    // Ordinateur : la feuille du système est rare et pauvre, l'adresse copiée sert mieux.
    if (typeof navigator.share === 'function' && window.matchMedia?.('(pointer: coarse)').matches) {
      await navigator.share({ title, url });
      return 'shared';
    }
  } catch (err) {
    if (isShareCancelled(err) || (err instanceof DOMException && err.name === 'AbortError')) return 'cancelled';
  }
  try {
    await copyText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
