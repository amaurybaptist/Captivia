/**
 * Textes sourcés de la page (signes, délais, consignes par pays) : l'espace `dangersData` des messages,
 * lu par la page sur le serveur et passé en propriété. Il n'est pas envoyé avec chaque page de l'app.
 */
export interface DangerTexts {
  signs: Record<string, string>;
  delays: Record<string, string>;
  vets: Record<string, string>;
  services: Record<string, { note?: string; cost?: string }>;
}
