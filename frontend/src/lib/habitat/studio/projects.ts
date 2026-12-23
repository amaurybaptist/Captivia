/**
 * Projets d'habitat enregistrés dans le compte (Premium). La disposition courante de chacun reste sur
 * l'appareil, sans compte : voir `readDraft` / `writeDraft`.
 */
import { getApiBase, request } from '@/lib/api';
import { HABITAT_SPECIES_IDS } from './species';
import { parseSnapshot, type HabitatSnapshot } from './snapshot';

export interface HabitatProject {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  snapshot: HabitatSnapshot;
}

export function parseProject(input: unknown): HabitatProject | null {
  if (typeof input !== 'object' || input === null) return null;
  const { id, name, revision, updatedAt, snapshot } = input as Record<string, unknown>;
  const parsed = parseSnapshot(snapshot, HABITAT_SPECIES_IDS);
  if (!parsed || typeof id !== 'string' || typeof name !== 'string' || typeof updatedAt !== 'string' || typeof revision !== 'number') return null;
  return { id, name, revision, updatedAt, snapshot: parsed };
}

function call(path: string, token: string, method = 'GET', body?: unknown): Promise<unknown> {
  return request<unknown>(`${getApiBase()}/users/me/habitats${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

export const habitatProjects = {
  async list(token: string): Promise<HabitatProject[]> {
    const data = await call('', token);
    return Array.isArray(data) ? data.map(parseProject).filter((p): p is HabitatProject => p !== null) : [];
  },
  async create(token: string, name: string, snapshot: HabitatSnapshot) {
    return parseProject(await call('', token, 'POST', { name, snapshot }));
  },
  async update(token: string, project: Pick<HabitatProject, 'id' | 'revision'>, name: string, snapshot: HabitatSnapshot) {
    return parseProject(await call(`/${project.id}`, token, 'PATCH', { name, snapshot, revision: project.revision }));
  },
  async remove(token: string, project: Pick<HabitatProject, 'id' | 'revision'>) {
    await call(`/${project.id}?revision=${project.revision}`, token, 'DELETE');
  },
};

const DRAFT_KEY = 'captivia:habitat:draft:v3';

/** Dernière disposition ouverte sur cet appareil, ou `null` (première visite, stockage bloqué, données illisibles). */
export function readDraft(): HabitatSnapshot | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? parseSnapshot(JSON.parse(raw), HABITAT_SPECIES_IDS) : null;
  } catch {
    return null;
  }
}

export function writeDraft(snapshot: HabitatSnapshot): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}
