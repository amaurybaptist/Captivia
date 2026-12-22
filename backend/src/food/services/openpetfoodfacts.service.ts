import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../cache/cache.service';
import { domesticGroup } from '../../equipment/equipment-defaults';
import { describeHttpError, isValidBarcode } from '../../external/http-safety';
import { ExternalHttpService } from '../../external/http/external-http.service';
import {
  isUpstreamNotFound,
  upstreamUnavailable,
} from '../../external/http/external-errors';

export interface PetFoodSearchResult {
  products: PetFoodProduct[];
  count: number;
  page: number;
  /** Réponse servie depuis un cache périmé (fournisseur indisponible). */
  stale?: boolean;
  /** Fournisseur indisponible et aucune donnée connue : résultat vide NON mis en cache. */
  degraded?: boolean;
}

/** Réponse de `cgi/search.pl` (champs lus uniquement). */
interface OpffSearchResponse {
  products?: PetFoodProduct[];
  count?: number;
  page?: number;
}

/** Réponse de `/product/{code}` (champs lus uniquement). */
interface OpffProductResponse {
  status?: number;
  product?: PetFoodProduct;
}

/** Réponse de `categories.json` (champs lus uniquement). */
interface OpffCategoriesResponse {
  tags?: Array<{ name: string }>;
}

interface PetFoodProduct {
  code: string;
  product_name: string;
  brands: string;
  categories?: string;
  categories_tags?: string[];
  image_url?: string;
  ingredients_text?: string;
  nutrition_grades?: string;
  allergens?: string;
  labels?: string;
  quantity?: string;
}

type Pet = 'dog' | 'cat';

const PET_FOODS: Record<Pet, { category: string; tag: RegExp; name: RegExp }> =
  {
    dog: {
      category: 'dog-foods',
      tag: /:(?:\w+-)*dog-(?:food|biscuit|treat)s?$/,
      name: /\b(?:dogs?|chiens?|chiots?|hunde?|perros?|cani|cane|cão|cães)\b/i,
    },
    cat: {
      category: 'cat-foods',
      tag: /:(?:\w+-)*cat-(?:food|biscuit|treat)s?$/,
      name: /\b(?:cats?|chats?|chatons?|katzen?|gatos?|gatti|gatto)\b/i,
    },
  };

/** Catégorie commune aux deux espèces : elle ne dit pas à laquelle le produit est destiné. */
const SHARED_CATEGORY = 'en:dog-and-cat-food';

/** « Canis lupus familiaris », « Felis catus » ; « Chien » et « Chat » pour les applis déjà installées. */
function petOf(species: string): Pet | null {
  const name = species.trim().toLowerCase();
  if (['chien', 'dog'].includes(name)) return 'dog';
  if (['chat', 'chat domestique', 'cat'].includes(name)) return 'cat';
  return domesticGroup(name);
}

/** Produit nommé, classé pour cet animal et que rien ne rattache à l'autre. */
function isFoodFor(product: PetFoodProduct, pet: Pet): boolean {
  const name = product.product_name?.trim();
  if (!name) return false;
  const tags = (product.categories_tags ?? []).filter(
    (tag) => tag !== SHARED_CATEGORY,
  );
  const other = PET_FOODS[pet === 'dog' ? 'cat' : 'dog'];
  return (
    tags.some((tag) => PET_FOODS[pet].tag.test(tag)) &&
    !tags.some((tag) => other.tag.test(tag)) &&
    !other.name.test(name)
  );
}

@Injectable()
export class OpenPetFoodFactsService {
  private readonly logger = new Logger(OpenPetFoodFactsService.name);
  private readonly baseUrl = 'https://world.openpetfoodfacts.org/api/v2';
  private readonly cachePrefix = 'opff:';

  constructor(
    private readonly cacheService: CacheService,
    private readonly http: ExternalHttpService,
  ) {}

