import { Logger } from '@nestjs/common';
import { MAIL_MAX_ATTEMPTS, MailService } from './mail.service';
import {
  RenderedMail,
  escapeHtml,
  renderAccountDeleted,
  renderCareReminder,
  renderEmailAlreadyUsed,
  renderEmailChangeConfirmation,
  renderEmailChangeRequested,
  renderEmailChanged,
  renderEmailVerification,
  renderPasswordChanged,
  renderPasswordReset,
  renderPaymentProblem,
  renderSubscriptionEnded,
  renderTestReminder,
  resolveMailLocale,
} from './mail.templates';

type Sendable = { sendMail: (opts: unknown) => Promise<unknown> };

describe('mail templates', () => {
  it('resolves the locale with an English fallback', () => {
    expect(resolveMailLocale('fr')).toBe('fr');
    expect(resolveMailLocale('fr-FR')).toBe('fr');
    expect(resolveMailLocale('EN_gb')).toBe('en');
    expect(resolveMailLocale('de-AT')).toBe('de');
    // Langue que l'interface ne propose pas : anglais.
    expect(resolveMailLocale('nl')).toBe('en');
    expect(resolveMailLocale(undefined)).toBe('en');
  });

  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });

  it('renders the password reset in the account language', () => {
    const link = 'https://app.example/reset-password?token=abc&x=1';
    const fr = renderPasswordReset('fr', link);
    expect(fr.subject).toMatch(/Réinitialisation/);
    expect(fr.text).toContain(link);
    expect(fr.html).toContain(
      'href="https://app.example/reset-password?token=abc&amp;x=1"',
    );
    expect(fr.html).toContain('lang="fr"');

    const es = renderPasswordReset('es', link);
    expect(es.subject).toBe('Restablece tu contraseña de Captivia');
    expect(es.html).toContain('lang="es"');
  });

  it('renders the email verification (W2-04) in the account language', () => {
    const link = 'https://app.example/verifier-email?token=abc&x=1';
    const fr = renderEmailVerification('fr-FR', link);
    expect(fr.subject).toBe('Confirmez votre adresse e-mail Captivia');
    expect(fr.text).toContain(link);
    expect(fr.text).toContain('24 heures');
    expect(fr.html).toContain(
      'href="https://app.example/verifier-email?token=abc&amp;x=1"',
    );
    expect(fr.html).toContain('lang="fr"');

    const pt = renderEmailVerification('pt', link);
    expect(pt.subject).toBe('Confirme o seu endereço de e-mail Captivia');
    expect(pt.text).toContain('24 horas');
    expect(pt.html).toContain('lang="pt"');
  });

  it('renders a care reminder with local time, escaped content and a one-line subject', () => {
    const mail = renderCareReminder('fr', {
      label: 'Bain <script>alert(1)</script>\r\nBcc: evil@x',
      animalName: 'Rex & "Co"',
      scheduledAt: new Date('2026-07-01T06:30:00Z'),
      timezone: 'Europe/Paris',
      appUrl: 'https://app.example',
    });
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.subject).toMatch(/^Rappel\u00a0: Bain/);
    expect(mail.text).toContain('08:30');
    expect(mail.text).toContain('Rex & "Co"');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('Rex &amp; &quot;Co&quot;');
    expect(mail.html).toContain('href="https://app.example"');
    expect(mail.text).toContain('pour Rex');

    const en = renderCareReminder('en', {
      label: 'Feeding',
      scheduledAt: new Date('2026-07-01T06:30:00Z'),
      timezone: 'Not/AZone',
    });
    expect(en.subject).toBe('Reminder: Feeding, 06:30');
    expect(en.text).toContain('06:30'); // fuseau invalide → UTC
    expect(en.html).not.toContain('<a ');
  });
});

