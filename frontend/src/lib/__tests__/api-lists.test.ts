import { api, ApiError } from '../api';

const fetchMock = () => global.fetch as jest.Mock;
const json = (status: number, body: unknown) => ({ ok: status < 400, status, statusText: '', json: async () => body }) as unknown as Response;
const page = (from: number, size: number) => Array.from({ length: size }, (_, i) => ({ id: `m${from + i}`, measuredAt: '2026-10-02' }));

/** Listes du carnet : complètes (CARNET-08) et porteuses du vrai motif d'échec (CARNET-06). */
describe('listes du carnet', () => {
  beforeEach(() => fetchMock().mockReset());

  it('une page incomplète suffit : un seul appel, sans paramètre', async () => {
    fetchMock().mockResolvedValue(json(200, page(0, 12)));
    await expect(api.getMeasurements('a1', 'tok')).resolves.toHaveLength(12);
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    expect(String(fetchMock().mock.calls[0][0])).toMatch(/\/users\/me\/animals\/a1\/measurements$/);
  });

  it('au-delà de 100 entrées, demande les pages suivantes', async () => {
    fetchMock()
      .mockResolvedValueOnce(json(200, page(0, 100)))
      .mockResolvedValueOnce(json(200, page(100, 100)))
      .mockResolvedValueOnce(json(200, page(200, 7)));
    const list = await api.getMeasurements('a1', 'tok');
    expect(new Set(list.map((m) => m.id)).size).toBe(207);
    expect(String(fetchMock().mock.calls[1][0])).toMatch(/\?limit=100&offset=100$/);
    expect(String(fetchMock().mock.calls[2][0])).toMatch(/\?limit=100&offset=200$/);
  });

  it('une API qui ignore la page demandée ne boucle pas', async () => {
    fetchMock().mockResolvedValue(json(200, page(0, 100)));
    await expect(api.getVaccinations('a1', 'tok')).resolves.toHaveLength(100);
    expect(fetchMock()).toHaveBeenCalledTimes(2);
  });

  it('une page suivante en échec fait échouer la liste', async () => {
    fetchMock().mockResolvedValueOnce(json(200, page(0, 100))).mockResolvedValueOnce(json(500, { message: 'boom' }));
    await expect(api.getMedications('a1', 'tok')).rejects.toMatchObject({ status: 500 });
  });

  it.each(['getMedications', 'getVetAppointments', 'getMeasurements', 'getVaccinations', 'getBreedingRecords'] as const)(
    '%s : un refus garde son statut et son code',
    async (method) => {
      fetchMock().mockResolvedValue(json(403, { message: 'Premium', code: 'PREMIUM_REQUIRED' }));
      const error = await api[method]('a1', 'tok').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 403, code: 'PREMIUM_REQUIRED' });
    },
  );

  it('les animaux archivés ne sortent que de getAllAnimals', async () => {
    fetchMock().mockResolvedValue(json(200, [{ id: 'a1', name: 'Kaa' }, { id: 'a2', name: 'Nala', archivedAt: '2026-01-02T10:00:00.000Z' }]));
    await expect(api.getMyAnimals('tok')).resolves.toEqual([expect.objectContaining({ id: 'a1' })]);
    await expect(api.getAllAnimals('tok')).resolves.toHaveLength(2);
  });
});
