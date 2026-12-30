#!/usr/bin/env bash
# Installe BenLeClone sur un Mac à puce Apple, sans Docker ni mot de passe administrateur, ou le met à jour.
# Tout est rangé dans ~/BenLeClone. Relançable : la mémoire (donnees/) n'est jamais touchée.
set -euo pipefail

main() {
  local branche="${BENLECLONE_BRANCHE:-main}" racine="$HOME/BenLeClone" service="fr.champly.benleclone"
  local node_version="v22.24.0" node_sha="3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b"
  local plist="$HOME/Library/LaunchAgents/$service.plist"

  [[ "$(uname -s)-$(uname -m)" == "Darwin-arm64" ]] || { echo "Ce script est prévu pour un Mac à puce Apple." >&2; exit 1; }
  local libre
  libre=$(df -m "$HOME" | awk 'NR==2 {print $4}')
  if (( libre < 2500 )); then
    echo "Il reste $libre Mo sur le disque, il en faut 2500 pendant l'installation. Libère de la place, puis relance." >&2
    exit 1
  fi

  mkdir -p "$racine/donnees" "$racine/sauvegardes" "$racine/documents" "$HOME/Library/LaunchAgents"
  chmod 700 "$racine"
  local tmp
  tmp=$(mktemp -d "$racine/.installation.XXXXXX")
  # shellcheck disable=SC2064
  trap "rm -rf '$tmp'" EXIT

  if [[ "$("$racine/node/bin/node" -v 2>/dev/null || true)" != "$node_version" ]]; then
    echo "→ Node.js $node_version"
    curl -fsSL "https://nodejs.org/dist/$node_version/node-$node_version-darwin-arm64.tar.gz" -o "$tmp/node.tgz"
    echo "$node_sha  $tmp/node.tgz" | shasum -a 256 -c - >/dev/null || { echo "Téléchargement de Node.js altéré : arrêt." >&2; exit 1; }
    mkdir "$tmp/node" && tar -xzf "$tmp/node.tgz" -C "$tmp/node" --strip-components 1 && rm "$tmp/node.tgz"
    rm -rf "$racine/node" && mv "$tmp/node" "$racine/node"
  fi
  export PATH="$racine/node/bin:$PATH" npm_config_cache="$tmp/npm" npm_config_update_notifier=false

  echo "→ BenLeClone ($branche)"
  mkdir "$tmp/source"
  curl -fsSL "https://codeload.github.com/benchamply-cmyk/BenLeClone/tar.gz/refs/heads/$branche" | tar -xz -C "$tmp/source" --strip-components 1
  local app="$tmp/source/cerveau"
  cd "$app"
  npm ci --no-audit --no-fund --loglevel=error
  npm run --silent build
  npm prune --omit=dev --no-audit --no-fund --loglevel=error
  # Bibliothèques des autres systèmes : environ 350 Mo inutiles ici.
  rm -rf node_modules/onnxruntime-node/bin/napi-v*/{linux,win32} node_modules/onnxruntime-web/dist/*.wasm

  if [[ ! -d "$racine/modeles" ]]; then
    echo "→ Modèle de recherche par sens (environ 130 Mo)"
    MODEL_DIR="$tmp/modeles" node dist/installer-modele.js
    mv "$tmp/modeles" "$racine/modeles"
  fi

  # L'ancienne version tourne jusqu'ici : une installation ratée ne casse rien.
  launchctl bootout "gui/$UID/$service" 2>/dev/null || true
  cd "$racine"
  rm -rf "$racine/app" && mv "$app" "$racine/app"
  # Facultatif : sans cette petite app, tout marche sauf l'agenda.
  "$racine/app/macos/compiler-agenda.sh" "$racine/Agenda Ben Le Clone.app" || echo "La lecture du Calendrier n'a pas pu être préparée. Le reste fonctionne." >&2

  [[ -f "$racine/reglages.txt" ]] || cat > "$racine/reglages.txt" <<'REGLAGES'
# Réglages de BenLeClone, conservés lors des mises à jour.
# Pour les appliquer : ~/BenLeClone/benleclone clients

# Heures des notifications (vide = aucune)
RAPPELS=08:30,18:00

# Jour du bilan de la semaine, à la dernière heure ci-dessus (vide = aucun)
BILAN=vendredi

# Modèle de langage Ollama installé sur ce Mac, ou « aucun »
MODELE=aucun

# Tâches créées toutes seules par les règles : oui ou non
AUTOMATISMES=oui
REGLAGES

  cat > "$racine/benleclone" <<CMD
#!/usr/bin/env bash
# Commandes : ~/BenLeClone/benleclone (sans argument pour l'aide). Le service est arrêté le temps de la commande.
export DATA_DIR="$racine/donnees" DOCUMENTS_DIR="$racine/documents" REGLAGES="$racine/reglages.txt"
launchctl bootout "gui/\$UID/$service" 2>/dev/null; sleep 2
"$racine/node/bin/node" "$racine/app/dist/cli.js" "\$@"; code=\$?
for _ in 1 2 3 4 5; do launchctl bootstrap "gui/\$UID" "$plist" 2>/dev/null && break; sleep 2; done
exit \$code
CMD
  chmod 700 "$racine/benleclone"

  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$service</string>
  <key>ProgramArguments</key><array><string>$racine/node/bin/node</string><string>$racine/app/dist/server.js</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>NODE_ENV</key><string>production</string>
    <key>DATA_DIR</key><string>$racine/donnees</string>
    <key>BACKUP_DIR</key><string>$racine/sauvegardes</string>
    <key>DOCUMENTS_DIR</key><string>$racine/documents</string>
    <key>AGENDA_APP</key><string>$racine/Agenda Ben Le Clone.app</string>
    <key>MODEL_DIR</key><string>$racine/modeles</string>
    <key>REGLAGES</key><string>$racine/reglages.txt</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$racine/journal.txt</string>
  <key>StandardErrorPath</key><string>$racine/journal.txt</string>
</dict></plist>
PLIST

  if [[ ! -d "$racine/donnees/base" ]]; then
    DATA_DIR="$racine/donnees" node "$racine/app/dist/cli.js" cle ben lecture,ecriture,admin
    echo "Garde cette clé dans ton gestionnaire de mots de passe : elle ouvre toute ta mémoire."
  fi
  : > "$racine/journal.txt"
  # macOS met parfois quelques secondes à oublier l'ancienne version.
  for _ in 1 2 3 4 5; do launchctl bootstrap "gui/$UID" "$plist" 2>/dev/null && break; sleep 2; done

  for _ in $(seq 30); do
    if curl -fs http://127.0.0.1:8787/sante >/dev/null; then
      echo "Prêt : http://localhost:8787"
      return
    fi
    sleep 1
  done
  echo "BenLeClone ne répond pas. Envoie-moi la fin du journal : tail -20 ~/BenLeClone/journal.txt" >&2
  exit 1
}
main "$@"
