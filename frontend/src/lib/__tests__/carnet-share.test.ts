import { buildCarnetHtml, canShareCarnetOnWeb, carnetFileName, shareCarnetOnWeb } from '../carnet-share';

/** Revue frontend, constat 8 : partage natif du carnet (window.print() inopérant en WebView). */
describe('carnet-share', () => {
  it('buildCarnetHtml : document autonome, titre échappé, styles inclus', () => {
    const html = buildCarnetHtml({
      lang: 'fr',
      title: 'Carnet de santé - <Rango>',
      css: '.a{color:red}</style><script>',
      bodyHtml: '<article class="carnet-sheet">ok</article>',
    });
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<title>Carnet de santé - &lt;Rango&gt;</title>');
    expect(html).toContain('.a{color:red}<\\/style><script>');
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    expect(html).toContain('<article class="carnet-sheet">ok</article>');
  });

  it('carnetFileName : nom de fichier sûr (accents, espaces, caractères spéciaux)', () => {
    expect(carnetFileName('Rängo le Gecko !', '2026-10-02')).toBe('carnet-rango-le-gecko-2026-10-02.html');
    expect(carnetFileName('../..', '2026-10-02')).toBe('carnet-animal-2026-10-02.html');
    expect(carnetFileName('Rango', '2026-10-02', 'json')).toBe('carnet-rango-2026-10-02.json');
  });

  it('web : le partage n’est proposé que si le navigateur accepte un fichier', async () => {
    expect(canShareCarnetOnWeb()).toBe(false);
    const webShare = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { canShare: jest.fn(() => true), share: webShare });
    expect(canShareCarnetOnWeb()).toBe(true);
    await shareCarnetOnWeb({ fileName: 'carnet-rango.html', html: '<html></html>', title: 'Carnet' });
    expect(webShare).toHaveBeenCalledWith({ title: 'Carnet', files: [expect.objectContaining({ name: 'carnet-rango.html', type: 'text/html' })] });
    Object.assign(navigator, { canShare: undefined, share: undefined });
  });
});
