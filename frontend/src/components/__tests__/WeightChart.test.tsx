import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/fr.json';
import WeightChart from '../WeightChart';

jest.unmock('next-intl');

const weighing = (measuredAt: string, weightKg: number) => ({ id: measuredAt, measuredAt: `${measuredAt}T00:00:00.000Z`, weightKg });
const chart = (measurements: ReturnType<typeof weighing>[], unit?: 'g' | 'kg') =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      <WeightChart measurements={measurements as never} unit={unit} />
    </NextIntlClientProvider>,
  );
const positions = (container: HTMLElement) => [...container.querySelectorAll('circle')].map((circle) => Number(circle.getAttribute('cx')));

/** CARNET-13 : échelle de temps réelle, unité de l'animal, lecture au doigt et au clavier. */
describe('WeightChart', () => {
  it('deux pesées rapprochées restent proches ; un an de silence se voit', () => {
    const { container } = chart([weighing('2025-01-01', 0.05), weighing('2025-01-08', 0.05), weighing('2026-01-01', 0.06)], 'g');
    const [a, b, c] = positions(container);
    expect(b - a).toBeLessThan((c - a) / 20);
  });

  it('valeurs dans l’unité de l’animal, étiquette sur la dernière pesée', () => {
    chart([weighing('2026-01-01', 0.05), weighing('2026-02-01', 0.0615)], 'g');
    expect(screen.getByRole('img', { name: /2 pesées/ })).toHaveTextContent(/61,5\sg/);
  });

  it('se lit au clavier : la flèche annonce chaque pesée', () => {
    const { container } = chart([weighing('2026-01-01', 1.2), weighing('2026-02-01', 1.4)]);
    const readout = () => container.querySelector('[aria-live]')!.textContent;
    const image = screen.getByRole('img');
    fireEvent.keyDown(image, { key: 'ArrowLeft' });
    expect(readout()).toMatch(/^1,4\skg · 1 févr\. 2026$/);
    fireEvent.keyDown(image, { key: 'ArrowLeft' });
    expect(readout()).toMatch(/^1,2\skg · 1 janv\. 2026$/);
    fireEvent.blur(image);
    expect(readout()).toBe('Du 1 janv. 2026 au 1 févr. 2026');
  });

  it('période : bouton pressé, courbe réduite', () => {
    const { container } = chart(['2024-01-01', '2025-01-01', '2025-12-01', '2026-01-01'].map((day, i) => weighing(day, 1 + i / 10)));
    expect(screen.getByRole('button', { name: 'Tout' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '3 mois' }));
    expect(screen.getByRole('button', { name: '3 mois' })).toHaveAttribute('aria-pressed', 'true');
    expect(positions(container)).toHaveLength(2);
  });
});
