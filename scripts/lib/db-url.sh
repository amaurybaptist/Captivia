#!/bin/bash
#
# Fonctions partagées par backup-db.sh et restore-db.sh (à sourcer, pas à exécuter).
#
# Ne jamais afficher une URL de base de données : elle contient le mot de passe.

# strip_prisma_params URL
#   Écrit sur stdout l'URL sans les paramètres propres à Prisma (schema=public, pgbouncer=true…) :
#   libpq (pg_dump, pg_restore, psql) les refuse (« invalid URI query parameter »). Tous les
#   AUTRES paramètres sont conservés (sslmode=require et channel_binding=require sont exigés par
#   Neon).
strip_prisma_params() {
  local url="$1"
  case "$url" in
    *\?*) ;;
    *)
      printf '%s' "$url"
      return 0
      ;;
  esac

  local base="${url%%\?*}"
  local rest="${url#*\?}"
  local kept="" param=""
  while [ -n "$rest" ]; do
    case "$rest" in
      *\&*)
        param="${rest%%\&*}"
        rest="${rest#*\&}"
        ;;
      *)
        param="$rest"
        rest=""
        ;;
    esac
    case "$param" in
      schema=* | pgbouncer=* | connection_limit=* | pool_timeout=* | socket_timeout=* | statement_cache_size=* | sslaccept=* | sslidentity=* | "") ;;
      *) kept="${kept:+$kept&}$param" ;;
    esac
  done

  if [ -n "$kept" ]; then
    printf '%s?%s' "$base" "$kept"
  else
    printf '%s' "$base"
  fi
}

# url_decode TEXTE
#   Décode les séquences %XX (mot de passe encodé dans une URL). Les « \ » littéraux sont
#   protégés avant l'interprétation de printf '%b'.
url_decode() {
  local s="${1//\\/\\\\}"
  printf '%b' "${s//%/\\x}"
}

# db_url_password URL
#   Écrit sur stdout le mot de passe (décodé) contenu dans l'URL, ou rien s'il n'y en a pas.
#   À passer à libpq via PGPASSWORD : un mot de passe en argument de commande (--dbname=URL)
#   est lisible par tous les utilisateurs de la machine (ps, /proc/<pid>/cmdline).
db_url_password() {
  case "$1" in
    *://*) ;;
    *) return 0 ;;
  esac
  local rest="${1#*://}"
  local authority="${rest%%[/?]*}"
  case "$authority" in
    *@*) ;;
    *) return 0 ;;
  esac
  local userinfo="${authority%@*}"
  case "$userinfo" in
    *:*) url_decode "${userinfo#*:}" ;;
  esac
}

# strip_url_password URL
#   Écrit sur stdout l'URL sans le mot de passe (utilisateur, hôte, base et paramètres conservés).
strip_url_password() {
  local url="$1"
  case "$url" in
    *://*) ;;
    *)
      printf '%s' "$url"
      return 0
      ;;
  esac
  local scheme="${url%%://*}"
  local rest="${url#*://}"
  local authority="${rest%%[/?]*}"
  local tail="${rest:${#authority}}"
  case "$authority" in
    *@*)
      local userinfo="${authority%@*}"
      local hostport="${authority##*@}"
      authority="${userinfo%%:*}@${hostport}"
      ;;
  esac
  printf '%s://%s%s' "$scheme" "$authority" "$tail"
}

# refuse_pooled_url URL
#   Sort en erreur (sans afficher l'URL) si l'hôte est un pooler Neon (« -pooler ») :
#   pg_dump / pg_restore exigent l'URL DIRECTE (PgBouncer en mode transaction ne convient pas).
refuse_pooled_url() {
  case "$1" in
    *-pooler*)
      echo "❌ Erreur : DATABASE_URL pointe vers le pooler Neon (hôte « -pooler »). Utiliser l'URL DIRECTE (sans -pooler)." >&2
      return 1
      ;;
  esac
  return 0
}

# db_target_label URL
#   Écrit « hôte / base » (sans identifiants ni paramètres) pour permettre à l'opérateur de
#   vérifier la cible avant une opération destructive, sans jamais afficher le mot de passe.
db_target_label() {
  local rest="${1#*://}"
  local authority="${rest%%/*}"
  local host="${authority##*@}"
  host="${host%%:*}"
  local db=""
  case "$rest" in
    */*)
      db="${rest#*/}"
      db="${db%%\?*}"
      ;;
  esac
  printf '%s / %s' "$host" "${db:-?}"
}
