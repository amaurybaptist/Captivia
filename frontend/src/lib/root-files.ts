/**
 * Fichiers servis à la racine du site (`public/` et fichiers de métadonnées de `src/app`). Le middleware
 * envoie toute autre adresse à extension (`/inconnu.png`) vers la page 404 : un fichier ajouté à la racine
 * s'ajoute ici (vérifié par `__tests__/root-files.test.ts`).
 */
export const ROOT_FILES: readonly string[] = [
  'app-launch.js',
  'apple-icon.png',
  'apple-touch-icon.png',
  'badge.png',
  'favicon.ico',
  'icon-512.png',
  'icon.png',
  'manifest-de.webmanifest',
  'manifest-en.webmanifest',
  'manifest-es.webmanifest',
  'manifest-fr.webmanifest',
  'manifest-it.webmanifest',
  'manifest-pt.webmanifest',
  'quick-contact.js',
  'robots.txt',
  'sitemap.xml',
  'sw.js',
  'theme-init.js',
];
