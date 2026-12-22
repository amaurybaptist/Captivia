import { Logger } from '@nestjs/common';
import { AxiosError } from 'axios';
import { OpenPetFoodFactsService } from './openpetfoodfacts.service';
import { ExternalUnavailableError } from '../../external/http/external-errors';

function httpError(
  status: number,
  message = `Request failed with status code ${status}`,
) {
  return new AxiosError(
    message,
    AxiosError.ERR_BAD_RESPONSE,
    undefined,
    {},
    {
      status,
      data: {},
      statusText: '',
      headers: {},
      config: {} as never,
    },
  );
}

function buildService(overrides: { stale?: unknown; cached?: unknown } = {}) {
  const cache = {
    get: jest.fn().mockResolvedValue(overrides.cached ?? null),
    getStale: jest.fn().mockReturnValue(overrides.stale ?? null),
    set: jest.fn(),
  };
  const http = { get: jest.fn() };
  const service = new OpenPetFoodFactsService(cache as never, http as never);
  return { service, cache, http };
}

describe('OpenPetFoodFactsService (résilience)', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  describe('cache et pannes', () => {
    it('met en cache une réponse valide, y compris « aucun produit »', async () => {
      const { service, http, cache } = buildService();
      http.get.mockResolvedValue({ data: { products: [], count: 0, page: 1 } });

      const result = await service.searchBySpecies('Canis lupus familiaris');

      expect(result).toEqual({ products: [], count: 0, page: 1 });
      expect(cache.set).toHaveBeenCalledTimes(1);
    });

    it('panne : résultat vide « degraded » et AUCUNE écriture en cache', async () => {
      const { service, http, cache } = buildService();
      http.get.mockRejectedValue(httpError(500));

      await expect(
        service.searchBySpecies('Canis lupus familiaris'),
      ).resolves.toEqual({
        products: [],
        count: 0,
        page: 1,
        degraded: true,
      });
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('disjoncteur ouvert : repli sur le cache périmé (stale: true), sans réécriture', async () => {
      const stale = { products: [{ code: '1' }], count: 1, page: 1 };
      const { service, http, cache } = buildService({
        stale: JSON.stringify(stale),
      });
      http.get.mockRejectedValue(
        new ExternalUnavailableError('openpetfoodfacts'),
      );

      await expect(
        service.searchBySpecies('Canis lupus familiaris'),
      ).resolves.toEqual({
        ...stale,
        stale: true,
      });
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('un cache frais est servi sans appel réseau', async () => {
      const fresh = { products: [{ code: '1' }], count: 1, page: 1 };
      const { service, http } = buildService({ cached: JSON.stringify(fresh) });

      await expect(
        service.searchBySpecies('Canis lupus familiaris'),
      ).resolves.toEqual(fresh);
      expect(http.get).not.toHaveBeenCalled();
    });
  });

  describe('searchBySpecies', () => {
    const DOG_FOOD = {
      code: '1',
      product_name: 'Croquettes au poulet',
      brands: 'Marque',
      categories_tags: ['en:pet-food', 'en:dog-food', 'en:dry-dog-food'],
    };

    // La recherche libre rendait des pâtées pour chat « au poulet » pour une poule, et des
    // friandises pour chien pour un furet (constat CRIT-01).
    it.each([
      ['la poule', 'Gallus gallus domesticus'],
      ['la perruche ondulée', 'Melopsittacus undulatus'],
      ['le poisson rouge', 'Carassius auratus'],
      ['le furet', 'Mustela putorius furo'],
      ['le lapin', 'Oryctolagus cuniculus'],
      ['le nom courant « Lapin nain »', 'Lapin nain'],
    ])('%s : aucun produit, et aucun appel réseau', async (_name, species) => {
      const { service, http } = buildService();
      http.get.mockResolvedValue({ data: { products: [DOG_FOOD], count: 1 } });

      await expect(service.searchBySpecies(species)).resolves.toEqual({
        products: [],
        count: 0,
        page: 1,
      });
      expect(http.get).not.toHaveBeenCalled();
    });

    it.each([
      ['Canis lupus familiaris', 'dog-foods'],
      ['Canis familiaris', 'dog-foods'],
      ['Chien', 'dog-foods'],
      ['Felis catus', 'cat-foods'],
    ])(
      '%s : catégorie %s, jamais une recherche par mot',
      async (species, category) => {
        const { service, http } = buildService();
        http.get.mockResolvedValue({ data: { products: [], count: 0 } });

        await service.searchBySpecies(species);

        expect(http.get).toHaveBeenCalledTimes(1);
        const [, , { params }] = http.get.mock.calls[0] as [
          string,
          string,
          { params: Record<string, unknown> },
        ];
        expect(params).toMatchObject({ categories_tags_en: category });
        expect(params).not.toHaveProperty('search_terms');
      },
    );

    it('chien : écarte ce qui est rangé ou nommé pour le chat, et les produits sans nom', async () => {
      const { service, http, cache } = buildService();
      http.get.mockResolvedValue({
        data: {
          products: [
            DOG_FOOD,
            { ...DOG_FOOD, code: '2', categories_tags: ['en:cat-food'] },
            {
              ...DOG_FOOD,
              code: '3',
              categories_tags: ['en:dog-food', 'en:wet-cat-food'],
            },
            { ...DOG_FOOD, code: '4', product_name: 'Pâtée pour chats' },
            { ...DOG_FOOD, code: '5', product_name: ' ' },
            {
              ...DOG_FOOD,
              code: '6',
              categories_tags: ['en:dog-and-cat-food'],
            },
          ],
        },
      });

      const result = await service.searchBySpecies('Canis lupus familiaris');

      expect(result.products.map((product) => product.code)).toEqual(['1']);
      expect(result.count).toBe(1);
      expect(cache.set).toHaveBeenCalledTimes(1);
    });

    it('panne : liste vide signalée, un seul appel, rien en cache', async () => {
      const { service, http, cache } = buildService();
      http.get.mockRejectedValue(httpError(503));

      const result = await service.searchBySpecies('Canis lupus familiaris');

      expect(result).toMatchObject({ products: [], degraded: true });
      expect(http.get).toHaveBeenCalledTimes(1);
      expect(cache.set).not.toHaveBeenCalled();
    });
  });

  it("ne logge que le message et le statut HTTP, jamais l'objet d'erreur", async () => {
    const axiosError = Object.assign(
      new Error('Request failed with status code 500'),
      {
        response: { status: 500 },
        config: { headers: { 'X-Authentication-Token': 'leak-me' } },
      },
    );
    const { service, http } = buildService();
    http.get.mockRejectedValue(axiosError);
    const errorSpy = jest.spyOn(Logger.prototype, 'error');

    await service.searchBySpecies('Canis lupus familiaris');

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain('(HTTP 500)');
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('leak-me');
  });
});
