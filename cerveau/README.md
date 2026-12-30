# Ben Le Clone — le cerveau

Document technique : installation, fonctionnement et API. Pour savoir ce que Ben Le Clone fait et fera :
[dossier du projet](referentiel/dossier-projet.md).

Base et recherche tournent sur la machine de Ben, aujourd'hui son Mac. Aucun service externe, aucun abonnement, aucune clé
d'IA. Une fois installé, il fonctionne sans Internet. Le modèle de langage est facultatif, et éteint sur le Mac.

**Pour s'en servir au quotidien : [mode d'emploi](MODE-EMPLOI.md)**, aussi affiché sur `/mode-emploi`.

| Porte d'entrée | Pour |
|---|---|
| Page web `/` | Ordinateur et téléphone : discuter, chercher, tâches, oublis à valider |
| `/api/*` | Raccourcis du téléphone, scripts, automatisations |
| `extension/` | Navigateurs Chrome, Edge, Brave, Arc |
| `/mcp` | IA externes compatibles. **Fermé par défaut** (`MCP_ACTIF=true` pour l'ouvrir) |

## Installer sur un Mac (version légère)

Pour un Mac à puce Apple. Sans Docker, sans mot de passe administrateur, sans modèle de langage : environ 650 Mo
installés, 2,5 Go libres nécessaires pendant l'installation.

```bash
curl -fsSL https://raw.githubusercontent.com/benchamply-cmyk/BenLeClone/main/cerveau/installer-mac.sh | bash
```

Puis ouvrir `http://localhost:8787`. Relancer la commande met à jour sans toucher à la mémoire. Ben Le Clone démarre avec
la session, n'est accessible que depuis ce Mac, et se copie chaque jour dans `~/BenLeClone/sauvegardes`.

- Dire « Retiens que… », « Tâche : … pour demain », « Mes tâches ? » ou poser une question : sans modèle de langage, il
  montre ce qu'il trouve sans reformuler.
- **Rappels** : notification à 8 h 30 et 18 h s'il y a des tâches du jour ou en retard. Au réveil du Mac, seul le dernier
  créneau manqué est envoyé. Essai immédiat : `~/BenLeClone/benleclone rappel`.
- **Agenda** : l'installation fabrique `~/BenLeClone/Agenda Ben Le Clone.app` à partir de `macos/agenda.js` (`osacompile`, sans Xcode). Cette app a sa propre
  autorisation macOS ; le service l'ouvre, elle lit les calendriers choisis (EventKit) et répond par un fichier. Essayée sur macOS par
  `.github/workflows/mac.yml`.
- **Réglages** (`~/BenLeClone/reglages.txt`) : heures des rappels, modèle Ollama, tâches automatiques. Conservés lors des mises à jour.
- Désinstaller, mémoire comprise : `launchctl bootout gui/$UID/fr.champly.benleclone`, puis supprimer `~/BenLeClone` et ce
  fichier `.plist`.

Passer plus tard sur un serveur : `~/BenLeClone/benleclone exporter ~/memoire.json` sur le Mac, puis sur le serveur
`docker compose cp memoire.json cerveau:/tmp/m.json` et `docker compose exec cerveau node dist/cli.js importer /tmp/m.json`,
suivi de `docker compose restart cerveau`. Les clés d'accès ne sont pas copiées.

## Installer sur un serveur loué

Serveur : Ubuntu 24.04, 8 vCœurs, 16 Go de mémoire au minimum (24 Go conseillés), connexion par clé SSH.

1. DNS de champly.fr (chez Netlify) : ajouter un enregistrement **A**, nom `cerveau`, valeur = adresse IPv4 du serveur.
   Ne rien changer d'autre : champly.fr reste sur Netlify.
2. Sur le serveur, connecté en `root` :

```bash
git clone https://github.com/benchamply-cmyk/BenLeClone.git /opt/benleclone && /opt/benleclone/cerveau/installer.sh cerveau.champly.fr
```

Le script installe Docker, crée la configuration, télécharge le modèle, démarre tout en HTTPS et affiche la clé
administrateur une seule fois. Il est relançable sans risque. Pour mettre à jour : `git pull`, puis le relancer.

Seuls les ports 80 et 443 sont ouverts par Ben Le Clone. La page est visible de tous, mais tout accès à la mémoire exige
une clé. Sur un serveur loué, l'hébergeur a techniquement accès à la machine, donc aux données.

## Installer sur une machine chez soi

Prérequis : Docker. Internet sert seulement ici, pour récupérer les programmes et les modèles.

```bash
cp .env.example .env   # puis renseigner POSTGRES_PASSWORD
docker compose run --rm installer-modele
docker compose up -d --build
```

Créer une clé par appareil. Elle ne s'affiche qu'une fois.

```bash
docker compose exec cerveau node dist/cli.js cle ben lecture,ecriture,admin
docker compose exec cerveau node dist/cli.js cle telephone lecture,ecriture
docker compose exec cerveau node dist/cli.js revoquer telephone
```

- **Accès de partout** : un VPN personnel (WireGuard) vers le serveur, avec `ADRESSE` réglée sur son adresse VPN.
  Rien n'est alors exposé sur Internet.
- **Navigateur** : `chrome://extensions` > mode développeur > charger le dossier `extension/`. L'extension exige HTTPS,
  sauf sur le serveur lui-même.
- **Téléphone** : la page web, ou un raccourci qui fait `POST /api/memoires` avec `{"contenu":"…"}` et l'en-tête
  `Authorization: Bearer <clé>`.

## Référentiel, automatismes et vérification

Tout fonctionne sans modèle de langage.

- **Référentiel** (`src/referentiel.ts`) : fichiers `.md`, `.txt` et `.pdf` de `referentiel/` (livrés, publics) et de
  `DOCUMENTS_DIR` (ceux de Ben : `~/BenLeClone/documents` sur Mac, `./documents` avec Docker), relus chaque minute. La base
  n'en garde qu'une image. Un fichier avec des lignes `- [ ] étape (J+2)` est un skill, qui se lance en tâches.
- **Automatismes** (`src/automatismes.ts`) : routines dictées, et tâches créées par règles pour les projets « en cours »,
  cinq ouvertes au plus. `AUTOMATISMES=non` éteint les règles, pas les routines.
- **Annulation** (`src/journal.ts`) : chaque demande faite par l'API est notée et se défait en entier, pendant un jour.
  Un effacement est définitif et purge ces notes.
- **Vérification croisée** (`src/verifier.ts`) : compare les phrases proches de sources différentes et signale les valeurs
  ou négations qui s'opposent. Elle montre l'écart et ses sources, sans dire laquelle est vraie.
- **Sauvegarde hors du Mac** (`src/sauvegarde.ts`) : mémoire et documents, compressés puis chiffrés en AES-256-GCM avec une
  clé de 256 bits générée sur le Mac, déposés dans un dossier (disque externe, dossier de l'app Google Drive). Aucune
  connexion à Google. Le code est dans `donnees/sauvegarde.json`, lisible par le seul compte du Mac.
- **Fonctions et skills** : [referentiel/dossier-projet.md](referentiel/dossier-projet.md).
- **Plan d'action** : [referentiel/plan-action.md](referentiel/plan-action.md).

`referentiel/` est livré avec le code : ne rien y mettre de personnel.

## L'agent local

- « Retiens que… » ou « Retiens cette décision : … » est exécuté par le serveur sans passer par le modèle : immédiat et sûr.
- Pour le reste, le modèle reçoit d'office les souvenirs et tâches liés à la question.
- Un petit modèle se trompe et peut affirmer à tort avoir agi. Seules les lignes « ✓ », écrites par le serveur, font foi.
  Une question n'écrit jamais rien, et modifier une tâche existante demande un clic.
- `MODELE` accepte tout modèle Ollama qui gère les outils. Éviter `qwen3:4b`, qui raisonne à voix haute et répond
  en plus d'une minute sans carte graphique.

Facultatif : récupérer l'inventaire de ses anciens chats depuis un export Claude (titre, date, lien, première demande) :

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
| POST | `/api/discuter` `{messages}` (réponse en flux NDJSON) | lecture |
| GET | `/api/contexte?projet=` | lecture |
| GET | `/api/memoires?requete=&projet=&type=&limite=` | lecture |
| GET | `/api/memoires/:id` | lecture |
| POST | `/api/memoires` `{contenu, type?, titre?, projet?, tags?, source_url?}` | ecriture |
| PATCH | `/api/memoires/:id` `{contenu}` | ecriture |
| POST | `/api/memoires/:id/avis` `{utile}` | ecriture |
| POST | `/api/memoires/:id/oubli` `{raison}` | ecriture |
| DELETE | `/api/memoires/:id` (définitif) | admin |
| GET, POST | `/api/propositions`, `/api/propositions/:id` `{approuver}` | admin |
| POST | `/api/chats` `{titre, url, messages: [{qui, texte}]}` (chat complet, envoyé par l'extension) | ecriture |
| GET | `/api/avancement` (où en est chaque projet, et la tâche à faire maintenant) | lecture |
| GET, PUT | `/api/projets` `{nom, but?, statut?, prochain_pas?}` | lecture, ecriture |
| GET | `/api/projets/:id`, `/api/projets/:id/fiche` (texte à coller dans Claude) | lecture |
| PUT | `/api/memoires/:id/projet` `{projet \| null}` | ecriture |
| PUT | `/api/projets/:id/depots` `{depots: ["proprietaire/depot"]}` | ecriture |
| POST | `/api/projets/:id/actualiser` (relit GitHub) | ecriture |
| POST | `/api/bilan` `{texte, projet?, appliquer?}` ; sans `appliquer`, montre seulement | ecriture |
| GET, POST | `/api/taches` `{titre, projet?, echeance?, priorite?}` | lecture, ecriture |
| PATCH | `/api/taches/:id` `{statut?, echeance?, priorite?}` | ecriture |

## Fonctionnement

- **Recherche** : mots (français) et sens, fusionnés, puis pondérés par les avis. Le modèle de sens est
  intégré à l'image Docker. Sans lui, la recherche par mots continue.
- **Isolement** : la base et le modèle de langage sont sur un réseau Docker sans accès à Internet.
- **Doublons** : identiques refusés, proches signalés.
- **Historique** : une correction garde l'ancienne version. Un oubli demandé par un client attend la validation admin.
- **Secrets** : clés, mots de passe, cartes et IBAN évidents sont refusés. C'est un filet, pas une garantie. L'exclusion
  des données de santé et de finances repose sur la consigne donnée aux IA, sans blocage technique.

## Sauvegardes

Une copie par jour dans `./sauvegardes`, 14 jours gardés. **Elles ne sont pas chiffrées et restent sur le même serveur** :
en copier ailleurs, par exemple depuis son ordinateur :

```bash
scp -r root@cerveau.champly.fr:/opt/benleclone/cerveau/sauvegardes ~/Documents/BenLeClone-sauvegardes
```

Un effacement définitif reste présent dans les copies antérieures, sauvegardes chiffrées comprises, jusqu'à leur
expiration.

```bash
docker compose exec -T db pg_restore -U cerveau -d cerveau --clean --if-exists < sauvegardes/cerveau-AAAA-MM-JJ.dump
```

## Développer

```bash
npm ci && npm run typecheck && npm test
```

`TEST_DATABASE_URL` lance les mêmes tests sur un vrai PostgreSQL avec pgvector (base vide) au lieu du PostgreSQL embarqué.
