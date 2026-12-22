/**
 * Remise d'un fichier à l'utilisateur, seule façon de le faire dans l'app :
 *  - site : téléchargement du navigateur ;
 *  - app native : la WebView ignore `<a download>` et `window.print()`. Le fichier est écrit dans le
 *    cache de l'app, puis confié à la feuille de partage (enregistrer, envoyer, imprimer…).
 *
 * N'annoncez le résultat qu'une fois la promesse tenue, d'après la valeur renvoyée.
 * Les plugins sont importés à la demande et déstructurés ici même (voir `platform.ts`).
 */
import { isNative } from './platform';

/** `cancelled` : la feuille de partage a été refermée, ce n'est pas une erreur. */
export type SaveOutcome = 'downloaded' | 'shared' | 'cancelled';

/** Délai avant de libérer l'URL : certains navigateurs lisent le blob bien après le clic. */
export const REVOKE_DELAY_MS = 60_000;

/** Partage en cours : le système n'en accepte qu'un, et le dossier du premier ne doit pas être vidé. */
let sharing = false;

/** Sous-dossier du cache de l'app, vidé avant chaque partage. */
const SHARE_DIR = 'partage';

/** true si l'utilisateur a simplement fermé la feuille de partage (pas une erreur). */
export function isShareCancelled(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /cancel/i.test(message);
}

/** Morceau de nom de fichier sûr : minuscules sans accent, chiffres et tirets. */
export function fileSlug(value: string, fallback: string): string {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  );
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('file read'));
    reader.readAsDataURL(blob);
  });
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/**
 * App native : un second appui pendant un partage est ignoré (`cancelled`).
 * @param title Titre de la feuille de partage (app native) ; le nom du fichier par défaut.
 * @throws si le fichier n'a pas pu être écrit ou partagé.
 */
export async function saveOrShareFile(blob: Blob, fileName: string, title = fileName): Promise<SaveOutcome> {
  if (!isNative()) {
    download(blob, fileName);
    return 'downloaded';
  }
  if (sharing) return 'cancelled';
  sharing = true;
  try {
    return await share(blob, fileName, title);
  } finally {
    sharing = false;
  }
}

async function share(blob: Blob, fileName: string, title: string): Promise<SaveOutcome> {
  const [{ Filesystem, Directory }, { Share }, data] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
    toBase64(blob),
  ]);
  // Un export contient des données personnelles : aucun ne reste dans le cache après le suivant.
  await Filesystem.rmdir({ path: SHARE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.writeFile({
    path: `${SHARE_DIR}/${fileName}`,
    data,
    directory: Directory.Cache,
    recursive: true,
  });
  try {
    await Share.share({ title, dialogTitle: title, files: [uri] });
  } catch (err) {
    if (isShareCancelled(err)) return 'cancelled';
    throw err;
  }
  return 'shared';
}
