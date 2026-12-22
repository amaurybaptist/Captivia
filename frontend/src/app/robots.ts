import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo';

/**
 * Seule l'API est fermée aux robots. Les pages privées ou personnelles (mes animaux, réglages, page
 * d'un animal partagé…) portent `noindex` : un robot doit pouvoir les ouvrir pour lire cette balise,
 * sinon une adresse interdite mais liée ailleurs peut rester dans les résultats.
 */
export default function robots(): MetadataRoute.Robots {
  const site = getSiteUrl();
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/'] },
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
