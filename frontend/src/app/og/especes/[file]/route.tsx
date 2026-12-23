import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PHOTOS } from '@/content/photos';
import { speciesShareTaxa } from '@/content/species-photos';
import { shareImageResponse } from '@/lib/share-image';

/*
 * Image de partage d'une fiche espèce (`/og/especes/eublepharis-macularius.jpg`) : photo vérifiée du
 * catalogue, crédit inscrit dessus, nom latin. Aucun mot à traduire : une seule image sert les six
 * langues. Produites au build ; écartées du build mobile (scripts/build-mobile.mjs).
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return speciesShareTaxa().map(({ slug }) => ({ file: `${slug}.jpg` }));
}

/** Corps du nom latin : son mot le plus long tient dans la colonne (324 px). */
const latinSize = (latin: string) => Math.min(50, Math.floor(324 / (Math.max(...latin.split(' ').map((word) => word.length)) * 0.53)));

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const slug = (await params).file.replace(/\.jpg$/, '');
  const taxon = speciesShareTaxa().find((entry) => entry.slug === slug);
  if (!taxon) return new Response(null, { status: 404 });

  const { base, widths, credit } = PHOTOS[taxon.photo];
  // L'AVIF existe à toutes les largeurs déclarées ; le WebP de repli s'arrête souvent à 800 px.
  const photo = await readFile(path.join(process.cwd(), 'public', `${base}-${widths[widths.length - 1]}.avif`));

  return shareImageResponse({
    photo,
    // « Domaine public » est la seule licence du catalogue écrite en français.
    credit: `${credit.author} · ${credit.license === 'Domaine public' ? 'Public domain' : credit.license}`,
    children: (
      <div style={{ display: 'flex', fontFamily: 'Fraunces', fontStyle: 'italic', fontWeight: 500, fontSize: latinSize(taxon.latin), lineHeight: 1.12 }}>
        {taxon.latin}
      </div>
    ),
  });
}
