import { Test, TestingModule } from '@nestjs/testing';
import {
  isConsistentTaxon,
  isInGbifClass,
  isSameSpecies,
  SpeciesService,
} from './species.service';
import { SpeciesProfileService } from './species-profile.service';
import { HttpException, NotFoundException } from '@nestjs/common';
import { AxiosError } from 'axios';
import { ExternalUnavailableError } from '../external/http/external-errors';
import { CacheService } from '../cache/cache.service';
import { GbifService } from '../external/gbif.service';
import { SpeciesTransformerService } from '../transformers/species-transformer.service';
import {
  mockCacheService,
  mockGbifService,
  mockTransformerService,
  mockSpeciesProfileService,
} from '../../test/test-mocks';

function upstreamHttpError(status: number) {
  return new AxiosError(
    `Request failed with status code ${status}`,
    status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
    undefined,
    {},
    { status, data: {}, statusText: '', headers: {}, config: {} as never },
  );
}

describe('SpeciesService', () => {
  let service: SpeciesService;

  beforeEach(async () => {
    jest.clearAllMocks();
    // Isolation : ni cache frais ni cache périmé par défaut
    mockCacheService.get.mockReset().mockReturnValue(null);
    mockCacheService.getStale.mockReset().mockReturnValue(null);
    mockTransformerService.transformSearchResults.mockImplementation(
      (results: unknown[] | null | undefined) => ({
        results: results ?? [],
        total: results?.length ?? 0,
        source: 'gbif',
        cachedAt: new Date(),
      }),
    );
    mockTransformerService.transformSpecies.mockImplementation(
      (item: Record<string, unknown>) => ({
        ...item,
      }),
    );
    mockTransformerService.transformVernacularNames.mockImplementation(
      (arr: Array<{ language: string; name: string }> | null | undefined) => ({
        results: (arr ?? [])
          .filter((v) => v.language === 'french')
          .map((v) => v.name),
        source: 'gbif',
        cachedAt: new Date(),
      }),
    );
    mockTransformerService.transformMedia.mockImplementation(
      (arr: unknown[] | null | undefined) => arr ?? [],
    );
    // Catalogue vide par défaut ; détail sans profil local
    mockSpeciesProfileService.suggest.mockResolvedValue([]);
    mockSpeciesProfileService.namesFor.mockResolvedValue(new Map());
    mockSpeciesProfileService.searchFromProfile.mockResolvedValue({
      results: [],
      total: 0,
      source: 'profile',
    });
    mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
      profile: null,
      feeding: null,
      habitat: null,
      behavior: null,
    });
    // Pas de fiche locale pour les sous-ressources ; rapprochement par nom sans résultat.
    mockSpeciesProfileService.getScientificName.mockResolvedValue(null);
    mockGbifService.matchSpecies.mockResolvedValue({ matchType: 'NONE' });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SpeciesService,
        { provide: CacheService, useValue: mockCacheService },
        { provide: GbifService, useValue: mockGbifService },
        {
          provide: SpeciesTransformerService,
          useValue: mockTransformerService,
        },
        { provide: SpeciesProfileService, useValue: mockSpeciesProfileService },
      ],
    }).compile();
    service = module.get<SpeciesService>(SpeciesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('searchSpecies', () => {
    const gecko = {
      key: 5221172,
      canonicalName: 'Gecko léopard',
      scientificName: 'Eublepharis macularius',
      category: 'reptile',
    };

    it('renvoie les fiches du catalogue, sans interroger GBIF', async () => {
      mockSpeciesProfileService.searchFromProfile.mockResolvedValue({
        results: [gecko],
        total: 1,
        source: 'profile',
      });

      const result = await service.searchSpecies('gecko', 20, 0, {
        class: 'Reptilia',
      });

      expect(result).toEqual({
        results: [{ ...gecko, euInvasive: false }],
        total: 1,
        source: 'profile',
      });
      expect(mockSpeciesProfileService.searchFromProfile).toHaveBeenCalledWith(
        'gecko',
        20,
        0,
        { category: 'reptile', domesticationType: undefined },
      );
      expect(mockGbifService.searchSpecies).not.toHaveBeenCalled();
      expect(mockSpeciesProfileService.suggest).not.toHaveBeenCalled();
    });

    it('mot inconnu : liste vide et noms approchants, aucune espèce GBIF glissée dans la liste', async () => {
      mockSpeciesProfileService.suggest.mockResolvedValue([gecko]);

      const result = await service.searchSpecies('geko', 20, 0);

      expect(result.results).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.suggestions).toEqual([{ ...gecko, euInvasive: false }]);
      expect(mockGbifService.searchSpecies).not.toHaveBeenCalled();
    });

    it('source gbif : écarte les plantes, les rangs supérieurs et les autres classes', async () => {
      mockGbifService.searchSpecies.mockResolvedValue({
        results: [
          { key: 1, kingdom: 'Plantae', rank: 'SPECIES' },
          { key: 9, kingdom: 'Animalia', rank: 'FAMILY', class: 'Aves' },
          {
            key: 3,
            kingdom: 'Animalia',
            rank: 'SPECIES',
            class: 'Aves',
            scientificName: 'Gracula religiosa',
            vernacularNames: [
              { vernacularName: 'Mainate religieux', language: 'fra' },
            ],
          },
          {
            key: 4,
            kingdom: 'Animalia',
            rank: 'SPECIES',
            class: 'Mammalia',
            vernacularName: 'Mainate',
          },
          // Trouvée par GBIF dans une description, pas dans un nom.
          {
            key: 5,
            kingdom: 'Animalia',
            rank: 'SPECIES',
            class: 'Aves',
            scientificName: 'Sturnus vulgaris',
          },
        ],
      });

      const result = await service.searchSpecies(
        'mainate',
        20,
        0,
        { class: 'Aves' },
        'gbif',
      );

      expect(result.results.map((r) => r.key)).toEqual([3]);
      expect(result.source).toBe('gbif');
      expect(
        mockSpeciesProfileService.searchFromProfile,
      ).not.toHaveBeenCalled();
    });

    it('source gbif : signale aussi une espèce de la liste de l’Union', async () => {
      mockGbifService.searchSpecies.mockResolvedValue({
        results: [
          {
            key: 2434552,
            kingdom: 'Animalia',
            rank: 'SPECIES',
            canonicalName: 'Nyctereutes procyonoides',
            scientificName: 'Nyctereutes procyonoides (Gray, 1834)',
          },
        ],
      });
      const result = await service.searchSpecies(
        'nyctereutes procyonoides',
        20,
        0,
        {},
        'gbif',
      );
      expect(result.results[0]).toMatchObject({ euInvasive: true });
    });

    it('signale une espèce de la liste de l’Union (le seul statut affirmé sans relecture)', async () => {
      mockSpeciesProfileService.searchFromProfile.mockResolvedValue({
        results: [
          {
            ...gecko,
            key: 551789,
            scientificName: 'Trachemys scripta elegans',
          },
        ],
        total: 1,
        source: 'profile',
      });
      const result = await service.searchSpecies('tortue', 20, 0);
      expect(result.results[0]).toMatchObject({ euInvasive: true });
    });
  });

  describe('isInGbifClass', () => {
    it.each([
      [{ class: 'Squamata' }, 'Reptilia', true],
      [{ class: 'Testudines' }, 'Reptilia', true],
      [{ order: 'Squamata', phylum: 'Chordata' }, 'Reptilia', true],
      [{ class: 'Mammalia' }, 'Reptilia', false],
      [{ order: 'Cypriniformes', phylum: 'Chordata' }, 'Actinopterygii', true],
      [{ order: 'Squamata', phylum: 'Chordata' }, 'Actinopterygii', false],
      [{ order: 'Araneae', phylum: 'Arthropoda' }, 'Actinopterygii', false],
      [{ class: 'Arachnida' }, 'Arachnida', true],
      [{ class: 'Insecta' }, 'Arachnida', false],
    ])('%j dans %s : %s', (item, wanted, expected) => {
      expect(isInGbifClass(item, wanted)).toBe(expected);
    });
  });

  describe('getSpecies', () => {
    const mockProfile = {
      speciesId: 5221172,
      commonNameFr: 'Gecko léopard',
      scientificName: 'Eublepharis macularius',
    };

    it('should get species details by ID from the local profile', async () => {
      mockCacheService.get.mockReturnValue(null);
      mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
        profile: mockProfile,
        feeding: { food: 'insectes' },
        habitat: { setup: 'terrarium' },
        behavior: { activity: 'nocturne' },
      });
      mockGbifService.getSpecies.mockResolvedValue({
        key: 5221172,
        kingdom: 'Animalia',
        class: 'Reptilia',
        genus: 'Eublepharis',
        rank: 'SPECIES',
      });

      const result = await service.getSpecies('5221172');

      expect(result).toEqual({
        key: 5221172,
        name: 'Gecko léopard',
        names: {},
        canonicalName: 'Gecko léopard',
        scientificName: 'Eublepharis macularius',
        group: 'lizard',
        euInvasive: null,
        outsideCatalog: false,
        rank: 'SPECIES',
        kingdom: 'Animalia',
        phylum: '',
        class: 'Reptilia',
        order: '',
        family: '',
        genus: 'Eublepharis',
        status: 'UNKNOWN',
        vernacularNames: ['Gecko léopard'],
        iucnStatus: undefined,
        distributions: [],
        media: [],
        metrics: {},
        occurrenceCount: 0,
        source: 'profile',
        lastReviewedAt: null,
        profile: mockProfile,
        feeding: { food: 'insectes' },
        habitat: { setup: 'terrarium' },
        behavior: { activity: 'nocturne' },
        inheritedFrom: null,
        gbifKey: 5221172,
      });
      expect(mockGbifService.getSpecies).toHaveBeenCalledWith('5221172');
      expect(mockGbifService.matchSpecies).not.toHaveBeenCalled();
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'species:5221172:fr',
        expect.any(Object),
        86400,
      );
    });

    it('expose lastReviewedAt de la fiche (W5-04)', async () => {
      mockCacheService.get.mockReturnValue(null);
      const reviewed = new Date('2026-09-15T00:00:00.000Z');
      mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
        profile: { ...mockProfile, lastReviewedAt: reviewed },
        feeding: null,
        habitat: null,
        behavior: null,
      });
      mockGbifService.getSpecies.mockResolvedValue({
        key: 5221172,
        class: 'Reptilia',
        rank: 'SPECIES',
      });

      const result = await service.getSpecies('5221172');

      expect(result.lastReviewedAt).toEqual(reviewed);
    });

    it('should return cached species when available', async () => {
      const cachedSpecies = { key: 1, name: 'Cached' };
      mockCacheService.get.mockReturnValue(cachedSpecies);

      const result = await service.getSpecies('1');

      expect(result).toEqual(cachedSpecies);
      expect(mockGbifService.getSpecies).not.toHaveBeenCalled();
      expect(mockCacheService.get).toHaveBeenCalledWith('species:1:fr');
    });

    it('should throw NotFoundException when species not found', async () => {
      mockCacheService.get.mockReturnValue(null);
      mockGbifService.getSpecies.mockRejectedValue(
        new NotFoundException('Species not found'),
      );

      await expect(service.getSpecies('999999')).rejects.toThrow(
        'Species not found',
      );
    });

    it('should throw NotFoundException for non-numeric id', async () => {
      mockCacheService.get.mockReturnValue(null);

      await expect(service.getSpecies('abc')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getVernacularNames', () => {
    it('should get vernacular names from GBIF', async () => {
      const gbifNames = [
        { language: 'french', name: 'Boa constrictor' },
        { language: 'english', name: 'Boa Constrictor' },
      ];

      mockCacheService.get.mockReturnValue(null);
      mockGbifService.getVernacularNames.mockResolvedValue(gbifNames);

      const result = await service.getVernacularNames('1');

      expect(result).toEqual({
        results: ['Boa constrictor'],
        source: 'gbif',
      });
      expect(mockGbifService.getVernacularNames).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'vernacular:1',
        expect.any(Object),
        43200,
      );
    });

    it('should return cached vernacular names when available', async () => {
      const cachedResult = {
        results: ['Boa constrictor'],
        source: 'cache',
        cachedAt: new Date(),
      };

      mockCacheService.get.mockReturnValue(cachedResult);

      const result = await service.getVernacularNames('1');

      expect(result).toEqual({
        results: ['Boa constrictor'],
        source: 'cache',
      });
      expect(mockGbifService.getVernacularNames).not.toHaveBeenCalled();
    });
  });

  describe('getIucn', () => {
    it('should get IUCN status for species', async () => {
      const mockIucn = {
        iucnRedListCategory: 'LC',
      };

      mockGbifService.getIucn.mockResolvedValue(mockIucn);

      const result = await service.getIucn('1');

      expect(result).toEqual(mockIucn);
      expect(mockGbifService.getIucn).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'iucn:1',
        mockIucn,
        86400,
      );
    });
  });

  describe('getDistributions', () => {
    it('should get distribution data for species', async () => {
      const mockDistributions = [
        {
          country: 'France',
          countryCode: 'FR',
        },
      ];

      mockCacheService.get.mockReturnValue(null);
      mockGbifService.getDistributions.mockResolvedValue(mockDistributions);

      const result = await service.getDistributions('1');

      expect(result).toEqual(mockDistributions);
      expect(mockGbifService.getDistributions).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'distributions:1',
        mockDistributions,
        86400,
      );
    });

    it('should return cached distributions when available', async () => {
      const mockDistributions = [
        {
          country: 'France',
          countryCode: 'FR',
        },
      ];

      mockCacheService.get.mockReturnValue(mockDistributions);

      const result = await service.getDistributions('1');

      expect(result).toEqual(mockDistributions);
      expect(mockGbifService.getDistributions).not.toHaveBeenCalled();
    });
  });

  describe('getMedia', () => {
    it('should get media for species from GBIF', async () => {
      const mockMedia = [
        {
          type: 'photo',
          identifier: 'https://example.com/photo.jpg',
          title: 'Boa Constrictor',
        },
      ];

      mockCacheService.get.mockReturnValue(null);
      mockGbifService.getMedia.mockResolvedValue(mockMedia);

      const result = await service.getMedia('1');

      expect(result).toEqual({
        results: mockMedia,
        source: 'gbif',
      });
      expect(mockGbifService.getMedia).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'media:1',
        { results: mockMedia },
        3600,
      );
    });

    it('should return cached media when available', async () => {
      const mockMedia = [
        {
          type: 'photo',
          identifier: 'https://example.com/photo.jpg',
          title: 'Boa Constrictor',
        },
      ];
      const cachedResult = { results: mockMedia };

      mockCacheService.get.mockReturnValue(cachedResult);

      const result = await service.getMedia('1');

      expect(result).toEqual({
        results: mockMedia,
        source: 'cache',
      });
      expect(mockGbifService.getMedia).not.toHaveBeenCalled();
    });
  });

  describe('getMetrics', () => {
    it('should get metrics for species', async () => {
      const mockMetrics = {
        occurrences: 1000,
        observations: 500,
        lastUpdated: new Date('2026-01-31'),
      };

      mockCacheService.get.mockReturnValue(null);
      mockGbifService.getMetrics.mockResolvedValue(mockMetrics);

      const result = await service.getMetrics('1');

      expect(result).toEqual(mockMetrics);
      expect(mockGbifService.getMetrics).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'metrics:1',
        mockMetrics,
        604800,
      );
    });

    it('should return cached metrics when available', async () => {
      const mockMetrics = {
        occurrences: 1000,
        observations: 500,
        lastUpdated: new Date('2026-01-31'),
      };

      mockCacheService.get.mockReturnValue(mockMetrics);

      const result = await service.getMetrics('1');

      expect(result).toEqual(mockMetrics);
      expect(mockGbifService.getMetrics).not.toHaveBeenCalled();
    });
  });

  describe('countOccurrences', () => {
    it('should count occurrences for species', async () => {
      const mockCount = {
        count: 1000,
        limit: 20,
        offset: 0,
      };

      mockCacheService.get.mockReturnValue(null);
      mockGbifService.countOccurrences.mockResolvedValue(mockCount);

      const result = await service.countOccurrences('1');

      expect(result).toEqual(mockCount);
      expect(mockGbifService.countOccurrences).toHaveBeenCalledWith('1');
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'occurrences:1',
        mockCount,
        604800,
      );
    });

    it('should return cached count when available', async () => {
      const mockCount = {
        count: 1000,
        limit: 20,
        offset: 0,
      };

      mockCacheService.get.mockReturnValue(mockCount);

      const result = await service.countOccurrences('1');

      expect(result).toEqual(mockCount);
      expect(mockGbifService.countOccurrences).not.toHaveBeenCalled();
    });
  });

  describe('M11 — classification GBIF cohérente avec le nom scientifique local', () => {
    const chien = {
      speciesId: 5287871,
      commonNameFr: 'Chien',
      scientificName: 'Canis familiaris',
    };
    const puya = {
      key: 5287871,
      kingdom: 'Plantae',
      class: 'Liliopsida',
      family: 'Bromeliaceae',
      genus: 'Puya',
      canonicalName: 'Puya ferruginea',
      rank: 'SPECIES',
      iucnRedListCategory: 'VU',
    };
    const canisMatch = {
      usageKey: 6164210,
      canonicalName: 'Canis lupus familiaris',
      rank: 'SUBSPECIES',
      matchType: 'EXACT',
      kingdom: 'Animalia',
      phylum: 'Chordata',
      class: 'Mammalia',
      order: 'Carnivora',
      family: 'Canidae',
      genus: 'Canis',
    };

    beforeEach(() => {
      mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
        profile: chien,
        feeding: null,
        habitat: null,
        behavior: null,
      });
    });

    it('isConsistentTaxon : règne Animalia et même genre (synonymes tolérés)', () => {
      expect(isConsistentTaxon(puya, 'Canis familiaris')).toBe(false);
      expect(isConsistentTaxon(canisMatch, 'Canis familiaris')).toBe(true);
      expect(
        isConsistentTaxon(
          {
            kingdom: 'Animalia',
            genus: 'Pantherophis',
            canonicalName: 'Elaphe obsoleta',
          },
          'Elaphe obsoleta',
        ),
      ).toBe(true);
      expect(
        isConsistentTaxon(
          { kingdom: 'Animalia', genus: 'Pachydactylus' },
          'Eublepharis macularius',
        ),
      ).toBe(false);
    });

    it('isSameSpecies : même genre ne suffit pas, synonymes et hybrides tolérés', () => {
      const reticulated = {
        canonicalName: 'Python reticulatus',
        species: 'Malayopython reticulatus',
        accepted: 'Malayopython reticulatus (Schneider, 1801)',
      };
      expect(isSameSpecies(reticulated, 'Python regius')).toBe(false);
      expect(isSameSpecies(reticulated, 'Malayopython reticulatus')).toBe(true);
      expect(
        isSameSpecies(
          { canonicalName: 'Pelophylax esculentus' },
          'Pelophylax kl. esculentus',
        ),
      ).toBe(true);
    });

    it('« Python royal » : la clé du python réticulé est écartée au profit du nom', async () => {
      const python = {
        kingdom: 'Animalia',
        phylum: 'Chordata',
        class: 'Squamata',
        family: 'Pythonidae',
        rank: 'SPECIES',
      };
      mockGbifService.getSpecies.mockResolvedValue({
        ...python,
        key: 7587934,
        genus: 'Malayopython',
        canonicalName: 'Python reticulatus',
        species: 'Malayopython reticulatus',
      });
      mockGbifService.matchSpecies.mockResolvedValue({
        ...python,
        usageKey: 2465380,
        matchType: 'EXACT',
        genus: 'Python',
        canonicalName: 'Python regius',
      });
      mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
        profile: {
          speciesId: 7587934,
          commonNameFr: 'Python royal',
          scientificName: 'Python regius',
          category: 'reptile',
          subcategory: null,
          searchText: ' python royal ',
        },
      });

      const result = await service.getSpecies('7587934');

      expect(result).toMatchObject({
        key: 7587934,
        gbifKey: 2465380,
        genus: 'Python',
        group: 'snake',
      });
      // Index de recherche interne : jamais dans la réponse publique.
      expect(result.profile).not.toHaveProperty('searchText');
    });

    it('« Chien » : la plante de la clé locale est écartée, la classification vient du nom', async () => {
      mockGbifService.getSpecies.mockResolvedValue(puya);
      mockGbifService.matchSpecies.mockResolvedValue(canisMatch);

      const result = await service.getSpecies('5287871');

      expect(mockGbifService.matchSpecies).toHaveBeenCalledWith(
        'Canis familiaris',
      );
      expect(result).toMatchObject({
        key: 5287871,
        kingdom: 'Animalia',
        class: 'Mammalia',
        family: 'Canidae',
        genus: 'Canis',
        gbifKey: 6164210,
        iucnStatus: undefined,
      });
      expect(mockCacheService.set).toHaveBeenCalledWith(
        'gbif-taxon:5287871',
        { taxon: expect.objectContaining({ key: 6164210 }) },
        expect.any(Number),
      );
    });

    it('aucun taxon cohérent : aucune classification plutôt qu’une classification fausse', async () => {
      mockGbifService.getSpecies.mockResolvedValue(puya);
      mockGbifService.matchSpecies.mockResolvedValue({
        ...canisMatch,
        kingdom: 'Plantae',
      });

      const result = await service.getSpecies('5287871');

      expect(result).toMatchObject({
        kingdom: '',
        class: '',
        family: '',
        genus: '',
        gbifKey: null,
      });
    });

    it('race (identifiant artificiel) : pas d’appel par clé, rapprochement par nom', async () => {
      mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
        profile: {
          speciesId: 2000000110,
          commonNameFr: 'Persan',
          scientificName: 'Felis catus',
        },
        feeding: null,
        habitat: null,
        behavior: null,
      });
      mockGbifService.matchSpecies.mockResolvedValue({
        ...canisMatch,
        usageKey: 2435035,
        canonicalName: 'Felis catus',
        rank: 'SPECIES',
        family: 'Felidae',
        genus: 'Felis',
      });

      const result = await service.getSpecies('2000000110');

      expect(mockGbifService.getSpecies).not.toHaveBeenCalled();
      expect(result).toMatchObject({ family: 'Felidae', gbifKey: 2435035 });
    });

    it('sous-ressources (médias) : interrogées avec la clé résolue, jamais celle de la plante', async () => {
      mockSpeciesProfileService.getScientificName.mockResolvedValue(
        'Canis familiaris',
      );
      mockGbifService.getSpecies.mockResolvedValue(puya);
      mockGbifService.matchSpecies.mockResolvedValue(canisMatch);
      mockGbifService.getMedia.mockResolvedValue([]);

      await service.getMedia('5287871');

      expect(mockGbifService.getMedia).toHaveBeenCalledWith('6164210');
    });

    it('sous-ressources d’une fiche sans taxon cohérent : 404', async () => {
      mockSpeciesProfileService.getScientificName.mockResolvedValue(
        'Canis familiaris',
      );
      mockGbifService.getSpecies.mockResolvedValue(puya);

      await expect(service.getMedia('5287871')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockGbifService.getMedia).not.toHaveBeenCalled();
    });
  });

  describe('résilience GBIF (jamais de 500 sur une recherche, cache non pollué)', () => {
    const profile = {
      speciesId: 5221172,
      commonNameFr: 'Gecko léopard',
      scientificName: 'Eublepharis macularius',
    };

    describe('searchSpecies', () => {
      it('panne GBIF : réponse locale (vide) marquée degraded, SANS écriture en cache', async () => {
        mockGbifService.searchSpecies.mockRejectedValue(upstreamHttpError(503));

        const result = await service.searchSpecies('boa', 20, 0, {}, 'gbif');

        expect(result.results).toEqual([]);
        expect(result.degraded).toBe(true);
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('disjoncteur ouvert : même repli, sans appel réseau supplémentaire ni 500', async () => {
        mockGbifService.searchSpecies.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );

        await expect(
          service.searchSpecies('boa', 20, 0, {}, 'gbif'),
        ).resolves.toMatchObject({
          results: [],
          degraded: true,
        });
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('disjoncteur ouvert avec résultat périmé en cache : il est servi (stale: true)', async () => {
        const stale = { results: [{ key: 1 }], total: 1, source: 'gbif' };
        mockCacheService.getStale.mockReturnValue(stale);
        mockGbifService.searchSpecies.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );

        const result = await service.searchSpecies('boa', 20, 0, {}, 'gbif');

        expect(result).toEqual({ ...stale, stale: true });
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('réponse GBIF valide : mise en cache (1 h) ; un second appel est servi par le cache', async () => {
        mockGbifService.searchSpecies.mockResolvedValue({
          results: [{ key: 1 }],
          total: 1,
        });

        await service.searchSpecies('boa', 20, 0, {}, 'gbif');
        expect(mockCacheService.set).toHaveBeenCalledWith(
          expect.stringContaining('search:gbif:v3:boa'),
          expect.objectContaining({ source: 'gbif' }),
          3600,
        );

        const cached = { results: [{ key: 1 }], total: 1, source: 'gbif' };
        mockCacheService.get.mockReturnValue(cached);
        mockGbifService.searchSpecies.mockClear();
        await expect(
          service.searchSpecies('boa', 20, 0, {}, 'gbif'),
        ).resolves.toBe(cached);
        expect(mockGbifService.searchSpecies).not.toHaveBeenCalled();
      });
    });

    describe('getSpecies', () => {
      beforeEach(() => {
        mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
          profile,
          feeding: null,
          habitat: null,
          behavior: null,
        });
      });

      it('disjoncteur ouvert + profil local : fiche locale servie, degraded, NON mise en cache', async () => {
        mockGbifService.getSpecies.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );

        const result = await service.getSpecies('5221172');

        expect(result).toMatchObject({
          key: 5221172,
          source: 'profile',
          class: '',
          degraded: true,
        });
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('timeout / 5xx GBIF + profil local : même repli local', async () => {
        mockGbifService.getSpecies.mockRejectedValue(upstreamHttpError(500));

        await expect(service.getSpecies('5221172')).resolves.toMatchObject({
          source: 'profile',
          degraded: true,
        });
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('panne GBIF + fiche périmée en cache : la fiche complète périmée est servie', async () => {
        const stale = { key: 5221172, class: 'Reptilia', source: 'profile' };
        mockCacheService.getStale.mockReturnValue(stale);
        mockGbifService.getSpecies.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );

        await expect(service.getSpecies('5221172')).resolves.toEqual({
          ...stale,
          stale: true,
        });
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('404 GBIF (espèce inconnue de GBIF, ex. race) + profil local : fiche mise en cache normalement', async () => {
        mockGbifService.getSpecies.mockRejectedValue(upstreamHttpError(404));

        const result = await service.getSpecies('5221172');

        expect(result.degraded).toBeUndefined();
        expect(mockCacheService.set).toHaveBeenCalledWith(
          'species:5221172:fr',
          expect.any(Object),
          86400,
        );
      });

      it('panne GBIF SANS profil local : 503 explicite (on ne peut pas dire « introuvable »)', async () => {
        mockSpeciesProfileService.getBySpeciesId.mockResolvedValue({
          profile: null,
          feeding: null,
          habitat: null,
          behavior: null,
        });
        mockGbifService.getSpecies.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );

        const error = (await service
          .getSpecies('999')
          .catch((e: unknown) => e)) as HttpException;

        expect(error).toBeInstanceOf(HttpException);
        expect(error.getStatus()).toBe(503);
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });
    });

    describe('sous-ressources GBIF', () => {
      it('404 → NotFoundException', async () => {
        mockGbifService.getMedia.mockRejectedValue(upstreamHttpError(404));
        await expect(service.getMedia('1')).rejects.toBeInstanceOf(
          NotFoundException,
        );
      });

      it('panne sans cache → 503 (jamais 500) et rien en cache', async () => {
        mockGbifService.getDistributions.mockRejectedValue(
          upstreamHttpError(502),
        );

        const error = (await service
          .getDistributions('1')
          .catch((e: unknown) => e)) as HttpException;

        expect(error).toBeInstanceOf(HttpException);
        expect(error.getStatus()).toBe(503);
        expect(mockCacheService.set).not.toHaveBeenCalled();
      });

      it('disjoncteur ouvert + cache périmé → valeurs périmées servies', async () => {
        mockGbifService.getVernacularNames.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );
        mockCacheService.getStale.mockReturnValue({ results: ['Boa'] });

        await expect(service.getVernacularNames('1')).resolves.toEqual({
          results: ['Boa'],
          source: 'stale-cache',
        });

        mockGbifService.getMetrics.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );
        mockCacheService.getStale.mockReturnValue({ usage: 1 });
        await expect(service.getMetrics('1')).resolves.toEqual({ usage: 1 });

        mockGbifService.getIucn.mockRejectedValue(
          new ExternalUnavailableError('gbif'),
        );
        mockCacheService.getStale.mockReturnValue({
          iucnRedListCategory: 'LC',
        });
        await expect(service.getIucn('1')).resolves.toEqual({
          iucnRedListCategory: 'LC',
        });

        expect(mockCacheService.set).not.toHaveBeenCalled();
      });
    });
  });
});
