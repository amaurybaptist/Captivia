/** Titres d'onglet : propres à chaque page, traduits, sans nom de site doublé. */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { render, waitFor } from '@testing-library/react';
import { useDocumentTitle } from '@/lib/use-document-title';

const APP = join(process.cwd(), 'src/app/[locale]');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));

it.each(['guides', 'parametres/compte', 'parametres/notifications', 'parametres/abonnement', 'parametres/grade'])('/%s a son propre titre', (page) => {
  expect(readFileSync(join(APP, '(app)', page, 'layout.tsx'), 'utf8')).toContain('generateMetadata');
});

it('aucune page n’ajoute « Captivia » à un titre : le gabarit du layout racine le fait', () => {
  const doubled = files(APP).filter((file) => /\.tsx$/.test(file) && /title: [`'"][^`'"]*[|·] Captivia/.test(readFileSync(file, 'utf8')));
  expect(doubled).toEqual([]);
});

it('la fiche d’un animal porte son nom une fois chargée', () => {
  const Page = ({ name }: { name?: string }) => {
    useDocumentTitle(name);
    return null;
  };
  document.title = 'Mes animaux · Captivia';
  const { rerender, unmount } = render(<Page />);
  expect(document.title).toBe('Mes animaux · Captivia');
  rerender(<Page name="Mochi" />);
  expect(document.title).toBe('Mochi · Captivia');
  unmount();
  expect(document.title).toBe('Mes animaux · Captivia');
});

it('le titre de la page suivante n’est pas écrasé au départ de la fiche', () => {
  const Page = () => {
    useDocumentTitle('Mochi');
    return null;
  };
  document.title = 'Mes animaux · Captivia';
  const { unmount } = render(<Page />);
  document.title = 'Agenda · Captivia';
  unmount();
  expect(document.title).toBe('Agenda · Captivia');
});

it('le titre des métadonnées, posé après l’hydratation, ne reprend pas le dessus', async () => {
  const Page = () => {
    useDocumentTitle('Mochi');
    return null;
  };
  document.title = 'Mes animaux · Captivia';
  render(<Page />);
  document.title = 'Mes animaux · Captivia';
  await waitFor(() => expect(document.title).toBe('Mochi · Captivia'));
});
