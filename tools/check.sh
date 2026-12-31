#!/usr/bin/env bash
# Alle Prüfungen mit kurzer Ausgabe. "tools/check.sh schnell" lässt den Browser-Rundgang (etwa 3 Minuten) weg.
cd "$(dirname "$0")/.." || exit 1
rc=0
log=$(mktemp)

for f in web/*.js; do node --check "$f" || rc=1; done
if timeout 120 python -m pytest -q >"$log" 2>&1; then tail -1 "$log"; else tail -25 "$log"; rc=1; fi
if [ "$1" != schnell ]; then
  if timeout 460 python tools/ui_smoke.py >"$log" 2>&1; then echo "Rundgang: 0 Fehler"
  else grep -E "FEHLER|Error" "$log" || tail -15 "$log"; rc=1; fi
fi

# Zum Durchsehen vor dem Push: neue Entity-IDs. Es dürfen nur neutrale Namen dabei sein.
git add -AN .
ids=$(git diff origin/main | grep '^+' | grep -oE '\b(sensor|binary_sensor|switch|select|number|light|cover|climate|camera|media_player|person|device_tracker|calendar|automation|script|scene|notify|input_[a-z]+)\.[a-z0-9_]{3,}' | sort -u | tr '\n' ' ')
[ -n "$ids" ] && echo "Neue Entity-IDs im Diff, bitte auf Privates prüfen: $ids"

# Funktionale Änderung ohne neue Version?
if git diff --name-only origin/main | grep -qE '^(app|web)/' && ! git diff origin/main -- better_energy_dashboard/config.yaml | grep -q '^+version'; then
  echo "Achtung: app/ oder web/ geändert, aber keine neue Version in better_energy_dashboard/config.yaml"; rc=1
fi
rm -f "$log"
[ $rc = 0 ] && echo "Alles in Ordnung" || echo "Es gibt Fehler"
exit $rc
