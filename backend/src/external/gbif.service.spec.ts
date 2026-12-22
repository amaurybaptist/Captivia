import { NotFoundException } from '@nestjs/common';
import { GbifService } from './gbif.service';

const BASE = 'https://api.gbif.org/v1';

describe('GbifService', () => {
  let service: GbifService;
  let http: { get: jest.Mock; circuitState: jest.Mock };

  beforeEach(() => {
    http = {
      get: jest.fn(),
      circuitState: jest.fn().mockReturnValue('closed'),
    };
    service = new GbifService(http as never);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('searchSpecies', () => {
    it('interroge GBIF via le client partagé (fournisseur « gbif »)', async () => {
      const data = {
        results: [{ key: 1, canonicalName: 'Boa constrictor' }],
        total: 1,
      };
      http.get.mockResolvedValue({ data });

      const result = await service.searchSpecies('boa', 20, 0);

      expect(result).toEqual(data);
      expect(http.get).toHaveBeenCalledWith('gbif', `${BASE}/species/search`, {
        params: {
          q: 'boa',
          limit: 20,
          offset: 0,
          rank: 'SPECIES',
          highertaxonRank: 'SPECIES',
          // Règne Animalia uniquement (repli GBIF : jamais de plante).
          highertaxonKey: 1,
        },
      });
    });

    it('matchSpecies : /species/match dans le règne Animalia (M11)', async () => {
      http.get.mockResolvedValue({ data: { usageKey: 2435035 } });

      await service.matchSpecies('Felis catus');

      expect(http.get).toHaveBeenCalledWith('gbif', `${BASE}/species/match`, {
        params: { name: 'Felis catus', kingdom: 'Animalia' },
      });
    });

    it('propage les erreurs (le repli est décidé par SpeciesService)', async () => {
      http.get.mockRejectedValue(new Error('boom'));
      await expect(service.searchSpecies('boa')).rejects.toThrow('boom');
    });
  });

  describe('getSpecies', () => {
    it('renvoie la fiche taxonomique', async () => {
      const data = { key: 1, canonicalName: 'Boa constrictor' };
      http.get.mockResolvedValue({ data });

      await expect(service.getSpecies('1')).resolves.toEqual(data);
      expect(http.get).toHaveBeenCalledWith('gbif', `${BASE}/species/1`);
    });

    it('propage un 404 du fournisseur', async () => {
      http.get.mockRejectedValue(
        Object.assign(new Error('Request failed with status code 404'), {
          response: { status: 404 },
        }),
      );
      await expect(service.getSpecies('999999')).rejects.toMatchObject({
        response: { status: 404 },
      });
    });

    it.each(['abc', '../etc', '0', '-1', '1/../../x', '1;DROP', ''])(
      'refuse la clé %p sans appel réseau (404)',
      async (key) => {
        await expect(service.getSpecies(key)).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expect(http.get).not.toHaveBeenCalled();
      },
    );
  });

  describe('sous-ressources', () => {
    it('getVernacularNames renvoie la liste (vide si absente)', async () => {
      http.get.mockResolvedValueOnce({
        data: { results: [{ language: 'fra', vernacularName: 'Boa' }] },
      });
      await expect(service.getVernacularNames('1')).resolves.toEqual([
        { language: 'fra', vernacularName: 'Boa' },
      ]);
      expect(http.get).toHaveBeenCalledWith(
        'gbif',
        `${BASE}/species/1/vernacularNames`,
      );

      http.get.mockResolvedValueOnce({ data: {} });
      await expect(service.getVernacularNames('1')).resolves.toEqual([]);
    });

    it('getMedia renvoie results', async () => {
      http.get.mockResolvedValue({ data: { results: [{ x: 1 }] } });
      await expect(service.getMedia('1')).resolves.toEqual([{ x: 1 }]);
    });
  });
});
