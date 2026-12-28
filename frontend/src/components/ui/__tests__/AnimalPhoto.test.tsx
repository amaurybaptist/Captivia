import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AnimalCard from '../AnimalCard';
import AnimalPhoto from '../AnimalPhoto';

const photo = {
  src: 'data:image/png;base64,aa',
  alt: 'Milo, photographie',
  openLabel: 'Voir la photo entière de Milo',
  unavailableLabel: 'Photo indisponible',
};

describe('photo personnelle', () => {
  beforeEach(() => localStorage.clear());

  it('ouvre uniquement la vue photo sans action sur le lien de la carte, et restitue le focus', async () => {
    const { container } = render(<AnimalCard name="Milo" personalPhoto={<AnimalPhoto {...photo} className="aspect-[4/3]" />} href="/mes-animaux/milo" />);
    const card = screen.getByRole('article');
    const trigger = within(card).getByRole('button', { name: photo.openLabel });
    expect(within(card).getByRole('link', { name: 'Milo' })).toHaveAttribute('href', '/mes-animaux/milo');
    expect(container.querySelectorAll('a button, button a, button button')).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(1);
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: photo.alt });
    expect(within(dialog).getByRole('img', { name: photo.alt })).toHaveAttribute('src', photo.src);
    expect(within(dialog).getByRole('button', { name: 'close' })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('un chargement impossible remplace la photo par la silhouette, une nouvelle photo reste ouvrable', () => {
    const { rerender } = render(<AnimalPhoto {...photo} fallbackKind="dog" />);
    fireEvent.error(screen.getByRole('img', { name: photo.alt }));
    expect(screen.queryByRole('button', { name: photo.openLabel })).not.toBeInTheDocument();
    expect(screen.getByText(photo.unavailableLabel)).toBeInTheDocument();
    rerender(<AnimalPhoto {...photo} src="data:image/png;base64,bb" fallbackKind="dog" />);
    expect(screen.getByRole('button', { name: photo.openLabel })).toBeInTheDocument();
  });

  it('une image cassée dans la visionneuse conserve une action de fermeture', () => {
    render(<AnimalPhoto {...photo} />);
    fireEvent.click(screen.getByRole('button', { name: photo.openLabel }));
    const dialog = screen.getByRole('dialog');
    fireEvent.error(within(dialog).getByRole('img', { name: photo.alt }));
    expect(within(dialog).getByRole('status')).toHaveTextContent(photo.unavailableLabel);
    fireEvent.click(within(dialog).getByRole('button', { name: 'close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

it('ajuste et mémorise le cadre, restitue la photo entière et change de cadrage si l’image est remplacée', async () => {
  const { rerender } = render(<AnimalPhoto {...photo} animalId="milo" editableCover />);
  const trigger = screen.getByRole('button', { name: photo.openLabel });
  const image = within(trigger).getByRole('img');
  expect(image).toHaveStyle({ objectFit: 'cover', objectPosition: '50% 50%' });
  fireEvent.click(screen.getByRole('button', { name: 'coverAction' }));
  const vertical = await screen.findByRole('slider', { name: 'coverVertical' });
  const editor = screen.getByRole('dialog', { name: 'coverTitle' });
  fireEvent.change(vertical, {target:{value:'17'}});
  fireEvent.change(within(editor).getByRole('slider', { name: 'coverZoom' }), {target:{value:'150'}});
  fireEvent.click(within(editor).getByRole('button', { name: 'save' }));
  await waitFor(() => expect(editor).not.toBeInTheDocument());
  expect(image).toHaveStyle({ objectPosition: '50% 17%', transform: 'scale(1.5)' });
  fireEvent.click(trigger);
  expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', photo.src);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'close' }));
  rerender(<AnimalPhoto {...photo} animalId="milo" editableCover />);
  expect(screen.getByRole('img', { name: photo.alt })).toHaveStyle({ objectPosition: '50% 17%' });
  fireEvent.click(screen.getByRole('button', { name: 'coverAction' }));
  fireEvent.click(await screen.findByRole('button', { name: 'coverFull' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('img', { name: photo.alt })).toHaveStyle({ objectFit: 'contain' });
  rerender(<AnimalPhoto {...photo} src="data:image/png;base64,bb" animalId="milo" editableCover />);
  expect(screen.getByRole('img', { name: photo.alt })).toHaveStyle({ objectFit: 'cover', objectPosition: '50% 50%' });
});
