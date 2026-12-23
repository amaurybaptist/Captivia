import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
});

// Add any custom config to be passed to Jest
const config: Config = {
  coverageProvider: 'v8',
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)',
  ],
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.stories.{js,jsx,ts,tsx}',
    '!src/**/__tests__/**',
  ],
  moduleDirectories: ['node_modules', '<rootDir>/'],
  testPathIgnorePatterns: ['/node_modules/', '/.next/', '/e2e/'],
  // Évite les warnings « jest-haste-map: duplicate manual mock / Haste module naming
  // collision » causés par les package.json copiés dans .next/ après un build.
  modulePathIgnorePatterns: ['<rootDir>/.next/'],
};

// `next/jest` place ses propres motifs avant les nôtres : on les remplace après coup, pour qu'un test
// puisse charger le vrai `next-intl` (paquets ESM) au lieu du remplaçant de `jest.setup.ts`.
const jestConfig = async (): Promise<Config> => ({
  ...(await createJestConfig(config)()),
  transformIgnorePatterns: ['/node_modules/(?!(next-intl|use-intl|intl-messageformat|@formatjs|icu-minify|@revenuecat|three)/)', '^.+\\.module\\.(css|sass|scss)$'],
});

export default jestConfig;
