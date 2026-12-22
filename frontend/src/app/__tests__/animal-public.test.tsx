import { act, fireEvent, render, screen } from '@testing-library/react';
import { Suspense } from 'react';

// Les vrais textes : c'est ce que lit la personne qui a trouvé l'animal.
jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { NextIntlClientProvider } from 'next-intl';
import { ApiError, api, type PublicAnimalProfile } from '@/lib/api';
import AnimalPublicPage from '@/app/[locale]/(marketing)/animal-public/[slug]/page';
import de from '../../../messages/de.json';
import fr from '../../../messages/fr.json';

const profile: PublicAnimalProfile = {
  name: 'Moka',
  species: { commonName: 'Chat domestique', scientificName: 'Felis catus', category: 'mammifère', names: {} },
  sex: 'female',
  birthYear: 2021,
  photo: null,
};
const lost: NonNullable<PublicAnimalProfile['lost']> = {
  since: '2026-12-01',
  place: 'Rue des Lilas',
  message: 'Très craintive',
  contact: { kind: 'phone', value: '06 12 34 56 78' },
  distinctiveMarks: 'Collier rouge',
  sterilized: true,
  identified: true,
  relay: true,
};

const renderPage = (locale: 'fr' | 'de' = 'fr') => {
  const params = Promise.resolve({ locale, slug: 'slug-test' });
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === 'fr' ? fr : de} timeZone="Europe/Paris">
      <Suspense>
        <AnimalPublicPage params={params} />
      </Suspense>
    </NextIntlClientProvider>,
  );
};

