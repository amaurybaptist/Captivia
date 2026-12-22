import {
  AUTO_HIDE_STATEMENT,
  CommunityLocale,
  ModerationMailData,
  communityLocale,
  frontendLocalePrefix,
  renderModerationDecision,
  renderOperatorAlert,
  renderReportDecision,
} from './community-mail';
import { decisionUrl } from './community-moderation.service';

const base: ModerationMailData = {
  action: 'HIDE',
  targetType: 'POST',
  reason: 'SPAM',
  statement: 'Publicité répétée pour un élevage <b>commercial</b>.',
  automated: false,
  excerpt: 'Achetez mes geckos',
  suspendedUntil: null,
  decisionUrl: 'https://captivia.example/communaute/decisions/abc',
  appealDeadline: new Date('2027-04-04T00:00:00Z'),
  contactEmail: 'moderation@captivia.example',
};

describe('renderModerationDecision (DSA art. 17)', () => {
  it('contient décision, motif, explication, recours et point de contact (fr)', () => {
    const mail = renderModerationDecision('fr', base);
    expect(mail.subject).toBe('Captivia : décision de modération');
    expect(mail.text).toContain('Votre publication a été masquée par');
    expect(mail.text).toContain('Motif : Spam ou publicité');
    expect(mail.text).toContain(base.statement);
    expect(mail.text).toContain('Contenu concerné : Achetez mes geckos');
    expect(mail.text).toContain(
      "contester cette décision gratuitement depuis l'application jusqu'au 4 avril 2027",
    );
    expect(mail.text).toContain(base.decisionUrl);
    expect(mail.text).toContain('règlement extrajudiciaire');
    expect(mail.text).toContain(
      'Point de contact : moderation@captivia.example',
    );
  });

  it('échappe le HTML de l’explication', () => {
    const mail = renderModerationDecision('fr', base);
    expect(mail.html).toContain('&lt;b&gt;commercial&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>commercial</b>');
  });

  it('signale une décision automatisée (anglais)', () => {
    const mail = renderModerationDecision('en', {
      ...base,
      action: 'AUTO_HIDE',
      automated: true,
      contactEmail: null,
    });
    expect(mail.text).toContain('was hidden automatically');
    expect(mail.text).toContain('automated means');
    expect(mail.text).not.toContain('Point of contact');
  });

  it('un rétablissement n’ouvre pas de recours ; la réponse à un recours le précise', () => {
    const restored = renderModerationDecision('fr', {
      ...base,
      action: 'RESTORE',
      reason: null,
    });
    expect(restored.text).not.toContain('contester');
    const appeal = renderModerationDecision('fr', {
      ...base,
      appealOutcome: 'UPHELD',
    });
    expect(appeal.subject).toBe('Captivia : réponse à votre recours');
    expect(appeal.text).toContain('la décision est maintenue');
    expect(appeal.text).not.toContain('contester');
  });

  it('suspension : date de fin', () => {
    const mail = renderModerationDecision('fr', {
      ...base,
      action: 'SUSPEND',
      targetType: 'USER',
      excerpt: null,
      suspendedUntil: new Date('2026-10-10T00:00:00Z'),
    });
    expect(mail.text).toContain(
      "Vous ne pouvez plus publier ni répondre dans la communauté jusqu'au 10 octobre 2026",
    );
  });
});

describe('decisionUrl (page frontend de la décision)', () => {
  const prev = process.env.FRONTEND_URL;
  afterEach(() => {
    process.env.FRONTEND_URL = prev;
  });

  it('pointe vers /communaute/decisions/:id, préfixe de locale hors français', () => {
    process.env.FRONTEND_URL = 'https://app.captivia.example/';
    expect(decisionUrl('abc', 'fr')).toBe(
      'https://app.captivia.example/communaute/decisions/abc',
    );
    expect(decisionUrl('abc', null)).toBe(
      'https://app.captivia.example/communaute/decisions/abc',
    );
    expect(decisionUrl('abc', 'en')).toBe(
      'https://app.captivia.example/en/communaute/decisions/abc',
    );
    expect(decisionUrl('abc', 'de-DE')).toBe(
      'https://app.captivia.example/de/communaute/decisions/abc',
    );
  });

  it('ignore une locale inconnue du frontend', () => {
    expect(frontendLocalePrefix('xx')).toBe('');
    expect(frontendLocalePrefix('pt')).toBe('/pt');
    expect(frontendLocalePrefix(undefined)).toBe('');
  });
});

