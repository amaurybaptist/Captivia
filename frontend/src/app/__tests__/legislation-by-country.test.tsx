import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/fr.json';
import type { LegislationItem } from '@/lib/legislation';
import { LegislationSection } from '../[locale]/(app)/species/[id]/_components/sections';
import SpeciesLegislationTab from '../[locale]/(app)/mes-animaux/[id]/_components/SpeciesLegislationTab';

jest.unmock('next-intl');

const citation = {
  article: 'annexe 2',
  quote: '- Python regius | De 1 à 10 | s.o. | 11 et plus',
  lang: 'fr',
  text: { title: 'Arrêté du 8 octobre 2018', url: 'https://www.legifrance.gouv.fr/loda/id/JORFTEXT000037491137', version: '2025-09-10' },
};
const line = (country: string, details: object): LegislationItem => ({
  country,
  status: null,
  needsReview: true,
  sources: [],
  details: { authority: { name: `Administration ${country}`, url: `https://example.org/${country}` }, citations: [citation], ...details },
});
const show = (editorial: LegislationItem[], latin = 'Python regius') =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <LegislationSection legislation={{ editorial }} latin={latin} />
    </NextIntlClientProvider>,
  );
const live = (from: string) => {
  localStorage.setItem('captivia.legal-country', from);
};

beforeEach(() => localStorage.clear());

it('donne la règle du pays choisi, son texte daté, l’administration et l’extrait exact', () => {
  live('FR');
  show([line('FR', { regime: 'free_up_to', freeUpTo: 10, above: 'authorisation', conditions: ['adults_only', 'identification'] })]);
  expect(screen.getByText(/un particulier peut détenir jusqu'à 10 adultes sans déclaration ni autorisation\. Au-delà, il faut une autorisation\./)).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Arrêté du 8 octobre 2018' })[0]).toHaveAttribute('href', citation.text.url);
  expect(screen.getAllByText(/version du 10 septembre 2025/).length).toBeGreaterThan(0);
  expect(screen.getByRole('link', { name: 'Administration FR' })).toHaveAttribute('href', 'https://example.org/FR');
  expect(screen.getByText(citation.quote)).toBeInTheDocument();
  expect(screen.getByText('À confirmer')).toBeInTheDocument();
  expect(screen.getByText(/Identification individuelle/)).toBeInTheDocument();
});

it('n’affiche jamais un statut sans citation, et dit que l’absence de texte ne vaut pas autorisation', () => {
  live('DE');
  show([{ country: 'DE', status: 'allowed', needsReview: true, sources: [], details: { regime: 'free' } }]);
  expect(screen.getByText(/Cela ne veut pas dire que sa détention est libre/)).toBeInTheDocument();
  expect(screen.queryByText(/sans déclaration ni autorisation/)).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Bundesamt/ })).toBeInTheDocument();
});

it('montre les trois Régions belges, chacune avec sa réponse', () => {
  live('BE');
  show([line('BE-WAL', { regime: 'free' }), line('BE-VLG', { regime: 'prohibited' })]);
  expect(screen.getByRole('heading', { name: 'Belgique, Wallonie' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Belgique, Flandre' })).toBeInTheDocument();
  const brussels = screen.getByRole('heading', { name: 'Belgique, Bruxelles-Capitale' }).closest('section') as HTMLElement;
  expect(within(brussels).getByText(/Nous n'avons pas trouvé de texte/)).toBeInTheDocument();
});

it('le choix d’un autre pays change la réponse et reste sur l’appareil', () => {
  live('FR');
  show([line('FR', { regime: 'free' }), line('IT', { regime: 'authorisation' })]);
  fireEvent.change(screen.getByLabelText('Votre pays'), { target: { value: 'IT' } });
  expect(screen.getByRole('heading', { name: 'Italie' })).toBeInTheDocument();
  expect(screen.getByText(/a besoin d'une autorisation, dès le premier animal/)).toBeInTheDocument();
  expect(localStorage.getItem('captivia.legal-country')).toBe('IT');
});

it('signale la règle propre à la race et la variante domestique', () => {
  live('FR');
  show([
    line('FR', {
      regime: 'domestic',
      breedRule: { rule: 'authorisation', citations: [citation] },
      variants: [{ code: 'wild_form', regime: 'authorisation' }],
    }),
  ]);
  expect(screen.getByText(/Cette race est nommée par un texte qui demande un permis/)).toBeInTheDocument();
  expect(screen.getByText('Forme sauvage')).toBeInTheDocument();
});

it('l’annexe de l’Union parle de commerce, et seulement dans l’Union', () => {
  live('FR');
  const union = line('EU', { regime: 'trade_rules', euAnnex: 'B', citesAppendix: 'II' });
  const { unmount } = show([union]);
  expect(screen.getByText(/annexe B du règlement \(CE\) n° 338\/97 et à l'annexe II de la CITES/)).toBeInTheDocument();
  unmount();
  live('CH');
  show([union]);
  expect(screen.queryByText(/338\/97/)).not.toBeInTheDocument();
});

it('la fiche d’un animal applique les mêmes règles, même sans donnée', () => {
  live('FR');
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <SpeciesLegislationTab speciesLegislation={null} />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText(/Nous n'avons pas trouvé de texte qui réponde/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Préfecture/ })).toBeInTheDocument();
});

it('annonce les échéances européennes à leur date, sans les dire en vigueur', () => {
  live('FR');
  show([line('EU', { regime: null, conditions: ['eu_travel', 'eu_chip_dog_2036'] })]);
  expect(screen.getByText(/le 31 août 2036 pour tous les chiens/)).toBeInTheDocument();
  expect(screen.getByText(/un vaccin contre la rage à jour et un passeport/)).toBeInTheDocument();
});

it('les obligations d’une espèce à forme domestique sont rapportées à la forme sauvage', () => {
  live('FR');
  show([line('FR', { regime: 'free_up_to', freeUpTo: 3, conditions: ['registration'], variants: [{ code: 'domestic_form', regime: 'domestic' }] })]);
  expect(screen.getByText(/Pour un animal qui n'est pas de forme domestique/)).toBeInTheDocument();
});

it('dit le palier de déclaration entre la détention libre et l’autorisation', () => {
  live('BE');
  show([line('BE-VLG', { regime: 'free_up_to', freeUpTo: 19, declarationUpTo: 50, above: 'authorisation' })]);
  expect(screen.getByText(/jusqu'à 19 sans déclaration ni autorisation\. Ensuite, une déclaration est demandée jusqu'à 50\. Au-delà, il faut une autorisation\./)).toBeInTheDocument();
});
