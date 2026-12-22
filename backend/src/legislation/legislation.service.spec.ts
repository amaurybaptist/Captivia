import { Test, TestingModule } from '@nestjs/testing';
import { LegislationService } from './legislation.service';
import { PrismaService } from '../prisma/prisma.service';
import { SpeciesPlusService } from './services/speciesplus.service';

describe('LegislationService', () => {
  let service: LegislationService;

  const mockLegislation = {
    id: 'leg-id-123',
    speciesId: 123,
    country: 'FR',
    status: 'allowed',
    details: { notes: 'Allowed with permit' },
    sources: ['http://example.com'],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrismaService = {
    speciesLegislation: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    speciesProfile: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  const mockSpeciesPlusService = {
    isConfigured: jest.fn(),
    searchByScientificName: jest.fn(),
    getCitesLegislation: jest.fn(),
    getEULegislation: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LegislationService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
        {
          provide: SpeciesPlusService,
          useValue: mockSpeciesPlusService,
        },
      ],
    }).compile();

    service = module.get<LegislationService>(LegislationService);

    jest.clearAllMocks();
    // Par défaut : Species+ non configuré (pas de jeton)
    mockSpeciesPlusService.isConfigured.mockReturnValue(false);
    mockPrismaService.speciesProfile.findUnique.mockResolvedValue(null);
    mockPrismaService.speciesLegislation.findMany.mockResolvedValue([]);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getSpeciesLegislation', () => {
    const hidden = {
      country: 'FR',
      needsReview: true,
      status: null,
      details: null,
      sources: mockLegislation.sources,
    };

    it('statut non relu : jamais donné, la ligne dit qu’elle reste à relire', async () => {
      mockPrismaService.speciesLegislation.findMany.mockResolvedValue([
        mockLegislation,
      ]);

      const result = await service.getSpeciesLegislation(123, 'fr');

      expect(result).toEqual({
        speciesId: 123,
        country: 'FR',
        editorial: [hidden],
        inheritedFrom: null,
        euInvasive: null,
        speciesPlus: { status: 'disabled', cites: null, eu: null },
        disclaimer: expect.any(String),
      });
      expect(
        mockPrismaService.speciesLegislation.findMany,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            speciesId: 123,
            OR: [{ country: 'FR' }, { country: { startsWith: 'FR-' } }],
          },
        }),
      );
    });

    it.each([
      ['page officielle', 'https://www.legifrance.gouv.fr/loda/id/X', false],
      ['nom de domaine seul', 'https://www.legifrance.gouv.fr/', true],
      ['encyclopédie', 'https://fr.wikipedia.org/wiki/Furet', true],
    ])(
      'relu par une personne, source « %s » : à relire = %s',
      async (_label, source, needsReview) => {
        mockPrismaService.speciesLegislation.findMany.mockResolvedValue([
          {
            ...mockLegislation,
            details: { needsReview: false },
            sources: [source],
          },
        ]);
        const { editorial } = await service.getSpeciesLegislation(123);
        expect(editorial[0].needsReview).toBe(needsReview);
        expect(editorial[0].status).toBe(needsReview ? null : 'allowed');
      },
    );

    it('race : reprend la réglementation de son espèce et dit laquelle', async () => {
      mockPrismaService.speciesLegislation.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([mockLegislation]);
      mockPrismaService.speciesProfile.findUnique.mockResolvedValue({
        scientificName: 'Canis lupus familiaris',
      });
      mockPrismaService.speciesProfile.findFirst.mockResolvedValue({
        speciesId: 5287871,
        commonNameFr: 'Chien',
        scientificName: 'Canis familiaris',
      });
      const result = await service.getSpeciesLegislation(2000000001);
      expect(result.editorial).toEqual([hidden]);
      expect(result.inheritedFrom?.speciesId).toBe(5287871);
    });

    const cited = {
      needsReview: true,
      regime: 'free_up_to',
      freeUpTo: 10,
      citations: [
        {
          article: 'annexe 2',
          quote: 'De 1 à 10',
          lang: 'fr',
          text: {
            title: 'Arrêté du 8 octobre 2018',
            url: 'https://www.legifrance.gouv.fr/loda/id/JORFTEXT1',
            version: '2025-09-05',
          },
        },
      ],
    };

    it('texte cité mais non relu : le détail est publié, à confirmer, sans statut', async () => {
      mockPrismaService.speciesLegislation.findMany.mockResolvedValue([
        { ...mockLegislation, details: cited },
      ]);
      const { editorial } = await service.getSpeciesLegislation(123);
      expect(editorial[0]).toMatchObject({
        needsReview: true,
        status: null,
        details: cited,
      });
    });

    it('race nommée par un texte : la règle de la race s’ajoute à celle de l’espèce', async () => {
      const breedRule = { rule: 'prohibited', citations: cited.citations };
      mockPrismaService.speciesLegislation.findMany
        .mockResolvedValueOnce([
          {
            ...mockLegislation,
            country: 'GB',
            details: { needsReview: true, citations: [], breedRule },
          },
        ])
        .mockResolvedValueOnce([
          { ...mockLegislation, country: 'FR', details: cited },
          { ...mockLegislation, country: 'GB', details: cited },
        ]);
      mockPrismaService.speciesProfile.findUnique.mockResolvedValue({
        scientificName: 'Canis lupus familiaris',
      });
      mockPrismaService.speciesProfile.findFirst.mockResolvedValue({
        speciesId: 5287871,
        commonNameFr: 'Chien',
        scientificName: 'Canis familiaris',
      });
      const { editorial } = await service.getSpeciesLegislation(2000000105);
      expect(editorial.map((row) => row.country)).toEqual(['FR', 'GB']);
      expect(editorial[0].details).toEqual(cited);
      expect(editorial[1].details).toEqual({ ...cited, breedRule });
    });

    it('espèce de la liste de l’Union : la version et le lien du règlement', async () => {
      mockPrismaService.speciesProfile.findUnique.mockResolvedValue({
        scientificName: 'Trachemys scripta elegans',
      });
      const result = await service.getSpeciesLegislation(551789);
      expect(result.euInvasive?.url).toContain('eur-lex.europa.eu');
    });

    describe('Species+ configuré', () => {
      beforeEach(() => {
        mockSpeciesPlusService.isConfigured.mockReturnValue(true);
        mockPrismaService.speciesLegislation.findMany.mockResolvedValue([]);
      });

      it('renvoie les listes CITES / UE du taxon correspondant au nom scientifique', async () => {
        mockPrismaService.speciesProfile.findUnique.mockResolvedValue({
          scientificName: 'Boa constrictor',
        });
        mockSpeciesPlusService.searchByScientificName.mockResolvedValue([
          { id: 99, full_name: 'Boa constrictor imperator' },
          { id: 7, full_name: 'Boa constrictor' },
        ]);
        mockSpeciesPlusService.getCitesLegislation.mockResolvedValue([
          { appendix: 'II' },
        ]);
        mockSpeciesPlusService.getEULegislation.mockResolvedValue([
          { annex: 'B' },
        ]);

        const result = await service.getSpeciesLegislation(2448340);

        expect(mockSpeciesPlusService.getCitesLegislation).toHaveBeenCalledWith(
          7,
        );
        expect(result.speciesPlus).toEqual({
          status: 'ok',
          taxonId: 7,
          cites: [{ appendix: 'II' }],
          eu: [{ annex: 'B' }],
        });
      });

      it('pas de profil local : not_found, aucun appel Species+', async () => {
        const result = await service.getSpeciesLegislation(123);

        expect(result.speciesPlus).toEqual({
          status: 'not_found',
          cites: null,
          eu: null,
        });
        expect(
          mockSpeciesPlusService.searchByScientificName,
        ).not.toHaveBeenCalled();
      });

      it('Species+ en panne : fiche servie, statut unavailable (jamais de 500)', async () => {
        mockPrismaService.speciesProfile.findUnique.mockResolvedValue({
          scientificName: 'Boa constrictor',
        });
        mockSpeciesPlusService.searchByScientificName.mockRejectedValue(
          new Error('Species+ temporarily unavailable'),
        );

        const result = await service.getSpeciesLegislation(2448340);

        expect(result.speciesPlus).toEqual({
          status: 'unavailable',
          cites: null,
          eu: null,
        });
        expect(result.editorial).toEqual([]);
      });
    });
  });

  describe('createOrUpdateLegislation', () => {
    const details = { notes: 'Test details' };
    const sources = ['http://test.com'];

    it('should upsert legislation', async () => {
      mockPrismaService.speciesLegislation.upsert.mockResolvedValue(
        mockLegislation,
      );

      const result = await service.createOrUpdateLegislation(
        123,
        'fr',
        'allowed',
        details,
        sources,
      );

      expect(result).toEqual(mockLegislation);
      expect(mockPrismaService.speciesLegislation.upsert).toHaveBeenCalledWith({
        where: {
          speciesId_country: {
            speciesId: 123,
            country: 'FR',
          },
        },
        create: {
          speciesId: 123,
          country: 'FR',
          status: 'allowed',
          details,
          sources,
        },
        update: {
          status: 'allowed',
          details,
          sources,
        },
      });
    });

    it('should convert country to uppercase', async () => {
      mockPrismaService.speciesLegislation.upsert.mockResolvedValue(
        mockLegislation,
      );

      await service.createOrUpdateLegislation(
        123,
        'de',
        'prohibited',
        details,
        sources,
      );

      expect(mockPrismaService.speciesLegislation.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            speciesId_country: {
              speciesId: 123,
              country: 'DE',
            },
          },
        }),
      );
    });
  });

  describe('createOrUpdateLegislation — fiche inexistante (W1-09)', () => {
    it('convertit la violation de FK (P2003) en 404', async () => {
      mockPrismaService.speciesLegislation.upsert.mockRejectedValue(
        Object.assign(new Error('FK'), { code: 'P2003' }),
      );
      await expect(
        service.createOrUpdateLegislation(999, 'FR', 'allowed', {}, []),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('laisse passer les autres erreurs', async () => {
      mockPrismaService.speciesLegislation.upsert.mockRejectedValue(
        new Error('boom'),
      );
      await expect(
        service.createOrUpdateLegislation(1, 'FR', 'allowed', {}, []),
      ).rejects.toThrow('boom');
    });
  });

  describe('searchSpeciesPlus', () => {
    it('should search Species+ by scientific name', async () => {
      const mockResults = [{ id: 1, name: 'Boa constrictor' }];
      mockSpeciesPlusService.searchByScientificName.mockResolvedValue(
        mockResults,
      );

      const result = await service.searchSpeciesPlus('Boa constrictor');

      expect(result).toEqual(mockResults);
      expect(
        mockSpeciesPlusService.searchByScientificName,
      ).toHaveBeenCalledWith('Boa constrictor');
    });
  });

  describe('getCitesLegislation', () => {
    it('should get CITES legislation by taxon ID', async () => {
      const mockCites = { appendix: 'II', listing: 'active' };
      mockSpeciesPlusService.getCitesLegislation.mockResolvedValue(mockCites);

      const result = await service.getCitesLegislation(12345);

      expect(result).toEqual(mockCites);
      expect(mockSpeciesPlusService.getCitesLegislation).toHaveBeenCalledWith(
        12345,
      );
    });
  });

  describe('getEULegislation', () => {
    it('should get EU legislation by taxon ID', async () => {
      const mockEU = { annex: 'B', restrictions: [] };
      mockSpeciesPlusService.getEULegislation.mockResolvedValue(mockEU);

      const result = await service.getEULegislation(12345);

      expect(result).toEqual(mockEU);
      expect(mockSpeciesPlusService.getEULegislation).toHaveBeenCalledWith(
        12345,
      );
    });
  });
});
