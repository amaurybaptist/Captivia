import type { Metadata } from 'next';
import { VisitForm } from '@/components/vaccination-visit/VisitForm';

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function VaccinationPage() { return <VisitForm />; }
