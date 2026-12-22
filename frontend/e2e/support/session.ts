import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** API réelle des parcours d'intégration : la même que celle du site testé (`NEXT_PUBLIC_API_URL`). */
const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3001';
/** Gecko léopard : présent dans le catalogue initial (`prisma db seed`). */
const SPECIES_ID = 5221172;

interface Session {
  accessToken: string;
  refreshToken: string;
  user: unknown;
}

/** Une session par processus de test : l'API limite les comptes créés et les connexions. */
let current: Promise<Session> | undefined;

/** `E2E_EMAIL` et `E2E_PASSWORD` pour un compte existant, sinon une session « sans compte ». */
async function openSession(request: APIRequestContext): Promise<Session> {
  const { E2E_EMAIL: email, E2E_PASSWORD: password } = process.env;
  const response = email && password
    ? await request.post(`${API_URL}/auth/login`, { data: { email, password } })
    : await request.post(`${API_URL}/auth/guest`, { data: {} });
  expect(response.status(), `session refusée par ${API_URL}`).toBeLessThan(300);
  return response.json();
}

/** Ouvre la fiche d'un animal du compte, créé s'il n'en a pas. */
export async function openAnimal(page: Page): Promise<void> {
  const session = await (current ??= openSession(page.request));
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const list = await page.request.get(`${API_URL}/users/me/animals`, { headers });
  expect(list.status(), 'liste des animaux').toBe(200);
  let animal = (await list.json()).find((entry: { archivedAt: string | null }) => !entry.archivedAt);
  if (!animal) {
    const created = await page.request.post(`${API_URL}/users/me/animals`, { headers, data: { name: 'Pixel', speciesId: SPECIES_ID } });
    expect(created.status(), 'création de l’animal').toBe(201);
    animal = await created.json();
  }

  await page.addInitScript((value) => {
    localStorage.setItem('token', value.accessToken);
    localStorage.setItem('refreshToken', value.refreshToken);
    localStorage.setItem('user', JSON.stringify(value.user));
  }, session);
  await page.goto(`/fr/mes-animaux/${animal.id}`);
  await expect(page.getByRole('heading', { level: 1, name: animal.name })).toBeVisible({ timeout: 20_000 });
}
