import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../cache/cache.service';
import { describeHttpError } from '../../external/http-safety';
import { ExternalHttpService } from '../../external/http/external-http.service';
import { upstreamUnavailable } from '../../external/http/external-errors';
import { scientificNameVariants } from '../../species/species-parent';

export interface PubMedArticle {
  pmid: string;
  title: string;
  abstract?: string;
  authors: string[];
  journal: string;
  pubDate: string;
  url: string;
}

/** Réponse de `esearch.fcgi` (champs lus uniquement). */
interface PubmedSearchResponse {
  esearchresult?: { idlist?: unknown[] };
}

/** Réponse de `esummary.fcgi` : `result` est indexé par PMID. */
interface PubmedSummaryResponse {
  result?: Record<
    string,
    | {
        title?: string;
        authors?: Array<{ name: string }>;
        source?: string;
        pubdate?: string;
      }
    | undefined
  >;
}

/** Les PMID renvoyés par PubMed sont numériques ; on ne réinjecte rien d'autre dans l'URL. */
const PMID_REGEX = /^\d{1,10}$/;

/**
 * PubMed (NCBI E-utilities) — API publique, SANS clé obligatoire (3 requêtes/s).
 * Clés optionnelles : `NCBI_API_KEY` (10 requêtes/s) et `NCBI_EMAIL` (contact recommandé
 * par NCBI). Sans clé, l'intégration reste active avec le quota public.
 *
 * Un échec (réseau, 5xx, disjoncteur ouvert) lève un 503 explicite : jamais de liste
 * vide « inventée » ni mise en cache à la suite d'une erreur. Les appelants qui
 * préfèrent dégrader (fiche santé) attrapent l'erreur.
 */
@Injectable()
export class PubmedService {
  private readonly logger = new Logger(PubmedService.name);
  private readonly baseUrl = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
  private readonly cachePrefix = 'pubmed:v2:';

  constructor(
    private readonly cacheService: CacheService,
    private readonly http: ExternalHttpService,
  ) {}

  /** Paramètres d'identification NCBI (outil, e-mail et clé optionnels). */
  private ncbiParams(): Record<string, string> {
    const params: Record<string, string> = { tool: 'captivia' };
    const email = process.env.NCBI_EMAIL?.trim();
    const apiKey = process.env.NCBI_API_KEY?.trim();
    if (email) params.email = email;
    if (apiKey) params.api_key = apiKey;
    return params;
  }

  async searchArticles(
    query: string,
    maxResults = 10,
  ): Promise<PubMedArticle[]> {
    const cacheKey = `${this.cachePrefix}search:${query}:${maxResults}`;

    // Check cache
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return JSON.parse(cached as string) as PubMedArticle[];
    }

    try {
      // Step 1: Search for PMIDs
      const searchResponse = await this.http.get<PubmedSearchResponse>(
        'pubmed',
        `${this.baseUrl}/esearch.fcgi`,
        {
          params: {
            db: 'pubmed',
            term: query,
            retmax: maxResults,
            sort: 'relevance',
            retmode: 'json',
            ...this.ncbiParams(),
          },
        },
      );
      const pmids = (searchResponse.data?.esearchresult?.idlist || []).filter(
        (id): id is string => typeof id === 'string' && PMID_REGEX.test(id),
      );

      // Réponse valide « aucun article » : mise en cache (1 h, plus court qu'un résultat).
      if (pmids.length === 0) {
        this.cacheService.set(cacheKey, JSON.stringify([]), 3600);
        return [];
      }

      // Step 2: Fetch article details
      const fetchResponse = await this.http.get<PubmedSummaryResponse>(
        'pubmed',
        `${this.baseUrl}/esummary.fcgi`,
        {
          params: {
            db: 'pubmed',
            id: pmids.join(','),
            retmode: 'json',
            ...this.ncbiParams(),
          },
        },
      );
      const articles: PubMedArticle[] = [];

      for (const pmid of pmids) {
        const article = fetchResponse.data?.result?.[pmid];
        if (article) {
          articles.push({
            pmid,
            title: article.title || '',
            authors: article.authors?.map((a) => a.name) || [],
            journal: article.source || '',
            pubDate: article.pubdate || '',
            url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
          });
        }
      }

      // Cache for 24 hours
      this.cacheService.set(cacheKey, JSON.stringify(articles), 86400);

      return articles;
    } catch (error) {
      this.logger.error(`PubMed search error: ${describeHttpError(error)}`);
      const stale = this.cacheService.getStale(cacheKey);
      if (typeof stale === 'string' && stale) {
        try {
          return JSON.parse(stale) as PubMedArticle[];
        } catch {
          /* entrée illisible : 503 ci-dessous */
        }
      }
      // Rien n'est écrit en cache après une erreur.
      throw upstreamUnavailable('PubMed temporarily unavailable');
    }
  }

  async getArticleAbstract(pmid: string): Promise<string | null> {
    if (!PMID_REGEX.test(pmid)) return null;
    const cacheKey = `${this.cachePrefix}abstract:${pmid}`;

    // Check cache
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return cached as string;
    }

    try {
      const response = await this.http.get(
        'pubmed',
        `${this.baseUrl}/efetch.fcgi`,
        {
          params: {
            db: 'pubmed',
            id: pmid,
            retmode: 'xml',
            ...this.ncbiParams(),
          },
        },
      );

      // Basic XML parsing (in production, use a proper XML parser)
      const abstractMatch = String(response.data).match(
        /<AbstractText[^>]*>(.*?)<\/AbstractText>/s,
      );
      const abstract = abstractMatch ? abstractMatch[1] : null;

      if (abstract) {
        // Cache for 7 days
        this.cacheService.set(cacheKey, abstract, 604800);
      }

      return abstract;
    } catch (error) {
      this.logger.error(
        `PubMed abstract fetch error: ${describeHttpError(error)}`,
      );
      return null;
    }
  }

  /**
   * Synthèses et recommandations vétérinaires sur une espèce, les plus pertinentes d'abord. Une
   * espèce peu étudiée ne renvoie rien : mieux vaut aucune référence qu'un article sans rapport.
   */
  async searchBySpeciesAndDisease(
    scientificName: string,
    disease?: string,
  ): Promise<PubMedArticle[]> {
    // Sous-espèces domestiques : les articles sont indexés au nom d'espèce (« Canis lupus »
    // donnerait le loup, d'où les synonymes du catalogue).
    const names = [
      ...new Set(
        scientificNameVariants(scientificName).map((n) =>
          n.replace(/["[\]]/g, ''),
        ),
      ),
    ];
    const species = names
      .flatMap((n) => [`"${n}"[MeSH Terms]`, `"${n}"[Title/Abstract]`])
      .join(' OR ');
    const query = [
      `(${species})`,
      '"veterinary"[MeSH Subheading]',
      '(review[Publication Type] OR guideline[Publication Type])',
      ...(disease
        ? [`"${disease.replace(/["[\]]/g, '')}"[Title/Abstract]`]
        : []),
    ].join(' AND ');
    return this.searchArticles(query, 5);
  }
}
