import { isPendingStoreLink, publishedStoreLinks, storeLinks } from '../store-links';

describe('storeLinks', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_APP_STORE_URL;
    delete process.env.NEXT_PUBLIC_PLAY_STORE_URL;
  });

  it('liens en attente tant que les fiches ne sont pas publiées', () => {
    const links = storeLinks();
    expect(links.map((l) => l.name)).toEqual(['App Store', 'Google Play']);
    expect(links.every(isPendingStoreLink)).toBe(true);
  });

  it('URL https renseignées ; une valeur non https reste en attente', () => {
    process.env.NEXT_PUBLIC_APP_STORE_URL = 'https://apps.apple.com/app/id0000000000';
    process.env.NEXT_PUBLIC_PLAY_STORE_URL = 'http://play.google.com/store/apps/details?id=app.captivia';
    const [appStore, play] = storeLinks();
    expect(appStore.href).toBe('https://apps.apple.com/app/id0000000000');
    expect(isPendingStoreLink(appStore)).toBe(false);
    expect(isPendingStoreLink(play)).toBe(true);
  });

  it('seuls les stores où l’app est publiée sont annoncés', () => {
    expect(publishedStoreLinks()).toEqual([]);
    process.env.NEXT_PUBLIC_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.captivia';
    expect(publishedStoreLinks().map((link) => link.platform)).toEqual(['Android']);
  });
});
