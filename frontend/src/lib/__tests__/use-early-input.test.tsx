import { act, fireEvent, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { useState } from 'react';
import { useEarlyCheck, useEarlyText } from '../use-early-input';

function Form() {
  const [email, setEmail] = useState('');
  const [terms, setTerms] = useState(false);
  useEarlyText('email', setEmail);
  useEarlyCheck('terms', setTerms);
  return (
    <form>
      <input id="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input id="terms" type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
      <output>{`${email}|${terms}`}</output>
    </form>
  );
}

describe('saisie faite avant que la page réponde', () => {
  it('page venue du serveur : le texte et la case restent', async () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(<Form />);
    container.querySelector<HTMLInputElement>('#email')!.value = 'marie@example.com';
    container.querySelector<HTMLInputElement>('#terms')!.checked = true;
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const root = await act(async () => hydrateRoot(container, <Form />));
    expect(screen.getByRole('status')).toHaveTextContent('marie@example.com|true');
    expect(screen.getByRole('textbox')).toHaveValue('marie@example.com');
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    act(() => root.unmount());
    container.remove();
  });

  it('après un lien interne : rien ne passe d’un formulaire à l’autre', () => {
    const view = render(<Form key="login" />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'secret' } });
    view.rerender(<Form key="register" />);
    expect(screen.getByRole('status')).toHaveTextContent('|false');
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});
