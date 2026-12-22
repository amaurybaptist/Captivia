/**
 * Partager une page publique et son QR code. App native : feuille de partage du système
 * (@capacitor/share, chargé à la demande) ; web : `navigator.share` s'il existe, sinon copie du lien.
 */
import { isShareCancelled } from './carnet-share';
import { isNative } from './platform';

/** Marge blanche autour du QR code, en modules : en dessous de 4, des lecteurs échouent. */
export const QR_QUIET_ZONE = 4;

const cancelled = (err: unknown) => isShareCancelled(err) || (err as { name?: string } | null)?.name === 'AbortError';

/** Copie `text`. Faux si le navigateur refuse : l'appelant laisse le texte sélectionnable. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Contexte non sécurisé ou permission refusée : ancienne voie.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  // Dans une modale, le focus est piégé : la zone est ajoutée à côté de l'élément actif.
  (document.activeElement?.parentElement ?? document.body).appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/** `copied` : aucun partage système sur cet appareil, le lien est dans le presse-papiers. */
export type ShareOutcome = 'shared' | 'cancelled' | 'copied' | 'failed';

export async function shareLink({ title, text, url }: { title: string; text: string; url: string }): Promise<ShareOutcome> {
  try {
    if (isNative()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, url, dialogTitle: title });
      return 'shared';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (err) {
    if (cancelled(err)) return 'cancelled';
    if (isNative()) return 'failed';
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}

/** Tracé SVG d'un QR code (un carré par module noir), sans la marge blanche. */
export async function qrMatrix(url: string): Promise<{ size: number; path: string }> {
  const { default: QRCode } = await import('qrcode');
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue;
      // Modules voisins fusionnés : pas de liseré blanc à l'impression.
      let width = 1;
      while (x + width < size && data[y * size + x + width]) width++;
      path += `M${x} ${y}h${width}v1h-${width}z`;
      x += width - 1;
    }
  }
  return { size, path };
}

/** « qr-moka.png » : lettres et chiffres seulement. */
export function qrFileName(animalName: string): string {
  const slug = animalName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `qr-${slug || 'animal'}.png`;
}

/** QR code en PNG de 1024 px (net sur une médaille gravée) : téléchargé, ou partagé depuis l'app. */
export async function saveQrPng({ url, fileName, title }: { url: string; fileName: string; title: string }): Promise<ShareOutcome> {
  try {
    const { default: QRCode } = await import('qrcode');
    const dataUrl = await QRCode.toDataURL(url, { width: 1024, margin: QR_QUIET_ZONE, errorCorrectionLevel: 'M' });
    if (isNative()) {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
      const { uri } = await Filesystem.writeFile({ path: fileName, data: dataUrl.split(',')[1], directory: Directory.Cache });
      await Share.share({ title, dialogTitle: title, files: [uri] });
      return 'shared';
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return 'shared';
  } catch (err) {
    return cancelled(err) ? 'cancelled' : 'failed';
  }
}