describe('renderReportDecision (DSA art. 16(5))', () => {
  const data = {
    targetType: 'POST' as const,
    reportReason: 'HATE' as const,
    reportedAt: new Date('2026-10-01T10:00:00Z'),
    action: 'HIDE' as const,
    contactEmail: 'moderation@captivia.example',
  };

  it('informe le signalant de la décision, sans extrait ni identité de l’auteur', () => {
    const mail = renderReportDecision('fr', data);
    expect(mail.subject).toBe('Captivia : suite donnée à votre signalement');
    expect(mail.text).toContain(
      'Vous avez signalé une publication le 1 octobre 2026 (motif : Discours haineux).',
    );
    expect(mail.text).toContain("l'équipe de modération a masqué ce contenu");
    expect(mail.text).toContain('règlement extrajudiciaire');
    expect(mail.text).toContain(
      'Point de contact : moderation@captivia.example',
    );
  });

  it('suppression, classement (anglais)', () => {
    expect(
      renderReportDecision('fr', { ...data, action: 'DELETE' }).text,
    ).toContain('a supprimé ce contenu');
    const kept = renderReportDecision('en', {
      ...data,
      targetType: 'COMMENT',
      action: 'DISMISS',
      contactEmail: null,
    });
    expect(kept.subject).toBe('Captivia: outcome of your report');
    expect(kept.text).toContain('You reported a reply');
    expect(kept.text).toContain('found no breach');
    expect(kept.text).not.toContain('Point of contact');
  });
});

const LOCALES: CommunityLocale[] = ['fr', 'en', 'de', 'es', 'it', 'pt'];

describe('six langues', () => {
  it('chaque langue a son propre texte, sans repli anglais', () => {
    const subjects = LOCALES.map((l) => renderModerationDecision(l, base).text);
    expect(new Set(subjects).size).toBe(LOCALES.length);
    const reports = LOCALES.map(
      (l) =>
        renderReportDecision(l, {
          targetType: 'USER',
          reportReason: 'HATE',
          reportedAt: new Date('2026-10-01T10:00:00Z'),
          action: 'SUSPEND',
          contactEmail: null,
        }).text,
    );
    expect(new Set(reports).size).toBe(LOCALES.length);
  });

  it('résout la langue du compte, anglais si elle est inconnue', () => {
    expect(communityLocale('de-AT')).toBe('de');
    expect(communityLocale('PT_br')).toBe('pt');
    expect(communityLocale('ja')).toBe('en');
    expect(communityLocale(null)).toBe('en');
  });

  it('accorde la phrase au contenu : publication masquée, réponse supprimée', () => {
    const reply = renderModerationDecision('fr', {
      ...base,
      targetType: 'COMMENT',
      action: 'DELETE',
    });
    expect(reply.text).toContain('Votre réponse a été supprimée');
    for (const locale of LOCALES)
      for (const action of ['AUTO_HIDE', 'HIDE', 'DELETE', 'RESTORE'] as const)
        for (const targetType of ['POST', 'COMMENT', 'USER'] as const) {
          if (action === 'AUTO_HIDE' && targetType === 'USER') continue;
          const { text } = renderModerationDecision(locale, {
            ...base,
            action,
            targetType,
          });
          expect(text).not.toMatch(/\((?:e|s|a|o)\)|undefined|null/);
        }
  });

  it.each(LOCALES)(
    'masquage automatique (%s) : texte traduit, sans l’exposé interne ni le seuil',
    (locale) => {
      const { text, html } = renderModerationDecision(locale, {
        ...base,
        action: 'AUTO_HIDE',
        automated: true,
        // Forme des décisions déjà enregistrées.
        statement:
          'Hidden automatically: 3 distinct reports from established members (threshold 3).',
      });
      for (const body of [text, html]) {
        expect(body).not.toContain('Hidden automatically: 3');
        expect(body).not.toMatch(/threshold|seuil/);
        expect(body).not.toContain(AUTO_HIDE_STATEMENT);
      }
    },
  );

  it('suppression : l’e-mail dit que le contenu ne reviendra pas', () => {
    const deleted = renderModerationDecision('fr', {
      ...base,
      action: 'DELETE',
    });
    expect(deleted.text).toContain('ne peut pas être remis en ligne');
    const reversed = renderModerationDecision('fr', {
      ...base,
      action: 'DELETE',
      appealOutcome: 'REVERSED',
    });
    expect(reversed.text).toContain('la décision est annulée');
    expect(reversed.text).toContain('Vous pouvez le publier de nouveau');
    expect(reversed.text).not.toContain('a été supprimée');
  });
});

describe('renderOperatorAlert', () => {
  it.each(LOCALES)('annonce ce qui attend et mène à la file (%s)', (locale) => {
    const mail = renderOperatorAlert(locale, {
      kind: 'reminder',
      counts: { reports: 4, members: 0, appeals: 2 },
      url: 'https://captivia.example/communaute/moderation',
    });
    expect(mail.text).toContain(
      'https://captivia.example/communaute/moderation',
    );
    expect(mail.text).toMatch(/: 4$/m);
    expect(mail.text).toMatch(/: 2$/m);
    // Une ligne à zéro n'apprend rien.
    expect(mail.text).not.toMatch(/: 0$/m);
  });
});
