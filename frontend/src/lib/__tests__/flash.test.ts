import { setFlash, takeFlash } from '../flash';

describe('message d’un écran à l’autre', () => {
  beforeEach(() => sessionStorage.clear());

  it('se lit une seule fois', () => {
    setFlash({ key: 'animals.remove.done', values: { name: 'Kaa' } });
    expect(takeFlash('/mes-animaux/liste')).toEqual({ key: 'animals.remove.done', values: { name: 'Kaa' } });
    expect(takeFlash('/mes-animaux/liste')).toBeNull();
  });

  it('réservé à une page, il attend qu’elle s’ouvre', () => {
    setFlash({ key: 'account.switchedElsewhere', to: '/mes-animaux' });
    expect(takeFlash('/agenda')).toBeNull();
    expect(takeFlash('/mes-animaux')).toMatchObject({ key: 'account.switchedElsewhere' });
  });

  it('un contenu illisible ne bloque rien', () => {
    sessionStorage.setItem('captivia.flash', '{');
    expect(takeFlash('/')).toBeNull();
  });
});
