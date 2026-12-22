/**
 * Images de partage (Open Graph, 1200×630), composées au build : papier du carnet et texte à gauche,
 * photo réelle à droite avec son crédit. Côté serveur seulement (next/og et sharp).
 *
 * JPEG et non PNG : `next/og` ne sait produire que du PNG, plus de 800 Ko avec une photo, et
 * plusieurs messageries n'affichent pas d'aperçu au-delà de 300 à 600 Ko.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ReactNode } from 'react';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { getSiteUrl } from './site-url';

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

/** Couleurs de la marque (docs/DESIGN.md § 3) : `next/og` ne lit pas les variables CSS. */
export const SHARE_COLORS = { paper: '#F6F3EC', ink: '#1D2B24', ink2: '#5B655E', moss: '#2F5D46' };

/** Presque 4:3 : une photo d'espèce y perd peu de chose, l'animal reste entier. */
const PHOTO_WIDTH = 800;

/** `next/og` ne lit que les polices en TTF, OTF ou WOFF : celles du site sont en WOFF2. */
const FONT_FILES = [
  { file: 'fraunces-600.ttf', name: 'Fraunces', weight: 600, style: 'normal' },
  { file: 'fraunces-500-italic.ttf', name: 'Fraunces', weight: 500, style: 'italic' },
  { file: 'plex-sans-400.ttf', name: 'Plex', weight: 400, style: 'normal' },
] as const;

const loadFonts = () =>
  Promise.all(
    FONT_FILES.map(async ({ file, ...font }) => ({ ...font, data: await readFile(path.join(process.cwd(), 'src', 'assets', 'fonts', file)) })),
  );

type ShareImageInput = {
  /** Fichier de la photo (AVIF, WebP ou JPEG). */
  photo: Buffer;
  /** Crédit inscrit sur la photo : auteur et licence. */
  credit: string;
  /** Texte principal, au milieu de la colonne de gauche. */
  children: ReactNode;
  /** Dernière ligne de la colonne de gauche. */
  footer?: string;
};

export async function shareImageResponse({ photo, credit, children, footer }: ShareImageInput): Promise<Response> {
  const { width, height } = SHARE_IMAGE_SIZE;
  const source = sharp(photo);
  const { width: w = 1, height: h = 1 } = await source.metadata();
  // Photo large : coupée également à gauche et à droite. Photo haute : la partie la plus contrastée
  // (en général la tête) reste dans le cadre.
  const position = w / h >= PHOTO_WIDTH / height ? 'centre' : 'attention';
  const [cropped, fonts] = await Promise.all([
    source.resize(PHOTO_WIDTH, height, { fit: 'cover', position }).jpeg({ quality: 92 }).toBuffer(),
    loadFonts(),
  ]);
  const { paper, ink, ink2, moss } = SHARE_COLORS;

  const png = await new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: paper, color: ink, fontFamily: 'Plex' }}>
        <div style={{ width: width - PHOTO_WIDTH, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '48px 32px 44px 44px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'Fraunces', fontSize: 32, fontWeight: 600 }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={moss} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4.5 19.5C4 11.5 9.5 4.8 19.5 4.5c.4 9.8-6.4 15.4-15 15Z" />
              <path d="M4.5 19.5 15.5 8.5" />
              <path d="M9.6 14.4h4.2M12.4 11.6V7.9" />
            </svg>
            Captivia
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {children}
            <div style={{ marginTop: 18, height: 5, borderTop: `2px solid ${ink}`, borderBottom: `1px solid ${ink}`, width: 120 }} />
          </div>
          <div style={{ fontSize: 22, lineHeight: 1.35, color: ink2 }}>{footer ?? new URL(getSiteUrl()).host}</div>
        </div>
        <div style={{ position: 'relative', width: PHOTO_WIDTH, height, display: 'flex' }}>
          {/* next/og rend ce JSX en image : next/image n'y existe pas. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/jpeg;base64,${cropped.toString('base64')}`} width={PHOTO_WIDTH} height={height} alt="" />
          <div
            style={{
              position: 'absolute',
              right: 16,
              bottom: 16,
              maxWidth: PHOTO_WIDTH - 32,
              padding: '4px 10px',
              borderRadius: 6,
              background: 'rgba(246, 243, 236, 0.92)',
              fontSize: 16,
              color: ink,
            }}
          >
            {credit}
          </div>
        </div>
      </div>
    ),
    { ...SHARE_IMAGE_SIZE, fonts },
  ).arrayBuffer();

  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' },
  });
}
