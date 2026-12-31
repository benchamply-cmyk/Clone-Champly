# BLC — Dossier du projet — v2.4 — INT

| Version | Date | Concerne |
|---|---|---|
| **2.4** | 30/12/2026 | Ce qu'est Ben Le Clone, ce qu'il fait, ce qu'il fera, et ses skills |

Ce dossier est la référence pour les fonctions : si un autre document dit autre chose, c'est celui-ci qui compte.

## 1. En clair

**Ben Le Clone est ton secrétaire, et le manager de ta connaissance et de ta mémoire.** Son but : t'aider à t'organiser.

| Son travail | Ce qu'il fait |
|---|---|
| Lire | Tes chats Claude en entier, tes documents, ton agenda, tes projets GitHub |
| Se souvenir | Tes décisions, préférences, faits et procédures |
| Organiser | Liste des tâches, planning, plans d'action, projets |
| Écrire | Plans, comptes rendus, fiches projet, dossiers sur un sujet |
| Contrôler | Audits, contradictions, doublons, dates passées |
| Corriger | La forme de tes fichiers, dans une nouvelle version |
| Te relancer | Rappels, routines, point du jour et bilan |

| Question | Réponse |
|---|---|
| Où tourne-t-il ? | Sur ton Mac. Aucun serveur loué pour l'instant |
| Où sont mes données ? | Sur ton Mac, et sur ton iPhone une fois relié. Ailleurs, seulement une sauvegarde chiffrée, si tu l'actives |
| Utilise-t-il une IA qui rédige ? | Non. Il applique des règles, classe et assemble ce qu'il trouve. Il ne reformule pas. Un petit modèle local sert uniquement à chercher par le sens |
| Est-il relié à Claude ? | Non. Tu lui donnes tes chats par un export ou l'extension Chrome, et le reste par copier-coller |
| A-t-il accès à mes mails, à Notion, à mon agenda ? | Agenda : seulement les calendriers que tu choisis, sans jamais les modifier. Mails et Notion : non |
| Peut-il effacer ou corriger tout seul ? | Non. Il propose, tu décides. Seules les tâches qu'il a créées lui-même peuvent être retirées par lui. Un fichier corrigé est toujours une nouvelle version |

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
| **Plan d'action** | Un document qu'il écrit pour un de tes projets | « Plan d'action » du référentiel : l'ordre des travaux de Ben Le Clone |
| **Audit** | Un contrôle complet par des règles, avec quoi faire | Vérification : seulement les écarts entre tes sources |
| **Routine** | Une tâche qui revient, demandée par toi | Tâche automatique |
| **Tâche automatique** | Une tâche créée par une règle quand un projet se bloque | Routine |
| **Copie** | Fichier quotidien, non chiffré, qui reste sur le Mac | Sauvegarde |
| **Sauvegarde** | Fichier quotidien chiffré, déposé hors du Mac | Copie |
| **Clé d'accès** | Ouvre ta mémoire sur la page, l'extension ou un outil | Code de secours |
| **Code de secours** | Ouvre tes sauvegardes chiffrées, et rien d'autre | Clé d'accès |
| **Google Drive** | Un endroit où déposer la sauvegarde chiffrée | Une source que Ben Le Clone lirait : il ne lit pas ton Drive |

## 3. Les fonctions disponibles

