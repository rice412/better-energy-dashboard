#!/usr/bin/env bash
# PR mergen, auf das fertige Image warten und die Version auf main prüfen.
#   tools/release.sh 57
# Nur nach einem Ja des Benutzers für genau diesen PR. Installiert wird danach in Home Assistant (siehe CLAUDE.md).
set -eo pipefail
cd "$(dirname "$0")/.."
pr=${1:?Nummer des Pull Requests fehlt}
repo=rice412/better-energy-dashboard

# Nur den Stand mergen, der hier geprüft wurde: kam inzwischen etwas dazu, bricht GitHub ab
git fetch -q origin
head=$(git rev-parse HEAD)
want=$(git show HEAD:better_energy_dashboard/config.yaml | grep -oP '^version: *"\K[^"]+')
gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method=merge -f sha="$head" --jq .message
sha=$(gh api "repos/$repo/pulls/$pr" --jq .merge_commit_sha)
for _ in $(seq 120); do
  sleep 5
  state=$(gh api "repos/$repo/actions/runs?head_sha=$sha" --jq '[.workflow_runs[] | .conclusion // "läuft"] | unique | join(",")')
  case "$state" in ""|*läuft*) ;; success) break ;; *) echo "Build image: $state"; exit 1 ;; esac
done
[ "$state" = success ] || { echo "Build image läuft noch"; exit 1; }
git fetch -q origin main
have=$(git show origin/main:better_energy_dashboard/config.yaml | grep -oP '^version: *"\K[^"]+')
[ "$have" = "$want" ] || { echo "Version auf main ist $have statt $want"; exit 1; }
echo "Version $have ist fertig gebaut"
