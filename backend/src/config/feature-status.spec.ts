import { createECDH } from 'node:crypto';
import {
  describeDisabledFeatures,
  describeSettingsProblems,
  readFeatureStatus,
} from './feature-status';

const enabledIds = (env: NodeJS.ProcessEnv) =>
  readFeatureStatus(env)
    .filter((feature) => feature.enabled)
    .map((feature) => feature.id);

describe('readFeatureStatus', () => {
  it('sans configuration, seuls les rappels planifiés sont actifs', () => {
    expect(enabledIds({})).toEqual(['reminders']);
  });

  it('une paire VAPID incomplète laisse les notifications du navigateur éteintes', () => {
    const env = {
      VAPID_PUBLIC_KEY: 'publique',
    } as unknown as NodeJS.ProcessEnv;
    expect(enabledIds(env)).not.toContain('web-push');
  });

  it('MAIL_HOST seul envoie les e-mails, mais pas les rappels : le motif est donné', () => {
    const mail = readFeatureStatus({
      MAIL_HOST: 'smtp.exemple.test',
    }).find((f) => f.id === 'mail');
    expect(mail).toMatchObject({ enabled: true });
    expect(mail?.problem).toContain('MAIL_FROM manque');
  });

  it('l’un ou l’autre interrupteur suffit à suspendre les rappels', () => {
    for (const name of [
      'REMINDERS_ENABLED',
      'NOTIFICATIONS_SCHEDULER_ENABLED',
    ]) {
      const env = { [name]: 'false' } as unknown as NodeJS.ProcessEnv;
      expect(enabledIds(env)).not.toContain('reminders');
    }
  });
});

describe('describeDisabledFeatures', () => {
  it('nomme les fonctions éteintes et leurs variables, jamais une valeur', () => {
    const line = describeDisabledFeatures(
      readFeatureStatus({
        MAIL_HOST: 'smtp.exemple.test',
        VAPID_PRIVATE_KEY: 'valeur-secrete',
      }),
    );
    expect(line).toContain('notifications du navigateur [VAPID_PUBLIC_KEY');
    expect(line).not.toContain('e-mails');
    expect(line).not.toContain('valeur-secrete');
  });

  it('rend null quand tout est actif', () => {
    const features = readFeatureStatus({}).map((f) => ({
      ...f,
      enabled: true,
    }));
    expect(describeDisabledFeatures(features)).toBeNull();
  });
});

describe('describeSettingsProblems', () => {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  const publicKey = pair.getPublicKey().toString('base64url');
  const privateKey = pair.getPrivateKey().toString('base64url');
  const other = createECDH('prime256v1');
  other.generateKeys();
  const describeEnv = (env: Record<string, string>) =>
    describeSettingsProblems(readFeatureStatus(env));

  it('rend null quand rien n’est réglé, ou que tout est juste', () => {
    expect(describeEnv({})).toBeNull();
    expect(
      describeEnv({
        MAIL_HOST: 'smtp.exemple.test',
        MAIL_USER: 'compte',
        MAIL_PASS: 'mot-de-passe',
        MAIL_FROM: 'Captivia <noreply@exemple.test>',
        VAPID_PUBLIC_KEY: publicKey,
        VAPID_PRIVATE_KEY: privateKey,
        VAPID_SUBJECT: 'mailto:contact@exemple.test',
      }),
    ).toBeNull();
  });

  it.each([
    [{ VAPID_PUBLIC_KEY: publicKey }, 'VAPID_PRIVATE_KEY manque'],
    [{ VAPID_PRIVATE_KEY: privateKey }, 'VAPID_PUBLIC_KEY manque'],
    [
      {
        VAPID_PUBLIC_KEY: publicKey,
        VAPID_PRIVATE_KEY: privateKey,
        VAPID_SUBJECT: 'contact@exemple.test',
      },
      'VAPID_SUBJECT doit commencer par mailto:',
    ],
    [
      {
        VAPID_PUBLIC_KEY: other.getPublicKey().toString('base64url'),
        VAPID_PRIVATE_KEY: privateKey,
      },
      'ne vont pas ensemble',
    ],
    [
      { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: 'illisible' },
      'ne vont pas ensemble',
    ],
    [
      { MAIL_HOST: 'smtp.exemple.test', MAIL_USER: 'compte' },
      'MAIL_PASS manque, MAIL_FROM manque',
    ],
    [{ MAIL_USER: 'compte', MAIL_PASS: 'secret' }, 'MAIL_HOST manque'],
  ])('dit quoi corriger, sans citer une valeur (cas %#)', (env, expected) => {
    const line = describeEnv(env);
    expect(line).toContain(expected);
    for (const value of Object.values(env)) {
      if (value !== 'compte') expect(line).not.toContain(value);
    }
  });
});
