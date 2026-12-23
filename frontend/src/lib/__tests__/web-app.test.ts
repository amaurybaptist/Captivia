import { isIosBrowser, isStandalone, needsHomeScreen } from '../web-app';

const agent = (userAgent: string, maxTouchPoints = 0) => {
  Object.defineProperty(navigator, 'userAgent', { value: userAgent, configurable: true });
  Object.defineProperty(navigator, 'maxTouchPoints', { value: maxTouchPoints, configurable: true });
};
const standalone = (value: boolean | undefined) => Object.defineProperty(navigator, 'standalone', { value, configurable: true });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';

afterEach(() => standalone(undefined));

describe('notifications du site sur iPhone et iPad', () => {
  it('demandent l’écran d’accueil tant que le site est ouvert dans Safari', () => {
    agent(IPHONE, 5);
    expect(needsHomeScreen()).toBe(true);
    standalone(true);
    expect(isStandalone()).toBe(true);
    expect(needsHomeScreen()).toBe(false);
  });

  it('un iPad se présente comme un Mac, avec un écran tactile', () => {
    agent(MAC, 5);
    expect(isIosBrowser()).toBe(true);
    agent(MAC, 0);
    expect(needsHomeScreen()).toBe(false);
  });

  it('rien à demander sur Android', () => {
    agent('Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile Safari/537.36', 5);
    expect(needsHomeScreen()).toBe(false);
  });
});
