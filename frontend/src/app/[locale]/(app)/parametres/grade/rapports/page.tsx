import { ClientRedirect } from '@/components/ClientRedirect';

/** Les soins du jour se cochent sur « Aujourd'hui » ; les points tiennent sur la page Grade. */
export default function GradeReportsRedirect() {
  return <ClientRedirect href="/parametres/grade" />;
}
