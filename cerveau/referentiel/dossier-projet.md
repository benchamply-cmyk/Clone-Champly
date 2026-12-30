# BLC — Dossier du projet — v1.2 — INT

| Version | Date | Concerne |
|---|---|---|
| **1.2** | 30/12/2026 | Ce qu'est Ben Le Clone, ce qu'il fait, ce qu'il fera, et ses skills |

Ce dossier est la seule liste de référence : si un autre document dit autre chose, c'est celui-ci qui compte.

## 1. En clair

**Ben Le Clone est ta mémoire numérique et ton secrétaire.** Tu lui dis quoi retenir. Il le retrouve, suit tes projets, te rappelle tes tâches et signale ce qui se contredit.

| Question | Réponse |
|---|---|
| Où tourne-t-il ? | Sur ton Mac. Aucun serveur loué pour l'instant |
| Où sont mes données ? | Sur ton Mac, et sur ton iPhone une fois relié. Ailleurs, seulement une sauvegarde chiffrée, si tu l'actives |
| Utilise-t-il une IA qui rédige ? | Non. Il applique des règles et montre ce qu'il trouve. Un petit modèle local sert uniquement à chercher par le sens |
| Est-il relié à Claude ? | Non. Tu fais passer les informations par copier-coller |
| A-t-il accès à mes mails, à Notion, à mon agenda ? | Non. L'agenda est prévu ; mails et Notion ne sont pas retenus |
| Peut-il effacer ou corriger tout seul ? | Non. Il propose, tu décides. Seules les tâches qu'il a créées lui-même peuvent être retirées par lui |

**Ce qu'il n'est pas :** un chatbot, un coach de vie, un remplaçant de Claude, ni un service en ligne.

## 2. Les mots à ne pas confondre

| Mot | Ce que ça veut dire ici | À ne pas confondre avec |
|---|---|---|
| **Ben Le Clone** | Le nom du produit. `BenLeClone`, en un mot, est le même : le nom de son dossier et de ses commandes | |
| **Fonction** | Quelque chose que Ben Le Clone sait faire, codé dans le programme | Skill |
| **Skill**, ou compétence | Une méthode écrite dans un fichier, dont les étapes deviennent des tâches | Fonction |
| **Fiche** | Un texte de conseils qu'il cite dans ses réponses. Rien à lancer | Skill |
| **Référentiel** | Tous les fichiers qu'il consulte : skills, fiches et tes documents | Mémoire |
| **Mémoire** | Tes souvenirs, tâches et projets | Référentiel |
| **Routine** | Une tâche qui revient, demandée par toi | Tâche automatique |
| **Tâche automatique** | Une tâche créée par une règle quand un projet se bloque | Routine |
| **Copie** | Fichier quotidien, non chiffré, qui reste sur le Mac | Sauvegarde |
| **Sauvegarde** | Fichier quotidien chiffré, déposé hors du Mac | Copie |
| **Clé d'accès** | Ouvre ta mémoire sur la page, l'extension ou un outil | Code de secours |
| **Code de secours** | Ouvre tes sauvegardes chiffrées, et rien d'autre | Clé d'accès |
| **Google Drive** | Un endroit où déposer la sauvegarde chiffrée | Une source que Ben Le Clone lirait : il ne lit pas ton Drive |

## 3. Les fonctions disponibles

