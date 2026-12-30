import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const dockerfile = readFileSync(new URL('../frontend/Dockerfile', import.meta.url), 'utf8');
const publicWebConfig = [
  'NEXT_PUBLIC_API_URL','NEXT_PUBLIC_SITE_URL','NEXT_PUBLIC_MEDIA_BASE_URL','NEXT_PUBLIC_SENTRY_DSN',
  'NEXT_PUBLIC_COMMUNITY_ENABLED','NEXT_PUBLIC_AFFILIATE_LINKS',
  'NEXT_PUBLIC_APP_STORE_URL','NEXT_PUBLIC_PLAY_STORE_URL',
  'NEXT_PUBLIC_LEGAL_COMPANY_NAME','NEXT_PUBLIC_LEGAL_FORM','NEXT_PUBLIC_LEGAL_SIREN',
  'NEXT_PUBLIC_LEGAL_VAT_NUMBER','NEXT_PUBLIC_LEGAL_ADDRESS','NEXT_PUBLIC_LEGAL_PHONE',
  'NEXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR','NEXT_PUBLIC_LEGAL_CONTACT_EMAIL',
  'NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER','NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER_LOCATION','NEXT_PUBLIC_LEGAL_REVIEWED',
  'APPLE_TEAM_ID','IOS_BUNDLE_ID','ANDROID_PACKAGE_NAME','ANDROID_SHA256_CERT_FINGERPRINTS','CONTEXT',
];

test('configuration publique transmise à Next.js dans le conteneur', () => {
  const builder = dockerfile.split('FROM node:22-alpine AS builder')[1].split('FROM node:22-alpine AS runner')[0];
  const beforeBuild = builder.split('RUN npm run build')[0];
  for (const key of publicWebConfig) {
    assert.ok(new RegExp('^ARG ' + key + '(=|\\s|$)', 'm').test(beforeBuild), key + ': ARG absent');
    assert.ok(beforeBuild.includes(key + '=$' + key), key + ': ENV absent');
  }
  assert.ok(!/^ARG (?:DATABASE_URL|JWT_SECRET|.*PRIVATE_KEY|.*ACCESS_KEY|.*PASSWORD)/m.test(dockerfile));
});
