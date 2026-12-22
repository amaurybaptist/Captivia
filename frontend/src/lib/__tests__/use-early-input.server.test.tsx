/** @jest-environment node */
import { renderToString } from 'react-dom/server';
import { useEarlyText } from '../use-early-input';

function Form() {
  useEarlyText('email', () => {});
  return <input id="email" />;
}

it('construction du site, sans navigateur : le formulaire se rend', () => {
  expect(renderToString(<Form />)).toContain('id="email"');
});