Elles sont dans cette version du programme. Pour en profiter, le Mac doit être à jour (mode d'emploi, partie 8).

### Secrétariat

| N° | Fonction | Ce qu'elle fait | Ce qu'elle ne fait pas |
|---|---|---|---|
| 7 | Lire l'agenda | Montre tes rendez-vous, en tient compte dans le planning, prépare une réunion | Créer ou modifier un événement |
| 15 | Lire les chats | Garde chaque chat en entier, montre tes choix et le reste à faire, l'ajoute à tes tâches si tu le demandes | Lire Claude en direct |
| 16 | Créer des documents | Plan d'action, planning, audit, fiche projet, compte rendu, dossier sur un sujet | Inventer ce qui manque : c'est marqué « À compléter » |
| 17 | Faire un plan d'action | Classe et date les actions d'un projet, avec blocages et décisions | Décider à ta place |
| 18 | Faire un planning | Répartit les tâches sur deux semaines, autour de tes rendez-vous, puis les date si tu l'acceptes | Déplacer un rendez-vous |
| 19 | Faire un audit | Contrôle tout, un projet ou un document, et dit quoi faire | Juger le fond |
| 20 | Corriger un fichier | Forme et remplacements, dans une nouvelle version | Toute l'orthographe, Word et PDF |
| 21 | Lister les tâches | Par échéance, pour tout ou pour un projet | |
| 22 | Voir où j'en suis | Chaque projet « en cours » d'un coup d'œil : fait en 7 jours, suite, blocages. En tête, une seule tâche, à démarrer pour 10 minutes ou à découper | Deviner ce qui n'a pas été enregistré |

### Mémoire

- Retenir une note, un fait, une décision, une préférence ou une procédure.
- Chercher par mots et par sens.
- Corriger, ranger dans un projet, effacer pour de bon.
- Signaler un souvenir déjà connu ou très proche.
- Refuser les mots de passe, clés et numéros de carte les plus évidents.
- Reprendre un export Claude : projets, mémoire et chats.

### Tâches

- Ajouter, dater, reporter, modifier, terminer, abandonner.
- Dire par quoi commencer, et pourquoi.
- Routines : chaque jour, chaque jour ouvré, chaque semaine ou chaque mois.
- Tâches automatiques pour les projets « en cours » : pas de prochain pas, 14 jours sans activité, PR qui attend.
- Annuler ses dernières actions, pendant 24 heures.
- Raccourcis comme `/t` ou `/jour`, et les tiens.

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
| Extension Chrome | Retenir un texte sélectionné ou une note, garder un chat Claude en entier, chercher |
| Terminal du Mac | Clés, sauvegardes, import, liaison de l'iPhone |

**Présent dans le code, mais éteint chez toi :** le modèle de langage local, le connecteur pour des IA externes, et l'installation sur un serveur.

## 4. Ce que tu peux lui écrire

Toutes les phrases, les raccourcis comme `/t` ou `/jour`, et les commandes du Terminal sont dans « Commandes et raccourcis ». Écris `/` dans Discuter pour voir tes raccourcis.

## 5. Les skills

Dix méthodes sont livrées : Démarrer un projet, Clore un projet, Préparer une réunion, Prendre une décision, Débloquer une tâche, Revue de la semaine, Passer une recette, Publier une version, Trier des documents et Amélioration continue.

Le catalogue, le choix du bon skill et la façon d'en créer un sont dans « Skills de Ben Le Clone ». Pour le faire évoluer : « Amélioration continue ».

### Les fiches qu'il consulte

Prioriser ses tâches, Tenir une routine, Écrire un souvenir utile, Nommer et versionner ses documents, Travailler avec Claude, Protéger ses accès et ses données, Vérifier une information. S'y ajoutent le mode d'emploi, le plan d'action et ce dossier.

## 6. Les fonctions à venir

Rien de cette partie n'existe encore. Les numéros ne changent jamais ; 1, 2, 3, 7 et 15 à 22 sont livrées. Valeur et effort vont de 1 (faible) à 3 (fort).

### Prévues

| N° | Fonction | Où | Étape | Valeur | Effort | Il faut d'abord |
|---|---|---|---|---|---|---|
| 4 | Retenir depuis une autre app, et par Siri | iPhone | 3 | 3 | 2 | Nouvelle version TestFlight |
| 5 | Point du jour, référentiel et skills hors ligne | iPhone | 3 | 2 | 2 | Nouvelle version TestFlight |
| 6 | Lire Word, Excel et les PDF scannés | Mac | 4 | 2 | 2 | Rien |
| 8 | Suivi des personnes | Mac | 4 | 2 | 2 | Décider ce qui est gardé |
| 14 | Synchroniser l'iPhone hors de la maison | Mac et iPhone | 6 | 3 | 3 | Un VPN ou un serveur |

Ce que chacune apportera, et ce qu'elle ne fera pas :

- **4. Retenir depuis une autre app.** Partager un texte ou un lien vers Ben Le Clone, ou dicter une note à Siri. Il ne lira pas le contenu de tes autres apps.
- **5. iPhone plus complet.** Lire le point du jour et tes documents, et lancer un skill sans réseau. La vérification croisée restera sur le Mac.
- **6. Plus de formats.** Chercher dans des fichiers Word, Excel et des PDF scannés. Il ne les modifiera pas.
- **8. Personnes.** Retrouver le dernier échange, ce qui a été promis et qui relancer, à partir de ta mémoire. Il ne lira pas tes mails ni tes messages.
- **14. Synchronisation à distance.** Mettre à jour l'iPhone en déplacement. L'app marche déjà partout ; seule la synchronisation attend le Wi-Fi de la maison.

### En pause

| N° | Fonction | Pourquoi |
|---|---|---|
| 9 | Réponses rédigées par un modèle local | Décision du 30/12/2026 |
| 10 | Vérification des écarts par le sens | Dépend de la 9 |
| 11 | Résumer un long document avec ses propres mots | Dépend de la 9. Les tâches d'un chat, elles, sont déjà repérées (15) |

### Non retenues

| N° | Fonction | Pourquoi |
|---|---|---|
| 12 | Lire Notion et Google Drive | Seul l'agenda est retenu comme nouvelle source |
| 13 | Repérer dans les mails ce qui attend une réponse | Idem |

Ne sont pas prévus non plus : la connexion directe à Claude, la suppression de chats dans Claude, et l'envoi de messages en ton nom.

## 7. Les décisions prises

| Sujet | Décision |
|---|---|
| Rôle | Secrétaire et manager de ta connaissance et de ta mémoire |
| Indépendance | Tout en local, indépendant de Claude |
| Hébergement | Le Mac d'abord ; un serveur loué, plus tard, si besoin |
| Claude | On garde le copier-coller |
| Modèle de langage | En pause |
| Sauvegarde | Disque externe et Google Drive, chiffrée avant envoi |
| Revue de la semaine | Le vendredi, et à la demande |
| Agenda | Calendrier du Mac, en lecture seule, uniquement les calendriers que tu choisis |
| Étape 3 | On commence par « retenir depuis une autre app », Siri ensuite |
| Nom | « Ben Le Clone » à l'écran, `BenLeClone` pour le dossier et les commandes |
| Identité visuelle | Logo « bc », avatars, couleurs, polices et règles : `identite/README.md`. Valeurs : `identite/tokens.json` |
| Dépôt GitHub | S'appelle `BenLeClone`. Public, aucune donnée personnelle dedans, à part ton portrait dessiné |

## 8. Quel document pour quoi

| Tu veux… | Ouvre |
|---|---|
| Savoir ce que Ben Le Clone fait ou fera | Ce dossier |
| Lui donner un ordre, ou créer un raccourci | « Commandes et raccourcis », onglet **Référentiel** |
| Choisir, lancer ou créer un skill | « Skills de Ben Le Clone », onglet **Référentiel** |
| Le faire progresser | « Amélioration continue », onglet **Référentiel** |
| Savoir comment faire quelque chose | Le mode d'emploi, onglet **Aide** |
| Connaître l'ordre des travaux et les risques | Le plan d'action, onglet **Référentiel** |
| Installer sur un serveur, ou utiliser l'API | `cerveau/README.md` |
| Envoyer l'app iPhone sur TestFlight | `ios/README.md` |

## Historique

| Version | Date | Changements |
|---|---|---|
| 2.4 | 30/12/2026 | Fonction 22 (où j'en suis) livrée |
| 2.3 | 30/12/2026 | Dixième skill : Passer une recette |
| 2.2 | 30/12/2026 | Fonction 7 (agenda) livrée |
| 2.1 | 30/12/2026 | Avatars de Ben et du clone, système visuel complet |
| 2.0 | 30/12/2026 | Rôle recentré : secrétaire et manager de ta connaissance. Fonctions 15 à 21 livrées |
| 1.3 | 30/12/2026 | Raccourcis, neuvième skill ; les phrases et le catalogue des skills ont leur propre document |
| 1.2 | 30/12/2026 | Nom « Ben Le Clone », identité visuelle, choix pour l'étape 3 et l'agenda |
| 1.1 | 30/12/2026 | Dépôt GitHub renommé |
| 1.0 | 30/12/2026 | Première version |
