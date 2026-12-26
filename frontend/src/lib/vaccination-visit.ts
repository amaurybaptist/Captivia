import { request, type Vaccination, type Medication, type AnimalMeasurement } from './api';
import { API_URL } from './config';

const owner = (animalId: string) => `${API_URL}/users/me/animals/${encodeURIComponent(animalId)}/vaccination-visit`;
const publicUrl = `${API_URL}/public/vaccination-visit`;
const json = (body: unknown, token?: string) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

export function createVaccinationVisit(animalId: string, token: string, locale: string) {
  return request<{ url: string; expiresAt: string }>(owner(animalId), json({ locale }, token));
}

export function revokeVaccinationVisit(animalId: string, token: string) {
  return request(owner(animalId), { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
}

export function viewVaccinationVisit(token: string) {
  return request<{ name: string; expiresAt: string }>(`${publicUrl}/view`, json({ token }), { quiet: true });
}

export function submitVaccinationVisit(token: string, values: Omit<Vaccination, 'id'> & { professionalCode?: string }) {
  return request<{ saved: boolean; verified: boolean }>(`${publicUrl}/submit`, json({ ...values, token }), { quiet: true });
}

export interface ClinicalVisitInput {
  date: string;
  reason: string;
  notes?: string;
  vetName?: string;
  professionalCode?: string;
  vaccination?: Omit<Vaccination, 'id'>;
  measurement?: Omit<AnimalMeasurement, 'id'>;
  medications?: Omit<Medication, 'id' | 'active'>[];
  records?: { type: string; title: string; date: string; notes?: string }[];
  followUp?: string;
}
export function submitClinicalVisit(token: string, values: ClinicalVisitInput) {
  return request<{ saved: boolean; verified: boolean }>(`${publicUrl}/submit-care`, json({ ...values, token }), { quiet: true });
}

export function requestProfessionalCode(token: string, email: string, locale: string) {
  return request<{ requested: boolean }>(`${publicUrl}/professional-code`, json({ token, email, locale }), { quiet: true });
}

export type LabelReading = { batch: string | null; barcode: string | null };
export function readVisitLabel(token: string, photo: string) {
  return request<LabelReading>(`${publicUrl}/label`, json({ token, photo }), { quiet: true });
}
export function readOwnerLabel(animalId: string, token: string, photo: string) {
  return request<LabelReading>(`${owner(animalId)}/label`, json({ photo }, token), { quiet: true });
}

export interface VerifiedVeterinarian {
  id: string; email: string; fullName: string; country: string; registrationNumber: string;
  registryReference: string; verifiedAt: string; expiresAt: string; revokedAt: string | null;
}
export function listVerifiedVeterinarians(token: string) {
  return request<VerifiedVeterinarian[]>(`${API_URL}/admin/veterinarians`, { headers: { Authorization: `Bearer ${token}` } });
}
export function approveVeterinarian(token: string, values: { email: string; fullName: string; registrationNumber: string; registryReference: string; personallyChecked: boolean }) {
  return request<VerifiedVeterinarian>(`${API_URL}/admin/veterinarians`, json({ ...values, country: 'BE' }, token));
}
export function revokeVeterinarian(token: string, id: string) {
  return request(`${API_URL}/admin/veterinarians/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
}

export function visitToken(hash: string): string | null {
  const match = /^#([a-f0-9]{64})$/.exec(hash);
  return match?.[1] ?? null;
}

/** GS1: le lot (10) est variable. Ne jamais confondre un EAN/GTIN avec un lot. */
export function barcodeBatch(value: string): string | null {
  const human = /\(10\)([^()]{1,20})(?:\(|$)/.exec(value)?.[1];
  if (human) return human;
  // GS1 DataMatrix : GTIN (01), date d'expiration (17), puis lot (10).
  // Le lot doit se terminer par un séparateur FNC1 ou par la fin du code.
  const raw = value.replace(/^\]d2/, '');
  return /^01\d{14}(?:17\d{6})?10([^\x1d]{1,20})(?:\x1d|$)/.exec(raw)?.[1] ?? null;
}

type Detector = new () => { detect(source: ImageBitmap): Promise<{ rawValue: string }[]> };
export async function readVaccineLabel(file: Blob) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Image too large');
  const bitmap = await createImageBitmap(file);
  try {
    let barcode = '';
    const detector = (window as unknown as { BarcodeDetector?: Detector }).BarcodeDetector;
    if (detector) {
      try {
        const results = await new detector().detect(bitmap);
        if (results.length === 1) barcode = results[0].rawValue;
      } catch {
        // La photo reste exploitable, même si le navigateur ne sait pas lire le code.
      }
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image unavailable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let labelPhoto = canvas.toDataURL('image/jpeg', 0.8);
    for (let quality = 0.7; labelPhoto.length > 160000 && quality >= 0.2; quality -= 0.1) {
      labelPhoto = canvas.toDataURL('image/jpeg', quality);
    }
    if (labelPhoto.length > 160000) throw new Error('Image too large');
    return { labelPhoto, barcode: barcode.slice(0, 200), batch: barcodeBatch(barcode) };
  } finally {
    bitmap.close();
  }
}
