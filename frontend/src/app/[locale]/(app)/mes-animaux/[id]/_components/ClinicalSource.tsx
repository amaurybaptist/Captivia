import { useTranslations } from 'next-intl';
import type { ClinicalProvenance } from '@/lib/api';

export default function ClinicalSource({ record }: { record: ClinicalProvenance }) {
  const t = useTranslations('vaccinationVisit');
  if (!record.visitSubmittedAt) return null;
  return <span className="block text-meta font-medium text-ink-2">
    {t(record.professionalVerifiedAt ? 'verified' : 'fromVisit')}
    {record.professionalName ? ` · ${record.professionalName}` : ''}
    {record.professionalVerifiedAt && record.professionalNumber ? ` · ${record.professionalCountry ?? ''} ${record.professionalNumber}` : ''}
  </span>;
}