Elles sont dans cette version du programme. Pour en profiter, le Mac doit être à jour (mode d'emploi, partie 8).

### Mémoire

- Retenir une note, un fait, une décision, une préférence ou une procédure.
- Chercher par mots et par sens.
- Corriger, ranger dans un projet, effacer pour de bon.
- Signaler un souvenir déjà connu ou très proche.
- Refuser les mots de passe, clés et numéros de carte les plus évidents.
- Reprendre un export Claude : projets, mémoire et résumés de chats.

### Tâches

- Ajouter, dater, reporter, modifier, terminer, abandonner.
- Dire par quoi commencer, et pourquoi.
- Routines : chaque jour, chaque jour ouvré, chaque semaine ou chaque mois.
- Tâches automatiques pour les projets « en cours » : pas de prochain pas, 14 jours sans activité, PR qui attend.
- Annuler ses dernières actions, pendant 24 heures.

### Projets

- Suivre le statut, le but, le prochain pas et les alertes.
- Préparer un texte à coller dans Claude, puis enregistrer le bilan que Claude rend.
- Suivre des dépôts GitHub en lecture seule, en option.

### Documents et vérification

- Lire les fichiers `.md`, `.txt` et `.pdf` de ton dossier `documents`, et citer le passage utile.
- Croiser souvenirs, documents, tâches, projets et GitHub : contradictions, doublons, dates passées, incohérences.
- Vérifier une affirmation contre tes sources.
- Proposer un projet pour les souvenirs non rangés.

### Rappels et bilans

- Notifications à 8 h 30 et 18 h, s'il y a quelque chose à dire.
- Projets à relancer, le lundi matin.
- Bilan de la semaine, le vendredi à 18 h ou à la demande.
- Point du jour, à la demande.

### Sécurité et sauvegarde

- Une clé par appareil, avec des droits, que l'on peut couper.
- Copie quotidienne sur le Mac, 14 jours gardés.
- Sauvegarde chiffrée vers un disque externe et Google Drive, documents compris, avec essai et restauration.
- Alerte si une sauvegarde échoue ou manque.

### Où s'en servir

| Endroit | Ce qu'on y fait |
|---|---|
| Page web sur le Mac | Tout |
| App iPhone | Retenir, chercher par mots, corriger, tâches et projets, même sans réseau. Rappel à 8 h 30, Face ID, synchronisation sur le Wi-Fi de la maison |
| Extension Chrome | Retenir un texte sélectionné ou une note, chercher |
| Terminal du Mac | Clés, sauvegardes, import, liaison de l'iPhone |

**Présent dans le code, mais éteint chez toi :** le modèle de langage local, le connecteur pour des IA externes, et l'installation sur un serveur.

## 4. Ce que tu peux lui écrire

Dans l'onglet Discuter. Remplace les exemples par les tiens.

| Tu écris | Il fait |
|---|---|
| `Retiens que Léa préfère les réunions le matin` | Garde un souvenir |
| `Retiens cette décision : on garde ce nom #Flemme` | Garde une décision, dans un projet |
| `Tâche : appeler Léa pour demain` | Ajoute une tâche datée |
| `Chaque lundi : préparer la semaine` | Crée une routine |
| `Mes routines ?` | Liste tes routines |
| `Prochain pas de Flemme : envoyer le devis` | Met à jour le projet |
| `Point du jour` | Montre le retard, le jour même et les projets |
| `Par quoi je commence ?` | Choisit la première tâche, avec sa raison |
| `Bilan de la semaine` | Résume les 7 derniers jours |
| `Vérifie mes infos` | Montre les écarts entre tes sources |
| `Vérifie que le lancement est prévu le 12 mars` | Dit quelles sources confirment ou contredisent |
| `Skills ?` | Liste ses skills |
| `Montre Préparer une réunion` | Affiche un skill ou un document |
| `Lance Préparer une réunion pour Flemme` | Transforme ses étapes en tâches |
| `Annule` | Défait ta dernière action |

`Mes tâches ?`, `Mes projets ?`, `Où en est Flemme ?` ou toute autre question : il montre ce qu'il trouve.

## 5. Les skills

Huit méthodes sont livrées. Lancer un skill ajoute ses étapes à tes tâches, avec leurs dates.

| N° | Skill | Quand s'en servir | Étapes |
|---|---|---|---|
| S1 | Démarrer un projet | Tu as une idée à cadrer | 6 |
| S2 | Clore un projet | C'est fini, ou tu arrêtes | 6 |
| S3 | Préparer une réunion | Avant un rendez-vous qui doit décider | 5 |
| S4 | Prendre une décision | Tu hésites entre plusieurs options | 5 |
| S5 | Débloquer une tâche | Tu la reportes depuis longtemps | 4 |
| S6 | Revue de la semaine | Le vendredi | 6 |
| S7 | Publier une version | Avant de mettre en ligne un site ou une app | 7 |
| S8 | Trier des documents | Un dossier devient illisible | 7 |

**Ajouter le tien :** un fichier `.md` avec des lignes à cocher, dans ton dossier `documents` (mode d'emploi, partie 3). Aucun code à écrire.

**Aucun autre skill n'est prévu pour l'instant.** Les nouveautés à venir sont des fonctions, listées en partie 6.

### Les fiches qu'il consulte

Prioriser ses tâches, Tenir une routine, Écrire un souvenir utile, Nommer et versionner ses documents, Travailler avec Claude, Protéger ses accès et ses données, Vérifier une information. S'y ajoutent le mode d'emploi, le plan d'action et ce dossier.

## 6. Les fonctions à venir

Rien de cette partie n'existe encore. Les numéros ne changent jamais ; 1, 2 et 3 sont livrées. Valeur et effort vont de 1 (faible) à 3 (fort).

### Prévues

| N° | Fonction | Où | Étape | Valeur | Effort | Il faut d'abord |
|---|---|---|---|---|---|---|
| 4 | Retenir depuis une autre app, et par Siri | iPhone | 3 | 3 | 2 | Nouvelle version TestFlight |
| 5 | Point du jour, référentiel et skills hors ligne | iPhone | 3 | 2 | 2 | Nouvelle version TestFlight |
| 7 | Lire Calendrier, en lecture seule | Mac | 4 | 3 | 2 | Ton autorisation dans macOS |
| 6 | Lire Word, Excel et les PDF scannés | Mac | 4 | 2 | 2 | Rien |
| 8 | Suivi des personnes | Mac | 4 | 2 | 2 | Décider ce qui est gardé |
| 14 | Synchroniser l'iPhone hors de la maison | Mac et iPhone | 6 | 3 | 3 | Un VPN ou un serveur |

Ce que chacune apportera, et ce qu'elle ne fera pas :

- **4. Retenir depuis une autre app.** Partager un texte ou un lien vers Ben Le Clone, ou dicter une note à Siri. Il ne lira pas le contenu de tes autres apps.
- **5. iPhone plus complet.** Lire le point du jour et tes documents, et lancer un skill sans réseau. La vérification croisée restera sur le Mac.
- **7. Agenda.** Voir tes rendez-vous dans le point du jour et préparer tes réunions. Il ne lira que les calendriers que tu choisis, ne créera et ne modifiera aucun événement.
- **6. Plus de formats.** Chercher dans des fichiers Word, Excel et des PDF scannés. Il ne les modifiera pas.
- **8. Personnes.** Retrouver le dernier échange, ce qui a été promis et qui relancer, à partir de ta mémoire. Il ne lira pas tes mails ni tes messages.
- **14. Synchronisation à distance.** Mettre à jour l'iPhone en déplacement. L'app marche déjà partout ; seule la synchronisation attend le Wi-Fi de la maison.

### En pause

| N° | Fonction | Pourquoi |
|---|---|---|
| 9 | Réponses rédigées par un modèle local | Décision du 30/12/2026 |
| 10 | Vérification des écarts par le sens | Dépend de la 9 |
| 11 | Résumer un long document et en tirer des tâches | Dépend de la 9 |

### Non retenues

| N° | Fonction | Pourquoi |
|---|---|---|
| 12 | Lire Notion et Google Drive | Seul l'agenda est retenu comme nouvelle source |
| 13 | Repérer dans les mails ce qui attend une réponse | Idem |

Ne sont pas prévus non plus : la connexion directe à Claude, la suppression de chats dans Claude, et l'envoi de messages en ton nom.

## 7. Les décisions prises

| Sujet | Décision |
|---|---|
| Indépendance | Tout en local, indépendant de Claude |
| Hébergement | Le Mac d'abord ; un serveur loué, plus tard, si besoin |
| Claude | On garde le copier-coller |
| Modèle de langage | En pause |
| Sauvegarde | Disque externe et Google Drive, chiffrée avant envoi |
| Revue de la semaine | Le vendredi, et à la demande |
| Agenda | Calendrier du Mac, en lecture seule, uniquement les calendriers que tu choisis |
| Étape 3 | On commence par « retenir depuis une autre app », Siri ensuite |
| Nom | « Ben Le Clone » à l'écran, `BenLeClone` pour le dossier et les commandes |
| Identité visuelle | Logo « bc », couleurs et police rétro : `identite/README.md` |
| Dépôt GitHub | S'appelle `BenLeClone`. Public, aucune donnée personnelle dedans |

## 8. Quel document pour quoi

| Tu veux… | Ouvre |
|---|---|
| Savoir ce que Ben Le Clone fait ou fera | Ce dossier |
| Savoir comment faire quelque chose | Le mode d'emploi, onglet **Aide** |
| Connaître l'ordre des travaux et les risques | Le plan d'action, onglet **Référentiel** |
| Installer sur un serveur, ou utiliser l'API | `cerveau/README.md` |
| Envoyer l'app iPhone sur TestFlight | `ios/README.md` |

## Historique

| Version | Date | Changements |
|---|---|---|
| 1.2 | 30/12/2026 | Nom « Ben Le Clone », identité visuelle, choix pour l'étape 3 et l'agenda |
| 1.1 | 30/12/2026 | Dépôt GitHub renommé |
| 1.0 | 30/12/2026 | Première version |