  /** Entrée de cache (JSON sérialisé) → objet ; null si absente ou illisible. */
  private parseCached<T>(raw: unknown): T | null {
    if (typeof raw !== 'string' || !raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async searchProducts(
    query: string,
    category?: string,
    page = 1,
    pageSize = 20,
  ): Promise<PetFoodSearchResult> {
    const cacheKey = `${this.cachePrefix}search:${query}:${category || 'all'}:${page}:${pageSize}`;

    // Check cache
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return JSON.parse(cached as string) as PetFoodSearchResult;
    }

    try {
      // NB : world.openpetfoodfacts.org/api/v2/search IGNORE search_terms
      // (renvoie toujours le catalogue complet ~15k produits -> nourriture pour
      // chat partout). L'endpoint legacy cgi/search.pl?json=1 filtre correctement.
      const params: Record<string, string | number> = {
        search_terms: query,
        json: 1,
        page,
        page_size: pageSize,
        fields:
          'code,product_name,brands,categories,image_url,ingredients_text,nutrition_grades,allergens,labels,quantity',
      };

      if (category) {
        params.tagtype_0 = 'categories';
        params.tag_contains_0 = 'contains';
        params.tag_0 = category;
      }

      const response = await this.http.get<OpffSearchResponse>(
        'openpetfoodfacts',
        'https://world.openpetfoodfacts.org/cgi/search.pl',
        { params },
      );

      const result: PetFoodSearchResult = {
        products: response.data.products || [],
        count: response.data.count || 0,
        page: response.data.page || 1,
      };

      // Réponse valide du fournisseur (même « aucun produit ») : cache 24 h.
      this.cacheService.set(cacheKey, JSON.stringify(result), 86400);

      return result;
    } catch (error) {
      this.logger.error(
        `Open Pet Food Facts search error: ${describeHttpError(error)}`,
      );
      // Panne : dernière réponse connue (même périmée), sinon résultat vide signalé
      // `degraded` — dans les deux cas, RIEN n'est écrit en cache.
      const stale = this.parseCached<PetFoodSearchResult>(
        this.cacheService.getStale(cacheKey),
      );
      if (stale) return { ...stale, stale: true };
      return { products: [], count: 0, page: 1, degraded: true };
    }
  }

  async getProduct(barcode: string): Promise<PetFoodProduct | null> {
    // Le barcode est interpolé dans l'URL : on n'accepte que 8 à 14 chiffres.
    if (!isValidBarcode(barcode)) {
      return null;
    }

    const cacheKey = `${this.cachePrefix}product:${barcode}`;

    // Check cache
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return JSON.parse(cached as string) as PetFoodProduct;
    }

    try {
      const response = await this.http.get<OpffProductResponse>(
        'openpetfoodfacts',
        `${this.baseUrl}/product/${barcode}`,
        {
          params: {
            fields:
              'code,product_name,brands,categories,image_url,ingredients_text,nutrition_grades,allergens,labels,quantity',
          },
        },
      );

      if (response.data.status === 1 && response.data.product) {
        const product = response.data.product;

        // Cache for 7 days
        this.cacheService.set(cacheKey, JSON.stringify(product), 604800);

        return product;
      }

      return null;
    } catch (error) {
      // Produit inconnu (404) : réponse valide, pas une panne.
      if (isUpstreamNotFound(error)) return null;
      this.logger.error(
        `Open Pet Food Facts product fetch error: ${describeHttpError(error)}`,
      );
      const stale = this.parseCached<PetFoodProduct>(
        this.cacheService.getStale(cacheKey),
      );
      if (stale) return stale;
      // Ne pas faire passer une panne pour « produit introuvable » (404).
      throw upstreamUnavailable('Food database temporarily unavailable');
    }
  }

  /**
   * Aliments pour chien ou pour chat, choisis sur la catégorie du produit et jamais sur un mot de
   * son nom : une recherche libre sur « poule » rendait des pâtées pour chat au poulet. Aucune
   * autre espèce n'a de catégorie fiable chez Open Pet Food Facts : la liste reste vide.
   */
  async searchBySpecies(species: string): Promise<PetFoodSearchResult> {
    const pet = petOf(species);
    if (!pet) return { products: [], count: 0, page: 1 };

    const cacheKey = `${this.cachePrefix}pet:v2:${pet}`;
    const cached = this.parseCached<PetFoodSearchResult>(
      await this.cacheService.get(cacheKey),
    );
    if (cached) return cached;

    try {
      const response = await this.http.get<OpffSearchResponse>(
        'openpetfoodfacts',
        `${this.baseUrl}/search`,
        {
          params: {
            categories_tags_en: PET_FOODS[pet].category,
            fields: 'code,product_name,brands,categories_tags,quantity',
            sort_by: 'unique_scans_n',
            page_size: 50,
          },
        },
      );
      const products = (response.data.products ?? []).filter((product) =>
        isFoodFor(product, pet),
      );
      const result: PetFoodSearchResult = {
        products,
        count: products.length,
        page: 1,
      };
      this.cacheService.set(cacheKey, JSON.stringify(result), 86400);
      return result;
    } catch (error) {
      this.logger.error(
        `Open Pet Food Facts species error: ${describeHttpError(error)}`,
      );
      const stale = this.parseCached<PetFoodSearchResult>(
        this.cacheService.getStale(cacheKey),
      );
      if (stale) return { ...stale, stale: true };
      return { products: [], count: 0, page: 1, degraded: true };
    }
  }

  async getCategories(): Promise<string[]> {
    const cacheKey = `${this.cachePrefix}categories`;

    // Check cache
    const cached = await this.cacheService.get(cacheKey);
    if (cached) {
      return JSON.parse(cached as string) as string[];
    }

    try {
      const response = await this.http.get<OpffCategoriesResponse>(
        'openpetfoodfacts',
        'https://world.openpetfoodfacts.org/categories.json',
      );

      const categories = response.data.tags?.map((tag) => tag.name) || [];

      // Cache for 7 days
      this.cacheService.set(cacheKey, JSON.stringify(categories), 604800);

      return categories;
    } catch (error) {
      this.logger.error(
        `Open Pet Food Facts categories error: ${describeHttpError(error)}`,
      );
      // Repli sur la dernière liste connue ; sinon liste vide NON mise en cache.
      return (
        this.parseCached<string[]>(this.cacheService.getStale(cacheKey)) ?? []
      );
    }
  }
}
