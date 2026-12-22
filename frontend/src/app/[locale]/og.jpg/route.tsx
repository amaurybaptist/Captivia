import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getTranslations } from 'next-intl/server';
import { routing } from '../../../../i18n/routing';
import { SHARE_COLORS, shareImageResponse } from '@/lib/share-image';

/*
 * Image de partage par défaut du site, une par langue (`/fr/og.jpg`) : titre de l'accueil et photo
 * réelle (golden retriever, Dietmar Rabich, CC BY-SA 4.0 ; crédit inscrit sur l'image, cf.
 * public/images/CREDITS.md). Produite au build ; `buildPageMetadata` (src/lib/seo.ts) la donne à
 * toute page qui n'a pas la sienne. Écartée du build mobile (scripts/build-mobile.mjs).
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'landing' });
  const photo = await readFile(path.join(process.cwd(), 'src', 'assets', 'og-golden-retriever.jpg'));

  return shareImageResponse({
    photo,
    credit: t('meta.ogCredit'),
    footer: t('hero.reassurance'),
    children: (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: 'Fraunces', fontSize: 50, lineHeight: 1.08 }}>
        <div style={{ fontWeight: 600 }}>{t('hero.titleLead')}</div>
        <div style={{ fontWeight: 500, fontStyle: 'italic', color: SHARE_COLORS.moss }}>{t('hero.titleRest')}</div>
      </div>
    ),
  });
}
