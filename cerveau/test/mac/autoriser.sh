#!/usr/bin/env bash
# Sur le Mac de GitHub : installe comme Ben, demande ses calendriers, puis clique sur « Autoriser » dans la fenêtre de macOS.
set -uo pipefail
cle=$(cat "$1")
demander() { curl -sN --max-time 140 http://127.0.0.1:8787/api/discuter -H "authorization: Bearer $cle" -H 'content-type: application/json' -d "{\"messages\":[{\"role\":\"user\",\"content\":\"$1\"}]}"; }
mkdir -p "$RUNNER_TEMP/vues"
demander "Mes calendriers ?" > "$RUNNER_TEMP/reponse.txt" &
attente=$!
for i in $(seq 12); do
  sleep 5
  screencapture -x "$RUNNER_TEMP/vues/$i.png" || true
  kill -0 $attente 2>/dev/null || break
  osascript -e 'tell application "System Events"' \
    -e 'repeat with p in (every process whose name is "UserNotificationCenter" or name is "universalAccessAuthWarn" or name is "CoreServicesUIAgent")' \
    -e 'repeat with w in windows of p' -e 'log (name of p) & " : " & (name of every button of w as text) & " / " & (value of every static text of w as text)' \
    -e 'repeat with b in buttons of w' -e 'if name of b contains "Full" or name of b is "Allow" or name of b is "OK" then' -e 'click b' -e 'return "clic"' -e 'end if' -e 'end repeat' \
    -e 'end repeat' -e 'end repeat' -e 'end tell' 2>&1 | head -8
done
wait $attente
cat "$RUNNER_TEMP/reponse.txt"; echo
grep -i agenda "$HOME/BenLeClone/journal.txt" | tail -5
grep -q "Calendriers de ce Mac" "$RUNNER_TEMP/reponse.txt"
