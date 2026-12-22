#!/bin/bash
#
# Lit le secret NEON_DATABASE_URL_DIRECT et prépare NEON_URL pour les étapes suivantes.
#
# Usage : NEON_SECRET="$SECRET" bash scripts/ci/neon-url.sh "<conséquence si le secret manque>"
#
# Échoue (exit 1) si le secret manque ou n'est pas une URL PostgreSQL. Rien de l'URL n'est
# affiché : les journaux du dépôt sont publics.

set -euo pipefail

CONSEQUENCE="${1:?conséquence attendue}"
RAW="${NEON_SECRET:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=../lib/db-url.sh source-path=SCRIPTDIR
source "$SCRIPT_DIR/../lib/db-url.sh"

if [ -z "$RAW" ]; then
  echo "::error title=Secret NEON_DATABASE_URL_DIRECT absent::${CONSEQUENCE}. Créer le secret dans Settings → Environments → production (docs/DEPLOY.md § 3.2), puis relancer ce job."
  exit 1
fi

# Copier-coller depuis la console Neon : espaces, retours à la ligne, « psql », guillemets.
url="$(printf '%s' "$RAW" | tr -d '\r\n' | sed -E "s/^[[:space:]]+|[[:space:]]+$//g; s/^psql[[:space:]]+//; s/^['\"]+|['\"]+$//g")"
echo "::add-mask::$url"

case "$url" in
  postgresql://* | postgres://*) ;;
  *)
    echo "::error title=NEON_DATABASE_URL_DIRECT invalide::La valeur doit commencer par postgresql:// (longueur lue : ${#url} caractères). Dans Neon → Connect, copier la chaîne de connexion seule, sans la commande psql ni guillemets."
    exit 1
    ;;
esac

# Un message d'erreur de psql ou de Prisma cite l'hôte et l'utilisateur, pas l'URL entière.
password="$(db_url_password "$url")"
if [ -n "$password" ]; then echo "::add-mask::$password"; fi
label="$(db_target_label "$url")"
echo "::add-mask::${label%% / *}"

case "$url" in
  *-pooler.*)
    echo "::warning title=URL poolée::NEON_DATABASE_URL_DIRECT pointe vers l'hôte « -pooler ». Utiliser l'URL directe (Connection pooling désactivé) : les migrations et les sauvegardes en ont besoin."
    ;;
esac

echo "NEON_URL=$url" >> "${GITHUB_ENV:?GITHUB_ENV attendu (GitHub Actions)}"
echo "Secret NEON_DATABASE_URL_DIRECT lu."
