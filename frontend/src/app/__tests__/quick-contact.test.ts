import { readFileSync } from 'node:fs';
import path from 'node:path';
import { phoneHref } from '@/components/animal-share/format';

const source = readFileSync(path.join(process.cwd(), 'public/quick-contact.js'), 'utf8');

/** Exécute le script comme la page le fait, avec la réponse de l'API donnée. */
async function run(profile: unknown, ok = true) {
  document.body.innerHTML = '<div id="quick-contact" data-call="Appeler le {number}" data-write="Écrire" data-look="btn"></div>';
  const script = document.createElement('script');
  script.dataset.url = 'https://api.example.test/public/animal/abc?photo=0';
  Object.defineProperty(document, 'currentScript', { value: script, configurable: true });
  const get = jest.fn().mockResolvedValue({ ok, json: async () => profile });
  globalThis.fetch = get;
  new Function(source)();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(get).toHaveBeenCalledWith('https://api.example.test/public/animal/abc?photo=0');
  return document.querySelector<HTMLAnchorElement>('#quick-contact a');
}
const lost = (kind: string, value: string) => ({ lost: { contact: { kind, value } } });

describe('contact affiché avant la page', () => {
  it.each(['06 12 34 56 78', '+33 (0)6 12 34 56 78', '0033 (0)6 12 34 56 78', '(+33) 6 12 34 56 78', '(0)2 123 45 67'])('%s : même lien que la page', async (value) => {
    const link = await run(lost('phone', value));
    expect(link?.getAttribute('href')).toBe(phoneHref('tel', value));
    expect(link).toHaveTextContent(`Appeler le ${value}`);
  });

  it('e-mail : bouton « Écrire »', async () => {
    const link = await run(lost('email', 'moka+chat@example.test'));
    expect(link?.getAttribute('href')).toBe('mailto:moka%2Bchat@example.test');
    expect(link).toHaveTextContent('Écrire');
  });

  it('sans contact public, ou lien inconnu : rien', async () => {
    expect(await run({ lost: { contact: null } })).toBeNull();
    expect(await run({})).toBeNull();
    expect(await run(null, false)).toBeNull();
  });
});
