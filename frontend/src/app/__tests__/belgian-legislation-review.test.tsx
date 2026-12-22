import { render, screen } from '@testing-library/react';
import { LegislationSection } from '../[locale]/(app)/species/[id]/_components/sections';
import SpeciesLegislationTab from '../[locale]/(app)/mes-animaux/[id]/_components/SpeciesLegislationTab';

const unreviewedBelgianStatus = {
  editorial: [{
    country: 'BE',
    needsReview: true,
    status: 'allowed',
    details: { permits: ['Unverified permit claim'], restrictions: ['Unverified restriction'] },
    sources: [],
  }],
};

/** Aucun statut n'a été relu par une personne : l'écran renvoie aux autorités, sans conclusion. */
function expectOnlyOfficialLinks() {
  expect(screen.getByText('species.legalCheck.intro')).toBeInTheDocument();
  expect(screen.getByText('sources.wallonia')).toHaveAttribute('href', 'https://bienetreanimal.wallonie.be/liste-positive');
  expect(screen.queryByText('species.allowed')).not.toBeInTheDocument();
  expect(screen.queryByText('Unverified permit claim')).not.toBeInTheDocument();
  expect(screen.queryByText('Unverified restriction')).not.toBeInTheDocument();
}

it('ne présente pas un statut non relu comme une autorisation sur la fiche espèce', () => {
  render(<LegislationSection legislation={unreviewedBelgianStatus} latin="Boa constrictor" />);
  expectOnlyOfficialLinks();
});

it('applique la même règle dans la fiche de mon animal', () => {
  render(<SpeciesLegislationTab speciesLegislation={unreviewedBelgianStatus} latin="Boa constrictor" />);
  expectOnlyOfficialLinks();
});

it('garde les liens vers les autorités même sans aucune donnée', () => {
  const { unmount } = render(<LegislationSection legislation={{ editorial: [] }} latin="Boa constrictor" />);
  expectOnlyOfficialLinks();
  unmount();
  render(<SpeciesLegislationTab speciesLegislation={null} />);
  expectOnlyOfficialLinks();
});
