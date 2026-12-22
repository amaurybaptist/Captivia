import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen, within } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) => {
    const { createTranslator } = jest.requireActual('next-intl');
    const messages = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', `${locale}.json`), 'utf8'));
    return createTranslator({ locale, namespace, messages });
  },
}));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// Aperçus montés à l'approche de l'écran : rendus d'emblée ici.
jest.mock('../DeferredMount', () => ({ DeferredMount: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../SpeciesSearch', () => ({ SpeciesSearch: () => null }));

let communityFlag = 'auto';
jest.mock('@/lib/community-flag', () => ({
  get COMMUNITY_BUILD_FLAG() {
    return communityFlag;
  },
}));

import { Faq, Offer, Paper, Profiles, TourMore } from '../LandingSections';
import { RemindersPreview, SpeciesPreview } from '../AppPreviews';
import { NextIntlClientProvider } from 'next-intl';
import { WEIGHING_OLD_DAYS } from '@/lib/today';
import { GECKO_LAST_WEIGHING_MONTHS } from '../sample';
import { HabitatShowcase } from '../HabitatShowcase';

const STORE_WORDS = /android|\bios\b|app store|google play/i;

async function show(section: Promise<React.JSX.Element>) {
  render(await section);
}

/** L'accueil n'annonce que ce qui existe : app par store, communauté selon le drapeau, offre exacte. */
describe('accueil : rien d’annoncé qui n’existe pas', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_APP_STORE_URL;
    delete process.env.NEXT_PUBLIC_PLAY_STORE_URL;
    communityFlag = 'auto';
  });

  it.each(['fr', 'en', 'es', 'de', 'it', 'pt'])('%s : sans app publiée, aucun store ni système mobile nommé', async (locale) => {
    render(
      <>
        {await Offer({ locale })}
        {await Faq({ locale })}
      </>,
    );
    expect(document.body).not.toHaveTextContent(STORE_WORDS);
  });

  it('sans app publiée, Premium arrive avec elle, sans prix ni date', async () => {
    await show(Offer({ locale: 'fr' }));
    expect(screen.getByText(/Premium, pour suivre plusieurs animaux, arrivera avec l’application mobile/)).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('À venir');
    expect(document.body).not.toHaveTextContent(/€|mensuel/);
  });

  it('un seul store en ligne : seul son système est nommé', async () => {
    process.env.NEXT_PUBLIC_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.captivia';
    await show(Faq({ locale: 'fr' }));
    expect(document.body).toHaveTextContent('L’app existe aussi pour Android');
    expect(document.body).not.toHaveTextContent(/\biOS\b/);
  });

  it('les deux en ligne : le tarif est annoncé comme affiché dans l’app', async () => {
    process.env.NEXT_PUBLIC_APP_STORE_URL = 'https://apps.apple.com/app/id0000000000';
    process.env.NEXT_PUBLIC_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=app.captivia';
    render(
      <>
        {await Offer({ locale: 'fr' })}
        {await Faq({ locale: 'fr' })}
      </>,
    );
    expect(screen.getByRole('table')).toHaveTextContent('Abonnement mensuel ou annuel');
    expect(document.body).toHaveTextContent('iOS et Android');
    expect(document.body).not.toHaveTextContent(/arrivera/);
  });

  it('communauté : « Bientôt », sans lien, tant que son drapeau n’est pas ouvert', async () => {
    await show(TourMore({ locale: 'fr' }));
    expect(screen.getByText('Bientôt')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /communauté/ })).not.toBeInTheDocument();
  });

  it('communauté ouverte : un lien, plus de « Bientôt »', async () => {
    communityFlag = 'on';
    await show(TourMore({ locale: 'fr' }));
    expect(screen.queryByText('Bientôt')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /communauté/ })).toHaveAttribute('href', '/communaute');
  });

  it('atelier : les chiffres affichés sont ceux des données, et chaque vue ouvre la même cuve', async () => {
    await show(HabitatShowcase({ locale: 'fr' }));
    const gecko = screen.getByRole('link', { name: /Gecko léopard/ });
    expect(gecko).toHaveAttribute('href', '/habitat?espece=leopard');
    const panel = gecko.closest('li')!;
    expect(within(panel).getByText('120 × 60 × 60 cm')).toBeInTheDocument();
    expect(within(panel).getByText('32–36 °C')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Néon bleu/ })).toHaveAttribute('href', '/habitat?espece=neon');
    expect(screen.getAllByRole('img').every((img) => (img.getAttribute('alt') ?? '').length > 20)).toBe(true);
  });

  it('fiche d’exemple : nom et espèce viennent des données de l’atelier', async () => {
    await show(SpeciesPreview({ locale: 'en' }));
    expect(screen.getByText(/Leopard gecko, Eublepharis macularius/)).toBeInTheDocument();
  });

  it('trois foyers : chaque chiffre vient des données de l’atelier, chaque lien ouvre la bonne espèce', async () => {
    await show(Profiles({ locale: 'fr' }));
    expect(screen.getByText(/32–36 °C sous la lampe, 24–26 °C côté frais/)).toBeInTheDocument();
    expect(screen.getByText(/pour 8 néons, comptez au moins 54 L/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /terrarium en 3D/ })).toHaveAttribute('href', '/habitat?espece=leopard');
    expect(screen.getByRole('link', { name: /aquarium en 3D/ })).toHaveAttribute('href', '/habitat?espece=neon');
    expect(screen.getByRole('link', { name: /Ouvrir son carnet/ })).toHaveAttribute('href', '/mes-animaux');
  });

  it.each(['fr', 'en', 'es', 'de', 'it', 'pt'])('%s : aucune valeur manquante dans les foyers et le papier', async (locale) => {
    render(
      <>
        {await Profiles({ locale })}
        {await Paper({ locale })}
      </>,
    );
    expect(document.body).not.toHaveTextContent(/[{}]|undefined|landing\.|\b0 L\b/);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2);
  });

  it('l’alerte de l’aperçu est une alerte que l’app affiche vraiment', async () => {
    expect(Math.abs(GECKO_LAST_WEIGHING_MONTHS) * 30).toBeGreaterThan(WEIGHING_OLD_DAYS);
    const messages = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', 'fr.json'), 'utf8'));
    render(
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        {await RemindersPreview({ locale: 'fr' })}
      </NextIntlClientProvider>,
    );
    expect(document.body).toHaveTextContent('Dernière pesée de Pixel il y a 4 mois');
  });
});
