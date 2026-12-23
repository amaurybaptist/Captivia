#!/usr/bin/env node
/**
 * Identité de l'éditeur : dit ce qui manque avant l'ouverture. Lit les variables d'environnement,
 * comme le build : `npm run legal:check`, ou `netlify env:exec -- npm run legal:check` pour
 * contrôler les valeurs de Netlify. N'est pas lancé par le build, qui ne doit jamais en dépendre.
 */
const REQUIRED = {
  NEXT_PUBLIC_LEGAL_COMPANY_NAME: 'dénomination sociale, ou nom et prénom',
  NEXT_PUBLIC_LEGAL_FORM: 'forme juridique et capital social',
  NEXT_PUBLIC_LEGAL_SIREN: 'numéro SIREN',
  NEXT_PUBLIC_LEGAL_ADDRESS: 'adresse du siège',
  NEXT_PUBLIC_LEGAL_PHONE: 'téléphone',
  NEXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR: 'directeur ou directrice de la publication',
  NEXT_PUBLIC_LEGAL_CONTACT_EMAIL: 'adresse e-mail de contact',
  NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER: "prestataire d'envoi des e-mails",
  NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER_LOCATION: 'lieu de traitement des e-mails',
};

const value = (name) => (process.env[name] ?? '').trim();
const problems = Object.entries(REQUIRED)
  .filter(([name]) => !value(name))
  .map(([name, label]) => `${name} : ${label}`);

const email = value('NEXT_PUBLIC_LEGAL_CONTACT_EMAIL');
if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  problems.push("NEXT_PUBLIC_LEGAL_CONTACT_EMAIL : ce n'est pas une adresse e-mail");
}
if (value('NEXT_PUBLIC_LEGAL_REVIEWED') !== 'true') {
  problems.push('NEXT_PUBLIC_LEGAL_REVIEWED : à passer à « true » après relecture par un professionnel du droit');
}

if (!value('NEXT_PUBLIC_LEGAL_VAT_NUMBER')) {
  console.log('Facultatif, absent : NEXT_PUBLIC_LEGAL_VAT_NUMBER (la ligne TVA est masquée).');
}
if (problems.length > 0) {
  console.error(`Informations légales incomplètes :\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('Informations légales complètes.');