describe('six langues, une seule mise en page', () => {
  const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
  const link = 'https://app.example/x?token=abc';
  const at = new Date('2026-12-22T13:30:00Z');
  const MAILS: [string, (locale: string) => RenderedMail][] = [
    ['réinitialisation', (l) => renderPasswordReset(l, link)],
    ['vérification', (l) => renderEmailVerification(l, link)],
    ['nouvelle adresse', (l) => renderEmailChangeConfirmation(l, link)],
    [
      'changement demandé',
      (l) => renderEmailChangeRequested(l, 'marie@example.com'),
    ],
    ['adresse modifiée', (l) => renderEmailChanged(l, 'marie@example.com')],
    ['adresse déjà prise', (l) => renderEmailAlreadyUsed(l)],
    ['mot de passe', (l) => renderPasswordChanged(l, at, 'Europe/Paris')],
    [
      'compte supprimé',
      (l) => renderAccountDeleted(l, at, 'Europe/Paris', true),
    ],
    [
      'rappel',
      (l) =>
        renderCareReminder(l, {
          label: 'Bain',
          animalName: 'Rex',
          scheduledAt: at,
          timezone: 'Europe/Paris',
          appUrl: 'http://localhost:3000',
        }),
    ],
    ['essai', (l) => renderTestReminder(l)],
    ['fin d’abonnement', (l) => renderSubscriptionEnded(l, at, 'Europe/Paris')],
    ['paiement refusé', (l) => renderPaymentProblem(l, null)],
  ];

  it.each(MAILS)('%s', (_name, render) => {
    const mails = LOCALES.map((locale) => render(locale));
    expect(new Set(mails.map((m) => m.subject)).size).toBe(LOCALES.length);
    mails.forEach((mail, i) => {
      expect(mail.html).toContain(`<html lang="${LOCALES[i]}">`);
      expect(mail.html).toContain('prefers-color-scheme: dark');
      // Aucune ressource distante : ouvrir un e-mail ne déclenche aucune requête.
      expect(mail.html).not.toMatch(/<img|@import|url\(/);
      expect(mail.text).not.toContain('undefined');
      expect(`${mail.subject}${mail.text}`).not.toMatch(/!/);
      // L'espace avant les deux-points n'existe qu'en français.
      if (LOCALES[i] !== 'fr') {
        expect(`${mail.subject}${mail.text}`).not.toMatch(/[ \u00a0]:/);
      }
    });
  });

  it('les liens des avis portent la langue du compte', () => {
    process.env.FRONTEND_URL = 'https://app.example/';
    try {
      expect(renderPasswordChanged('de', at, 'Europe/Berlin').text).toContain(
        'https://app.example/de/forgot-password',
      );
      expect(renderPasswordChanged('fr', at, 'Europe/Paris').text).toContain(
        'https://app.example/fr/forgot-password',
      );
      // Le planificateur passe l'accueil du site : le bouton ouvre l'agenda, dans la bonne langue.
      const reminder = renderCareReminder('it', {
        label: 'Bagno',
        scheduledAt: at,
        timezone: 'Europe/Rome',
        appUrl: 'https://app.example',
      });
      expect(reminder.text).toContain('https://app.example/it/agenda');
    } finally {
      delete process.env.FRONTEND_URL;
    }
  });

  it('français : la ponctuation double ne passe jamais seule à la ligne', () => {
    const mail = renderEmailVerification('fr', 'https://captivia.test/x');
    expect(mail.html).toContain('la vôtre\u00a0: elle');
    expect(mail.text).toContain('la vôtre : elle');
    expect(
      renderEmailVerification('en', 'https://captivia.test/x').html,
    ).not.toContain('\u00a0');
  });

  it('une adresse n’est jamais écrite en entier à l’autre boîte', () => {
    const mail = renderEmailChanged('fr', 'marie@example.com');
    expect(mail.text).toContain('m•••@example.com');
    expect(mail.text).not.toContain('marie@');
  });

  it('paiement refusé : le bouton mène à la page de l’abonnement chez le store', () => {
    const store = 'https://apps.apple.com/account/subscriptions';
    expect(renderPaymentProblem('fr', store).text).toContain(store);
    expect(renderPaymentProblem('fr', null).text).toContain(
      '/parametres/abonnement',
    );
  });

  it('compte supprimé : l’abonnement d’une boutique n’est rappelé que s’il existe', () => {
    expect(renderAccountDeleted('fr', at, 'Europe/Paris', true).text).toContain(
      'App Store',
    );
    expect(
      renderAccountDeleted('fr', at, 'Europe/Paris', false).text,
    ).not.toContain('App Store');
  });
});

describe('MailService (jsonTransport)', () => {
  const OLD_ENV = process.env;
  let service: MailService;
  const logger = () => (service as unknown as { logger: Logger }).logger;
  const transport = () =>
    (service as unknown as { transporter: Sendable }).transporter;

  beforeEach(() => {
    process.env = { ...OLD_ENV };
    delete process.env.MAIL_HOST;
    process.env.MAIL_FROM = 'Captivia <noreply@captivia.test>';
    process.env.NODE_ENV = 'test';
    service = new MailService();
    service.retryDelaysMs = [0, 0];
  });
  afterAll(() => {
    process.env = OLD_ENV;
  });

  it('serializes the message without SMTP and logs it at debug level outside production', async () => {
    const debug = jest.spyOn(logger(), 'debug').mockImplementation(() => {});
    const res = await service.sendPasswordReset(
      'user@example.com',
      'en',
      'http://localhost:3000/reset-password?token=t0k3n',
    );
    expect(res).toEqual({ sent: true, simulated: true, attempts: 1 });
    const logged = debug.mock.calls.flat().join(' ');
    expect(logged).toContain('user@example.com');
    expect(logged).toContain('noreply@captivia.test');
    expect(logged).toContain('reset-password?token=t0k3n');
  });

  it('never logs the message content in production', async () => {
    process.env.NODE_ENV = 'production';
    const spies = (['debug', 'log', 'warn', 'error'] as const).map((m) =>
      jest.spyOn(logger(), m).mockImplementation(() => {}),
    );
    await service.sendPasswordReset(
      'user@example.com',
      'fr',
      'https://app/reset-password?token=secret',
    );
    const logged = spies
      .flatMap((s) => s.mock.calls.flat() as unknown[])
      .join(' ');
    expect(logged).not.toContain('token=secret');
    expect(logged).not.toContain('user@example.com');
  });

  it('retries twice, then gives up without throwing', async () => {
    jest.spyOn(logger(), 'warn').mockImplementation(() => {});
    const error = jest.spyOn(logger(), 'error').mockImplementation(() => {});
    const sendMail = jest
      .spyOn(transport(), 'sendMail')
      .mockRejectedValue(new Error('SMTP down'));

    const res = await service.sendCareReminder('u@example.com', 'fr', {
      label: 'Bain',
      scheduledAt: new Date(),
      timezone: 'Europe/Paris',
    });

    expect(res.sent).toBe(false);
    expect(res.attempts).toBe(MAIL_MAX_ATTEMPTS);
    expect(sendMail).toHaveBeenCalledTimes(3);
    expect(error.mock.calls.flat().join(' ')).toContain('SMTP down');
  });

  it('succeeds on a retry after a transient failure', async () => {
    jest.spyOn(logger(), 'warn').mockImplementation(() => {});
    jest.spyOn(logger(), 'debug').mockImplementation(() => {});
    const t = transport();
    const real = t.sendMail.bind(t) as Sendable['sendMail'];
    jest
      .spyOn(transport(), 'sendMail')
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockImplementation(real);

    const res = await service.sendCareReminder('u@example.com', 'en', {
      label: 'Feeding',
      scheduledAt: new Date(),
      timezone: 'UTC',
    });
    expect(res).toEqual({ sent: true, simulated: true, attempts: 2 });
  });

  it('uses SMTP when MAIL_HOST is set', () => {
    process.env.MAIL_HOST = 'smtp.example.test';
    process.env.MAIL_PORT = '465';
    process.env.MAIL_SECURE = 'true';
    const smtp = new MailService();
    expect(smtp.simulated).toBe(false);
    const opts = (
      smtp as unknown as { transporter: { options: Record<string, unknown> } }
    ).transporter.options;
    expect(opts).toMatchObject({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
    });
  });
});
