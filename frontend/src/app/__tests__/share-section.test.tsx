import { TextEncoder } from 'node:util';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// jsdom ne fournit pas TextEncoder, dont la bibliothèque de QR code a besoin (tous les navigateurs l'ont).
Object.assign(globalThis, { TextEncoder });

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
let mockUser: Record<string, unknown> = {};
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
const shareLink = jest.fn();
jest.mock('@/lib/share', () => ({ ...jest.requireActual('@/lib/share'), shareLink: (...args: unknown[]) => shareLink(...args) }));

import { NextIntlClientProvider } from 'next-intl';
import { api, type Animal, type LostNoticeInput, type LostNoticeState, type PublicLinkState } from '@/lib/api';
import { localDayKey } from '@/lib/dates';
import { requestLostNotice } from '@/components/animal-share/useNoticeAnchor';
import ShareQrSection from '@/app/[locale]/(app)/mes-animaux/[id]/_components/ShareQrSection';
import fr from '../../../messages/fr.json';

const animal = { id: 'a1', name: 'Moka', speciesId: 1, sex: 'female', birthDate: '2021-06-15T00:00:00.000Z', photos: ['data:image/png;base64,AA'] } as Animal;
const none: LostNoticeState = {
  active: false,
  lapsed: false,
  askStillLost: false,
  onlineUntil: null,
  online: false,
  slug: null,
  url: null,
  since: null,
  place: null,
  message: null,
  contact: null,
  distinctiveMarks: 'Oreille fendue',
  sterilized: false,
  identified: true,
  relay: true,
  relayOffered: true,
  species: { commonName: 'Chat domestique', scientificName: 'Felis catus', category: 'mammifère', names: {} },
};
const active: LostNoticeState = {
  ...none,
  active: true,
  onlineUntil: '2027-03-01',
  online: true,
  slug: 'abc',
  url: 'https://app.example.test/animal-public/abc',
  since: '2026-12-01',
  place: 'Montreuil',
  message: 'Craintive',
  contact: { kind: 'phone', value: '06 12 34 56 78' },
};
const linkOff: PublicLinkState = { enabled: false, showHealth: false, slug: null, url: null };
const linkOn: PublicLinkState = { enabled: true, showHealth: false, slug: 'abc', url: active.url };

const section = (token: string) => (
  <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
    <ShareQrSection animal={animal} token={token} locale="fr" />
  </NextIntlClientProvider>
);
const renderSection = () => render(section('t'));

