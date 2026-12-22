import { isNative } from '@/lib/platform';
import { downloadBlob } from '@/lib/account-api';
import { isShareCancelled } from '@/lib/carnet-share';

/**
 * Remet un fichier texte à la personne : téléchargement sur le web, feuille de partage dans l'app
 * (un lien de téléchargement y est sans effet). Fermer la feuille de partage n'est pas une erreur.
 */
export async function saveTextFile({ fileName, content, type, title }: { fileName: string; content: string; type: string; title: string }): Promise<void> {
  if (!isNative()) {
    downloadBlob(new Blob([content], { type }), fileName);
    return;
  }
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const { uri } = await Filesystem.writeFile({ path: fileName, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ title, dialogTitle: title, files: [uri] });
  } catch (err) {
    if (!isShareCancelled(err)) throw err;
  }
}
