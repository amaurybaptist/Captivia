#!/bin/bash
#
# Restaure un dump dans une base jetable et vérifie qu'il est exploitable.
#
# Usage : RESTORE_URL=postgresql://… bash scripts/ci/test-restore.sh chemin/vers/captivia-….dump
#
# N'affiche que OK ou KO : une erreur de pg_restore peut citer une ligne de la base, et les
# journaux du dépôt sont publics. Pour le détail, rejouer scripts/restore-db.sh sur son poste.

set -euo pipefail
umask 077

DUMP="${1:?dump attendu}"
: "${RESTORE_URL:?RESTORE_URL attendue (base jetable)}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

fail() {
  echo "::error title=Sauvegarde inexploitable::$1"
  exit 1
}

echo oui | DATABASE_URL="$RESTORE_URL" bash "$SCRIPT_DIR/../restore-db.sh" "$DUMP" >/dev/null 2>&1 \
  || fail "La restauration de contrôle a échoué. Rejouer scripts/restore-db.sh sur une base jetable pour voir l'erreur."

# Comptes, animaux et historique des migrations : sans eux, le dump ne permet pas de repartir.
ok="$(psql "$RESTORE_URL" -XtAc "
  SELECT to_regclass('public.\"User\"') IS NOT NULL
     AND to_regclass('public.\"Animal\"') IS NOT NULL
     AND to_regclass('public._prisma_migrations') IS NOT NULL" 2>/dev/null)" || ok=""
[ "$ok" = t ] || fail "La base restaurée ne contient pas les tables attendues."
applied="$(psql "$RESTORE_URL" -XtAc 'SELECT count(*) > 0 FROM _prisma_migrations WHERE finished_at IS NOT NULL' 2>/dev/null)" || applied=""
[ "$applied" = t ] || fail "La base restaurée ne contient aucune migration appliquée."

echo "Restauration de contrôle : OK"