describe('ShareQrSection', () => {
  const getLost = jest.spyOn(api, 'getLostNotice');
  const getLink = jest.spyOn(api, 'getAnimalPublicLink');
  const publish = jest.spyOn(api, 'publishLostNotice');
  const close = jest.spyOn(api, 'closeLostNotice');
  const confirm = jest.spyOn(api, 'confirmLostNotice');
  const regenerate = jest.spyOn(api, 'regenerateAnimalPublicLink');

  beforeEach(() => {
    mockUser = { email: 'compte@example.test', isPremium: false, isGuest: false };
    getLost.mockReset().mockResolvedValue(none);
    getLink.mockReset().mockResolvedValue(linkOff);
    publish.mockReset().mockResolvedValue(active);
    close.mockReset().mockResolvedValue(none);
    confirm.mockReset().mockResolvedValue(active);
    regenerate.mockReset().mockResolvedValue({ ...linkOn, slug: 'new' });
    shareLink.mockReset().mockResolvedValue('shared');
  });

  it('compte gratuit : avis ouvert, page permanente annoncée comme Premium, sans case à cocher', async () => {
    renderSection();
    expect(await screen.findByRole('button', { name: 'Signaler sa disparition' })).toBeEnabled();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Premium/ })).toHaveAttribute('href', '/parametres/abonnement');
  });

  it('invité : le compte est expliqué, aucune requête refusée', async () => {
    mockUser = { email: null, isGuest: true, isPremium: false };
    renderSection();
    expect(screen.getByText(/Tout ce que vous avez déjà saisi est conservé/)).toBeInTheDocument();
    expect(getLost).not.toHaveBeenCalled();
  });

  const openForm = async () => {
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Signaler sa disparition' }));
    const dialog = await screen.findByRole('dialog');
    return { dialog, form: within(dialog) };
  };

  it('avis : l’adresse du compte n’est jamais remplie d’office, seulement sur un geste', async () => {
    const { dialog, form } = await openForm();
    expect(form.getByLabelText(/Perdue depuis le/)).toHaveValue(localDayKey(new Date()));
    expect(form.getByLabelText('Signes particuliers')).toHaveValue('Oreille fendue');

    fireEvent.click(form.getByLabelText('Par e-mail'));
    const email = form.getByLabelText(/Adresse affichée sur l’avis/);
    expect(email).toHaveValue('');
    expect(dialog.innerHTML).not.toContain('compte@example.test');
    fireEvent.click(form.getByText('Voir l’aperçu'));
    expect(form.getByText('Indiquez un moyen de vous joindre.')).toBeInTheDocument();
    fireEvent.click(form.getByText('Utiliser l’adresse de mon compte'));
    expect(email).toHaveValue('compte@example.test');
  });

  it('avis : « Hier » se choisit d’un geste', async () => {
    const { form } = await openForm();
    const now = new Date();
    fireEvent.click(form.getByRole('button', { name: 'Hier' }));
    expect(form.getByLabelText(/Perdue depuis le/)).toHaveValue(
      localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)),
    );
  });

  describe('raccourcis vers la carte', () => {
    const scroll = jest.fn();
    beforeEach(() => {
      scroll.mockReset();
      Element.prototype.scrollIntoView = scroll;
    });
    afterEach(() => window.history.replaceState(null, '', '/'));

    it('#avis (lien de l’e-mail) amène la carte à l’écran, formulaire fermé', async () => {
      window.history.replaceState(null, '', '#avis');
      renderSection();
      await waitFor(() => expect(scroll).toHaveBeenCalled());
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('menu de la fiche : ouvre le formulaire', async () => {
      renderSection();
      await screen.findByRole('button', { name: 'Signaler sa disparition' });
      act(() => requestLostNotice());
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(window.location.hash).toBe('#avis');
    });

    it('avis déjà en ligne : le raccourci montre la carte, sans nouveau formulaire', async () => {
      getLost.mockResolvedValue(active);
      window.history.replaceState(null, '', '#signaler');
      renderSection();
      await waitFor(() => expect(scroll).toHaveBeenCalled());
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('avis : un numéro illisible ne passe pas à l’aperçu', async () => {
    const { form } = await openForm();
    fireEvent.click(form.getByLabelText('Par téléphone'));
    fireEvent.change(form.getByLabelText(/Numéro affiché/), { target: { value: 'abc' } });
    fireEvent.click(form.getByText('Voir l’aperçu'));
    expect(form.getByText(/Vérifiez ce numéro/)).toBeInTheDocument();
    expect(form.queryByText('Ce que les gens verront')).not.toBeInTheDocument();
  });

  it('avis : l’aperçu, inerte, précède la publication', async () => {
    const { dialog, form } = await openForm();
    fireEvent.click(form.getByLabelText('Par téléphone'));
    fireEvent.change(form.getByLabelText(/Numéro affiché/), { target: { value: '06 12 34 56 78' } });
    fireEvent.change(form.getByLabelText('Dernier lieu connu'), { target: { value: 'Montreuil' } });
    fireEvent.click(form.getByText('Voir l’aperçu'));

    expect(publish).not.toHaveBeenCalled();
    expect(form.getByText('Ce que les gens verront')).toBeInTheDocument();
    expect(form.getByText('Appeler le 06 12 34 56 78')).toBeInTheDocument();
    expect(form.getByText('Montreuil')).toBeInTheDocument();
    // Aperçu inerte : aucun appel ne part de la modale.
    expect(dialog.querySelector('a[href^="tel:"]')).toBeNull();
    expect(dialog.innerHTML).not.toContain('compte@example.test');

    fireEvent.click(form.getByText('Publier l’avis'));
    expect(await screen.findByText('L’avis est en ligne. Partagez-le autour de vous.')).toBeInTheDocument();
    expect(publish).toHaveBeenCalledWith(
      'a1',
      't',
      expect.objectContaining<LostNoticeInput>({ since: localDayKey(new Date()), place: 'Montreuil', contact: '06 12 34 56 78', distinctiveMarks: 'Oreille fendue' }),
    );
  });

  it('e-mail du compte non confirmé : le message transmis est expliqué et indisponible', async () => {
    getLost.mockResolvedValue({ ...none, relay: false });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Signaler sa disparition' }));
    expect(await screen.findByRole('radio', { name: /transmis par Captivia/ })).toBeDisabled();
    expect(screen.getByText(/une fois l’adresse e-mail de votre compte confirmée/)).toBeInTheDocument();
  });

  it('serveur sans envoi d’e-mails : le message transmis n’est pas proposé', async () => {
    getLost.mockResolvedValue({ ...none, relay: false, relayOffered: false });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Signaler sa disparition' }));
    await screen.findByRole('radio', { name: 'Par téléphone' });
    expect(screen.queryByText(/transmis par Captivia|e-mail de votre compte confirmée/)).not.toBeInTheDocument();
  });

  it('« Toujours perdu ? » : la date de fin est annoncée, un geste garde l’avis en ligne', async () => {
    getLost.mockResolvedValue({ ...active, askStillLost: true });
    renderSection();
    expect(await screen.findByText('Moka est toujours perdue ?')).toBeInTheDocument();
    expect(screen.getByText(/plus public à partir du 1 mars 2027/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Moka est retrouvée' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Oui, garder l’avis en ligne' }));
    await waitFor(() => expect(screen.queryByText('Moka est toujours perdue ?')).not.toBeInTheDocument());
    expect(confirm).toHaveBeenCalledWith('a1', 't');
    const kept = screen.getByText('C’est noté : l’avis reste en ligne jusqu’au 1 mars 2027.');
    expect(kept.parentElement).toHaveFocus();
  });

  it('sans e-mail possible : invite à revenir, sans promettre de question', async () => {
    getLost.mockResolvedValue({ ...active, relay: false });
    renderSection();
    expect(await screen.findByText(/Revenez ici avant cette date/)).toBeInTheDocument();
    expect(screen.queryByText(/Nous vous demanderons/)).not.toBeInTheDocument();
  });

  it('copie refusée : le lien s’affiche pour être sélectionné', async () => {
    getLost.mockResolvedValue(active);
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Copier le lien' }));
    expect(await screen.findByText(active.url!)).toBeInTheDocument();
  });

  it('jeton renouvelé pendant une publication : ni saisie perdue, ni ancien état réaffiché', async () => {
    const view = renderSection();
    await screen.findByRole('button', { name: 'Signaler sa disparition' });
    fireEvent.click(screen.getByRole('button', { name: 'Signaler sa disparition' }));
    fireEvent.change(screen.getByLabelText('Dernier lieu connu'), { target: { value: 'Gare' } });
    getLost.mockRejectedValue(new Error('réseau'));
    view.rerender(section('t2'));
    await act(async () => undefined);
    expect(screen.getByLabelText('Dernier lieu connu')).toHaveValue('Gare');
    expect(getLost).toHaveBeenCalledTimes(1);
  });

  it('page permanente jamais lue : réessayer reste possible après une publication', async () => {
    getLink.mockReset().mockReturnValueOnce(new Promise(() => undefined)).mockRejectedValue(new Error('réseau'));
    getLost.mockResolvedValue({ ...active, askStillLost: true });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Oui, garder l’avis en ligne' }));
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it('page permanente en panne : l’avis reste utilisable', async () => {
    getLink.mockRejectedValue(new Error('réseau'));
    renderSection();
    expect(await screen.findByRole('button', { name: 'Signaler sa disparition' })).toBeEnabled();
    expect(await screen.findByText('Le partage ne s’affiche pas pour le moment.')).toBeInTheDocument();
  });

  it('avis resté sans réponse : dit qu’il est hors ligne, le remet en ligne en un geste', async () => {
    getLost.mockResolvedValue({ ...active, active: false, online: false, lapsed: true, onlineUntil: null });
    renderSection();
    expect(await screen.findByText(/90 jours sans nouvelle de votre part/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Partager l’avis' })).not.toBeInTheDocument();
    expect(screen.getByText('Montreuil · 06 12 34 56 78')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remettre l’avis en ligne' }));
    expect(await screen.findByText('L’avis est en ligne. Partagez-le autour de vous.')).toBeInTheDocument();
    expect(publish).not.toHaveBeenCalled();
  });

  it('confirmation refusée : le dire', async () => {
    getLost.mockResolvedValue({ ...active, askStillLost: true });
    confirm.mockRejectedValue(new Error('boom'));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Oui, garder l’avis en ligne' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Votre réponse n’est pas enregistrée. Réessayez.');
  });

  it('« retrouvée » en un geste, puis remise en ligne avec les mêmes informations', async () => {
    getLost.mockResolvedValue(active);
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Moka est retrouvée' }));
    expect(await screen.findByText(/Bon retour à la maison, Moka/)).toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Partager l’avis' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remettre l’avis en ligne' }));
    await screen.findByRole('button', { name: 'Partager l’avis' });
    expect(publish).toHaveBeenCalledWith(
      'a1',
      't',
      { since: '2026-12-01', place: 'Montreuil', message: 'Craintive', distinctiveMarks: 'Oreille fendue', contact: '06 12 34 56 78' },
    );
  });

  it('clôture refusée : l’avis reste affiché en ligne', async () => {
    getLost.mockResolvedValue(active);
    close.mockRejectedValue(new Error('boom'));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Moka est retrouvée' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('L’avis n’a pas pu être retiré. Réessayez.');
    expect(screen.getByRole('button', { name: 'Partager l’avis' })).toBeInTheDocument();
  });

  it('partage : le lien vient de l’API et le texte ne contient pas le contact', async () => {
    getLost.mockResolvedValue(active);
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Partager l’avis' }));
    await waitFor(() => expect(shareLink).toHaveBeenCalledTimes(1));
    const content = shareLink.mock.calls[0][0];
    expect(content.url).toBe(active.url);
    expect(content.text).toContain('Moka est perdue depuis le 1 décembre 2026');
    expect(JSON.stringify(content)).not.toContain('06 12');
  });

  it('Premium : QR code, et confirmation dans une modale (jamais window.confirm) avant un nouveau lien', async () => {
    mockUser = { email: 'compte@example.test', isPremium: true, isGuest: false };
    getLink.mockResolvedValue(linkOn);
    const nativeConfirm = jest.spyOn(window, 'confirm');
    renderSection();
    expect(await screen.findByRole('img', { name: 'QR code de la page publique de Moka' })).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Créer un nouveau lien' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(regenerate).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Créer un nouveau lien' }));
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(1));
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it('compte gratuit : le lien déjà partagé peut être remplacé, sans Premium', async () => {
    getLink.mockResolvedValue({ ...linkOff, slug: 'abc' });
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Créer un nouveau lien' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Créer un nouveau lien' }));
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(1));
  });

  it('chargement en échec : réessayer, au lieu d’un interrupteur muet', async () => {
    getLost.mockRejectedValueOnce(new Error('réseau')).mockResolvedValue(none);
    renderSection();
    expect(await screen.findByText('L’avis de recherche ne s’affiche pas pour le moment.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('button', { name: 'Signaler sa disparition' })).toBeInTheDocument();
  });
});
