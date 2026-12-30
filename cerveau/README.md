# BenLeClone — le cerveau

Mémoire numérique de Ben, sur son propre serveur. Claude n'est qu'un client parmi d'autres : tout outil qui sait
appeler une adresse web peut l'enrichir et l'interroger. Aucun code repris de l'ancien assistant.

| Porte d'entrée | Pour |
|---|---|
| `/mcp` (connecteur) | Claude, Claude Code et les autres outils compatibles MCP |
| `/api/*` | Raccourcis du téléphone, scripts, automatisations |
| `extension/` | Navigateurs Chrome, Edge, Brave, Arc |

## Installer

Prérequis : Docker, et un proxy HTTPS ou un tunnel qui pointe vers `127.0.0.1:8787`.

```bash
cp .env.example .env   # puis renseigner POSTGRES_PASSWORD
docker compose up -d --build
```

Créer une clé par appareil ou outil. Elle ne s'affiche qu'une fois ; ne jamais donner `admin` à une IA.

```bash
docker compose exec cerveau node dist/cli.js cle ben lecture,ecriture,admin
docker compose exec cerveau node dist/cli.js cle claude lecture,ecriture
docker compose exec cerveau node dist/cli.js revoquer claude
```

- **Claude** : Customize > Connectors, ajouter un connecteur personnalisé vers `https://<adresse>/mcp`, avec la clé en `Bearer`.
- **Navigateur** : `chrome://extensions` > mode développeur > charger le dossier `extension/`.
- **Téléphone** : un raccourci qui fait `POST /api/memoires` avec `{"contenu":"…"}` et l'en-tête `Authorization: Bearer <clé>`.

Importer l'inventaire des chats d'un export Claude (titre, date, lien, première demande) :

```bash
docker compose cp conversations.json cerveau:/tmp/c.json
docker compose exec cerveau node dist/cli.js import-claude /tmp/c.json
docker compose restart cerveau
```

## API

Droits : `lecture`, `ecriture`, `admin`.

| Méthode | Chemin | Droit |
|---|---|---|
| GET | `/sante` | public |
| GET | `/api/moi` | lecture |
| GET | `/api/contexte?projet=` | lecture |
| GET | `/api/memoires?requete=&projet=&type=&limite=` | lecture |
| GET | `/api/memoires/:id` | lecture |
| POST | `/api/memoires` `{contenu, type?, titre?, projet?, tags?, source_url?}` | ecriture |
| PATCH | `/api/memoires/:id` `{contenu}` | ecriture |
| POST | `/api/memoires/:id/avis` `{utile}` | ecriture |
| POST | `/api/memoires/:id/oubli` `{raison}` | ecriture |
| DELETE | `/api/memoires/:id` (définitif) | admin |
| GET, POST | `/api/propositions`, `/api/propositions/:id` `{approuver}` | admin |
| GET, PUT | `/api/projets` `{nom, but?, statut?, prochain_pas?}` | lecture, ecriture |
| GET, POST | `/api/taches` `{titre, projet?, echeance?, priorite?}` | lecture, ecriture |
| PATCH | `/api/taches/:id` `{statut?, echeance?, priorite?}` | ecriture |

## Fonctionnement

- **Recherche** : mots (français) et sens, fusionnés, puis pondérés par les avis. Le modèle de sens tourne sur le
  serveur ; il est téléchargé depuis Hugging Face au premier démarrage. Sans lui, la recherche par mots continue.
- **Doublons** : identiques refusés, proches signalés.
- **Historique** : une correction garde l'ancienne version. Un oubli demandé par un client attend la validation admin.
- **Secrets** : clés, mots de passe, cartes et IBAN évidents sont refusés. C'est un filet, pas une garantie. L'exclusion
  des données de santé et de finances repose sur la consigne donnée aux IA, sans blocage technique.

## Sauvegardes

Une copie par jour dans `./sauvegardes`, 14 jours gardés. **Elles ne sont pas chiffrées et restent sur le même serveur** :
en copier ailleurs. Un effacement définitif reste présent dans les copies antérieures jusqu'à leur expiration.

```bash
docker compose exec -T db pg_restore -U cerveau -d cerveau --clean --if-exists < sauvegardes/cerveau-AAAA-MM-JJ.dump
```

## Développer

```bash
npm ci && npm run typecheck && npm test
```

`TEST_DATABASE_URL` lance les mêmes tests sur un vrai PostgreSQL avec pgvector (base vide) au lieu du PostgreSQL embarqué.
