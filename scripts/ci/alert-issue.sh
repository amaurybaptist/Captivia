#!/bin/bash
#
# Un seul ticket GitHub par sujet : ouvert au premier constat (GitHub prévient par e-mail), son
# texte tenu à jour ensuite sans nouvelle notification, fermé quand tout est rentré dans l'ordre.
#
# Usage : GH_TOKEN=… GH_REPO=owner/repo bash scripts/ci/alert-issue.sh open  "<titre>" <corps.md>
#         GH_TOKEN=… GH_REPO=owner/repo bash scripts/ci/alert-issue.sh close "<titre>" "<message>"
#
# Pourquoi un ticket plutôt qu'un job rouge : un workflow planifié pose son résultat sur le dernier
# commit de main, et Render (autoDeployTrigger: checksPass) refuse de déployer un commit en échec.

set -euo pipefail

ACTION="${1:?open ou close}"
TITLE="${2:?titre du ticket}"
CONTENT="${3:?fichier du corps, ou message de fermeture}"
: "${GH_REPO:?GH_REPO attendu (owner/repo)}"

# Le dépôt est public : seuls comptent les tickets ouverts par ce robot, jamais un homonyme.
number="$(gh api "repos/$GH_REPO/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
  | jq -r --arg title "$TITLE" \
    '[.[] | select(.title == $title and .pull_request == null and .user.login == "github-actions[bot]") | .number][0] // empty')"

case "$ACTION" in
  open)
    if [ -n "$number" ]; then
      gh api -X PATCH "repos/$GH_REPO/issues/$number" -F "body=@$CONTENT" --silent
      echo "Ticket #$number mis à jour : $TITLE"
    else
      number="$(gh api "repos/$GH_REPO/issues" -f "title=$TITLE" -F "body=@$CONTENT" --jq .number)"
      echo "Ticket #$number ouvert : $TITLE"
    fi
    ;;
  close)
    if [ -n "$number" ]; then
      gh api "repos/$GH_REPO/issues/$number/comments" -f "body=$CONTENT" --silent
      gh api -X PATCH "repos/$GH_REPO/issues/$number" -f state=closed -f state_reason=completed --silent
      echo "Ticket #$number fermé : $TITLE"
    else
      echo "Aucun ticket ouvert : $TITLE"
    fi
    ;;
  *)
    echo "Action inconnue : $ACTION (open ou close)" >&2
    exit 2
    ;;
esac
