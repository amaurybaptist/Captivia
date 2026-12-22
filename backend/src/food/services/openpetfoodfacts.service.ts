import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../../cache/cache.service';
import { domesticGroup } from '../../equipment/equipment-defaults';
import { describeHttpError } from '../../external/http-safety';
import { ExternalHttpService } from '../../external/http/external-http.service';

export interface PetFoodSearchResult {
  products: PetFoodProduct[];
  count: number;
  page: number;
  /** Réponse servie depuis un cache périmé (fournisseur indisponible). */
  stale?: boolean;
  /** Fournisseur indisponible et aucune donnée connue : résultat vide NON mis en cache. */
  degraded?: boolean;
}

/** Réponse de la recherche (champs lus uniquement). */
interface OpffSearchResponse {
  products?: PetFoodProduct[];
  count?: number;
  page?: number;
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
        'https://world.openpetfoodfacts.org/api/v2/search',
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
}
