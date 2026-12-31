#!/usr/bin/env bash
# Alles committen, pushen, Pull Request anlegen und auf die Prüfung bei GitHub warten.
#   tools/pr.sh "Titel" "Beschreibung"
# Vorher tools/check.sh ausführen und den Diff auf private Daten durchsehen, das Repo ist öffentlich.
set -eo pipefail
cd "$(dirname "$0")/.."
title=${1:?Titel fehlt}; body=${2:?Beschreibung fehlt}
repo=rice412/better-energy-dashboard
branch=$(git branch --show-current)
[ -n "$branch" ] && [ "$branch" != main ] || { echo "Erst einen eigenen Zweig anlegen"; exit 1; }

git add -A
git diff --cached --quiet || git commit -qm "$title"
git push -q -u origin "$branch" 2>/dev/null || { echo "Push fehlgeschlagen"; exit 1; }
url=$(gh api "repos/$repo/pulls?head=${repo%%/*}:$branch&state=open" --jq '.[0].html_url // empty')
[ -n "$url" ] || url=$(gh api "repos/$repo/pulls" -f title="$title" -f head="$branch" -f base=main -f body="$body" --jq .html_url)
echo "$url"

sha=$(git rev-parse HEAD)
for _ in $(seq 32); do
  sleep 15
  state=$(gh api "repos/$repo/commits/$sha/check-runs" --jq '[.check_runs[] | .conclusion // "läuft"] | unique | join(",")')
  case "$state" in ""|*läuft*) ;; success) echo "GitHub-Prüfung bestanden"; exit 0 ;; *) echo "GitHub-Prüfung: $state"; exit 1 ;; esac
done
echo "GitHub-Prüfung läuft noch"