describe('page publique d’un animal', () => {
  const getPublicAnimal = jest.spyOn(api, 'getPublicAnimal');
  const sendSighting = jest.spyOn(api, 'sendSighting');

  beforeEach(() => {
    getPublicAnimal.mockReset().mockResolvedValue(profile);
    sendSighting.mockReset().mockResolvedValue({ status: 'sent' });
  });

  it('en temps normal : présentation courte, silhouette du groupe, aucun contact', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Moka' })).toBeInTheDocument();
    expect(screen.getByText('Chat domestique · Femelle · Née en 2021')).toBeInTheDocument();
    expect(container.querySelector('svg[data-kind="mammal"]')).not.toBeNull();
    expect(screen.queryByText('J’ai vu cet animal')).not.toBeInTheDocument();
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it('hors français : l’animal courant est nommé dans la langue du passant', async () => {
    renderPage('de');
    expect(await screen.findByText('Katze · Weiblich · Geboren 2021')).toBeInTheDocument();
  });

  it('hors français, espèce rare : le groupe traduit, jamais le nom français', async () => {
    getPublicAnimal.mockResolvedValue({ ...profile, species: { ...profile.species!, scientificName: 'Genetta genetta' } });
    renderPage('de');
    expect(await screen.findByText('Säugetier · Weiblich · Geboren 2021')).toBeInTheDocument();
    expect(screen.queryByText(/Chat domestique/)).not.toBeInTheDocument();
  });

  it('pendant un avis : depuis quand, où, comment le reconnaître, comment appeler', async () => {
    getPublicAnimal.mockResolvedValue({ ...profile, lost });
    const { container } = renderPage();
    expect(await screen.findByText('Perdue depuis le 1 décembre 2026')).toBeInTheDocument();
    for (const text of ['Rue des Lilas', 'Collier rouge', 'Très craintive', 'Animal identifié', 'Stérilisée']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // Sans photo, pas de silhouette de groupe : elle ferait chercher un autre animal.
    expect(container.querySelector('svg[data-kind]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Appeler le 06 12 34 56 78' })).toHaveAttribute('href', 'tel:0612345678');
    expect(screen.getByRole('link', { name: 'Envoyer un SMS' })).toHaveAttribute('href', 'sms:0612345678');
  });

  it('contact e-mail : lien sans en-tête injectable', async () => {
    getPublicAnimal.mockResolvedValue({ ...profile, name: 'Moka&bcc=x', lost: { ...lost, contact: { kind: 'email', value: 'moi@example.test' } } });
    renderPage();
    const link = await screen.findByRole('link', { name: 'Écrire un e-mail' });
    expect(link).toHaveAttribute('href', `mailto:moi@example.test?subject=${encodeURIComponent('J’ai vu Moka&bcc=x')}`);
  });

  it('« J’ai vu cet animal » : ouvert d’emblée sans contact, message transmis puis confirmé', async () => {
    getPublicAnimal.mockResolvedValue({ ...profile, lost: { ...lost, contact: null } });
    renderPage();
    const message = await screen.findByLabelText(/Où et quand/);
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le message' }));
    expect(await screen.findByText('Écrivez au moins quelques mots.')).toBeInTheDocument();
    expect(sendSighting).not.toHaveBeenCalled();

    fireEvent.change(message, { target: { value: ' Près de la gare ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le message' }));
    expect(await screen.findByText('Message envoyé. Merci de votre aide.')).toBeInTheDocument();
    expect(sendSighting).toHaveBeenCalledWith('slug-test', { message: 'Près de la gare' });
  });

  it.each([
    [new ApiError(503, 'raw', 'SIGHTING_NOT_SENT'), 'Votre message n’est pas parti. Réessayez dans un instant.'],
    [new ApiError(429, 'raw'), 'Trop de messages ont été envoyés. Réessayez plus tard, ou utilisez le contact affiché s’il y en a un.'],
    [new ApiError(404, 'raw'), /Cet avis n’est plus en ligne/],
  ])('message non transmis : le dire et garder le texte (%#)', async (error, expected) => {
    getPublicAnimal.mockResolvedValue({ ...profile, lost: { ...lost, contact: null } });
    sendSighting.mockRejectedValue(error);
    renderPage();
    fireEvent.change(await screen.findByLabelText(/Où et quand/), { target: { value: 'Près de la gare' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer le message' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(screen.getByLabelText(/Où et quand/)).toHaveValue('Près de la gare');
    expect(screen.queryByText('raw')).not.toBeInTheDocument();
  });

  it('adresse du compte non confirmée : aucun formulaire dont le message se perdrait', async () => {
    getPublicAnimal.mockResolvedValue({ ...profile, lost: { ...lost, relay: false } });
    renderPage();
    await screen.findByRole('link', { name: /Appeler/ });
    expect(screen.queryByRole('button', { name: 'J’ai vu cet animal' })).not.toBeInTheDocument();
  });

  it('lien inactif : page utile, sans dire si l’animal existe', async () => {
    getPublicAnimal.mockRejectedValue(new ApiError(404, 'Animal not found'));
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Cette page n’est pas en ligne' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Vous avez trouvé un animal/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir mes animaux' })).toHaveAttribute('href', '/mes-animaux');
    expect(screen.queryByText('Animal not found')).not.toBeInTheDocument();
  });

  it('photo de la fiche : le contact s’affiche sans l’attendre, même si elle n’arrive jamais', async () => {
    getPublicAnimal.mockImplementation((_slug, options) =>
      options?.photo === false ? Promise.resolve({ ...profile, photoLater: true, lost }) : new Promise(() => undefined),
    );
    renderPage();
    expect(await screen.findByRole('link', { name: /Appeler/ })).toBeInTheDocument();
    expect(getPublicAnimal).toHaveBeenNthCalledWith(1, 'slug-test', { photo: false });
    expect(getPublicAnimal).toHaveBeenNthCalledWith(2, 'slug-test');
    expect(screen.queryByRole('img', { name: 'Moka' })).not.toBeInTheDocument();
  });

  it('photo de la fiche : ajoutée dès qu’elle arrive', async () => {
    getPublicAnimal.mockImplementation((_slug, options) =>
      Promise.resolve(options?.photo === false ? { ...profile, photoLater: true, lost } : { ...profile, photo: 'data:image/png;base64,AA', lost }),
    );
    renderPage();
    expect(await screen.findByRole('img', { name: 'Moka' })).toBeInTheDocument();
    expect(getPublicAnimal).toHaveBeenCalledTimes(2);
  });

  describe('réseau coupé', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());
    const offline = new TypeError('Failed to fetch');
    const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

    it('la page réessaie seule, sans demander un geste', async () => {
      getPublicAnimal.mockRejectedValueOnce(offline).mockResolvedValue({ ...profile, lost });
      renderPage();
      await wait(0);
      await wait(1600);
      expect(screen.getByRole('link', { name: /Appeler/ })).toBeInTheDocument();
    });

    it('ce n’est pas un lien inactif : on peut réessayer, et le retour du réseau suffit', async () => {
      getPublicAnimal.mockRejectedValue(offline);
      const { container } = renderPage();
      // Le numéro que `quick-contact.js` a déjà affiché reste là même si la suite échoue.
      container.querySelector('#quick-contact')!.append('Appeler le 06');
      await wait(0);
      await wait(1600);
      await wait(4100);
      expect(getPublicAnimal).toHaveBeenCalledTimes(3);
      expect(screen.getByText('Appeler le 06')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
      getPublicAnimal.mockResolvedValue(profile);
      act(() => void window.dispatchEvent(new Event('online')));
      await wait(0);
      expect(screen.getByRole('heading', { level: 1, name: 'Moka' })).toBeInTheDocument();
    });
  });
});
