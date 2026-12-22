import { describeDisabledFeatures, readFeatureStatus } from './feature-status';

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
