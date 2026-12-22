'use client';

import { useTranslations } from 'next-intl';

/** Œuvre du domaine public (« Domaine public », « PDM 1.0 ») : un statut à traduire, pas un nom de licence. */
export const isPublicDomain = (license: string) => /domaine public|public domain|\bpdm\b/i.test(license);

/** Ni droits réservés ni attribution exigée : « © » y serait faux. */
export const isCopyrighted = (license: string) => !isPublicDomain(license) && !/\bcc0\b/i.test(license);

/** Licence d'une photo ou d'un texte, dans la langue de l'app quand elle a une traduction. */
export function LicenseLabel({ license }: { license: string }) {
  const t = useTranslations('attribution');
  return <>{isPublicDomain(license) ? t('publicDomain') : license}</>;
}

export default LicenseLabel;
