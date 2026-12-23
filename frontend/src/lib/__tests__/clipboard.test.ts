import { copyText } from '../clipboard';

const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { value, configurable: true });

afterEach(() => {
  setClipboard(undefined);
  delete (document as { execCommand?: unknown }).execCommand;
});

it('utilise le presse-papiers du navigateur', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  setClipboard({ writeText });
  await copyText('liste');
  expect(writeText).toHaveBeenCalledWith('liste');
});

it('sans presse-papiers (app iOS), copie par sélection et rend le focus', async () => {
  document.body.innerHTML = '<button>ok</button>';
  document.querySelector('button')!.focus();
  let copied = '';
  document.execCommand = jest.fn(() => {
    copied = document.querySelector('textarea')!.value;
    return true;
  });
  await copyText('liste');
  expect(copied).toBe('liste');
  expect(document.querySelector('textarea')).toBeNull();
  expect(document.activeElement).toBe(document.querySelector('button'));
});

it('échoue franchement si rien ne permet de copier', async () => {
  await expect(copyText('liste')).rejects.toThrow();
});
