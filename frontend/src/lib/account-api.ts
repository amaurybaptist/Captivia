/**
 * Appels API « compte » (RGPD) : export des données (art. 20) et suppression de compte (art. 17).
 */

import { authFetch } from './api';
import { API_URL } from './config';
import { localDayKey } from './dates';

export class AccountApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AccountApiError';
    this.status = status;
    if (code) this.code = code;
  }
}

async function toError(res: Response): Promise<AccountApiError> {
  let body: { message?: unknown; code?: unknown } = {};
  try {
    body = ((await res.json()) as typeof body | null) ?? {};
  } catch {
    // corps non JSON : message générique ci-dessous
  }
  const message = typeof body.message === 'string' ? body.message : `HTTP ${res.status}`;
  return new AccountApiError(message, res.status, typeof body.code === 'string' ? body.code : undefined);
}

/** Récupère l'export JSON complet des données de l'utilisateur. */
export async function exportMyData(
  token: string,
): Promise<{ blob: Blob; filename: string }> {
  let res: Response;
  try {
    // Export : un 401 est bien une session expirée → refresh puis rejeu (W1-01).
    res = await authFetch(`${API_URL}/users/me/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new AccountApiError('network', 0);
  }
  if (!res.ok) {
    throw await toError(res);
  }
  const blob = await res.blob();
  const date = localDayKey(new Date());
  return { blob, filename: `captivia-export-${date}.json` };
}

/** Déclenche le téléchargement d'un Blob dans le navigateur. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Supprime définitivement le compte (mot de passe re-vérifié côté serveur).
 * Lève AccountApiError (`INVALID_PASSWORD` = mot de passe refusé ; un 401 sans ce code est une
 * session expirée, renouvelée par `authFetch`).
 */
export async function deleteMyAccount(
  token: string,
  /** Absent pour un compte invité (aucun mot de passe : le jeton suffit). */
  password?: string,
): Promise<void> {
  let res: Response;
  try {
    res = await authFetch(`${API_URL}/users/me`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(password === undefined ? {} : { password }),
    });
  } catch {
    throw new AccountApiError('network', 0);
  }
  if (!res.ok) {
    throw await toError(res);
  }
}
