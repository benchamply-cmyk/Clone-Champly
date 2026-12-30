#!/usr/bin/env bash
# Installe BenLeClone sur un serveur loué (Ubuntu ou Debian), ou le met à jour. Relançable sans risque.
# Usage : sudo ./installer.sh cerveau.champly.fr
set -euo pipefail
cd "$(dirname "$0")"
domaine="${1:?Usage : sudo ./installer.sh cerveau.champly.fr}"
[[ "$domaine" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Domaine invalide." >&2; exit 1; }

if ! docker compose version >/dev/null 2>&1; then
  echo "→ Installation de Docker"
  curl -fsSL https://get.docker.com | sh
fi

if [[ ! -f .env ]]; then
  echo "→ Création de la configuration"
  (umask 077; cat > .env <<CONF
POSTGRES_PASSWORD=$(openssl rand -hex 32)
MODELE=qwen3.5:2b
TRUST_PROXY=true
MCP_ACTIF=false
TZ_BEN=Europe/Paris
COMPOSE_PROFILES=internet
DOMAINE=$domaine
CONF
  )
elif ! grep -qx "DOMAINE=$domaine" .env; then
  echo "Le fichier .env existe déjà avec un autre domaine : corrige-le à la main." >&2
  exit 1
fi

if ! getent hosts "$domaine" >/dev/null; then
  echo "$domaine ne pointe encore vers aucune adresse. Crée l'enregistrement DNS, attends quelques minutes, puis relance." >&2
  exit 1
fi

echo "→ Modèle de langage (plusieurs Go au premier passage)"
docker compose run --rm installer-modele
echo "→ Démarrage"
docker compose up -d --build

for _ in $(seq 60); do
  curl -fs http://127.0.0.1:8787/sante >/dev/null && pret=1 && break
  sleep 2
done
[[ -n "${pret:-}" ]] || { echo "Le serveur ne répond pas : docker compose logs cerveau" >&2; exit 1; }

cles=$(docker compose exec -T db psql -U cerveau -Atc "SELECT count(*) FROM clients")
if [[ "$cles" == 0 ]]; then
  docker compose exec -T cerveau node dist/cli.js cle ben lecture,ecriture,admin
  echo "Garde cette clé dans ton gestionnaire de mots de passe : elle ouvre toute ta mémoire."
fi
echo "Prêt : https://$domaine"
