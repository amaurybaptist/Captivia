/**
 * Environnement jsdom sous un fuseau donné. `process.env` est une copie dans le bac à sable de
 * jest : changer `TZ` depuis un test n'a aucun effet, il faut le faire depuis l'environnement.
 *
 * En tête du fichier de test :
 *   @jest-environment ./jest.timezone-environment.ts
 *   @jest-environment-options {"timezone": "Pacific/Auckland"}
 */
import type { EnvironmentContext, JestEnvironmentConfig } from '@jest/environment';
import { TestEnvironment } from 'jest-environment-jsdom';

export default class TimezoneEnvironment extends TestEnvironment {
  private readonly timezone: string;
  private readonly previous = process.env.TZ;

  constructor(config: JestEnvironmentConfig, context: EnvironmentContext) {
    super(config, context);
    this.timezone = String(config.projectConfig.testEnvironmentOptions.timezone);
  }

  async setup() {
    process.env.TZ = this.timezone;
    await super.setup();
  }

  async teardown() {
    if (this.previous === undefined) delete process.env.TZ;
    else process.env.TZ = this.previous;
    await super.teardown();
  }
}
