# BLC — Mode d'emploi de BenLeClone — v1.2 — INT

| Version | Date | Concerne |
|---|---|---|
| **1.2** | 30/12/2026 | Version légère pour Mac |

BenLeClone est ta mémoire numérique. Tu lui dis quoi retenir, il le retrouve quand tu en as besoin. Tout reste sur ton Mac.

**Pour l'ouvrir :** [http://localhost:8787](http://localhost:8787), depuis ce Mac uniquement. Il démarre tout seul avec ta session.

**À savoir :** seule une ligne qui commence par **✓** prouve que quelque chose a été enregistré.

## 1. Retenir

**Depuis l'onglet Discuter**, commence ta phrase par « Retiens » :

- `Retiens que Léa préfère les réunions le matin`
- `Retiens cette décision : on garde le nom BenLeClone`

Tu peux préciser le type à la place de « décision » : préférence, fait, procédure ou note.

**Depuis Chrome**, avec l'extension :

- sélectionne un texte, clic droit, **Retenir dans BenLeClone**. « OK » s'affiche sur l'icône si c'est fait, « ! » en cas d'échec ;
- ou clique sur l'icône pour écrire une note et choisir son projet et son type.

**Conseils**

- Une seule idée par souvenir, compréhensible dans six mois.
- Écris « le 15 janvier 2027 » plutôt que « mardi prochain ».
- N'enregistre ni mot de passe ni numéro de carte. BenLeClone refuse les plus évidents, mais pas tous.

Si tu enregistres deux fois la même phrase, il répond « Déjà connu ». Si un souvenir très proche existe, il te le signale.

## 2. Retrouver

- **Onglet Discuter** : pose ta question, par exemple `Qu'est-ce que j'ai décidé pour le nom ?`. Il affiche jusqu'à 5 souvenirs proches.
- **Onglet Mémoire** : tape quelques mots. Il affiche jusqu'à 30 souvenirs, avec leur type, leur projet et leur date.
- **Extension Chrome** : le champ de recherche fait la même chose, sans quitter ta page.

Il cherche par mots et par sens : « vélo » peut retrouver « bicyclette ». Il montre toujours ce qu'il a de plus proche, même quand ce n'est pas la réponse : à toi de juger.

Une question qui contient « tâche » ou « à faire » affiche ta liste de tâches.

**Corriger ou effacer un souvenir** : cherche-le dans l'onglet Mémoire. Sous chaque résultat :

- **Corriger** : modifie le texte, puis **Enregistrer**. L'ancienne version est gardée dans la base.
- **Effacer** : supprime le souvenir pour de bon, après confirmation. Ce bouton n'apparaît qu'avec une clé administrateur. Le texte reste dans les sauvegardes des jours précédents, jusqu'à leur remplacement (partie 7).

## 3. Tâches

**Dicter une tâche** dans l'onglet Discuter :

- `Tâche : appeler Léa pour demain`
- `Tâche : payer l'assurance avant le 15/01`
- `Tâche : ranger le bureau`

Dates comprises, à placer en fin de phrase : aujourd'hui, demain, après-demain, un jour de la semaine, `15/01`, `15/01/2027`. Un jour de la semaine désigne toujours le prochain.

**Ou les saisir** dans l'onglet Tâches, avec un calendrier pour la date.

**Voir la liste** : onglet Tâches, ou demande `Mes tâches ?`. Les plus urgentes sont en haut.

**Changer la date** : dans l'onglet Tâches, clique sur **Reporter** (ou **Dater** si elle n'a pas de date), choisis le jour, puis **Changer la date**. BenLeClone compte les reports : au bout de 3, le rappel te demande s'il faut la découper ou l'abandonner.

**Les finir** : dans l'onglet Tâches, clique sur **Terminée** ou **Abandonner**. La tâche disparaît de la liste, et il n'y a pas de bouton pour revenir en arrière.

## 4. Rappels

Une notification s'affiche sur ton Mac à **8 h 30** et à **18 h**, s'il y a des tâches pour aujourd'hui ou en retard. Sinon, rien. Une tâche sans date n'est jamais rappelée. Si le Mac dormait, tu reçois seulement le dernier rappel manqué, au réveil.

**Essayer maintenant**, dans l'application Terminal :

```bash
~/BenLeClone/benleclone rappel
```

Rien ne s'affiche ? Ouvre Réglages Système > Notifications > **Éditeur de script**, puis autorise les notifications.

**Changer les heures** : ouvre les réglages, modifie la ligne `RAPPELS`, enregistre.

```bash
open -e ~/BenLeClone/reglages.txt
```

Laisse `RAPPELS=` vide pour ne plus rien recevoir. Applique ensuite le changement :

```bash
~/BenLeClone/benleclone clients
```

## 5. À valider

Un outil branché à BenLeClone ne peut pas effacer un souvenir : il peut seulement proposer de l'oublier. La proposition arrive dans l'onglet **À valider**, avec sa raison.

- **Oublier** : le souvenir ne sort plus dans les recherches. Il reste archivé dans la base.
- **Garder** : rien ne change.

Cet onglet n'apparaît qu'avec une clé administrateur. **Aujourd'hui, il est normal qu'il soit vide** : aucun outil branché ne propose encore d'oublis.

## 6. Clés d'accès

Une clé ouvre ta mémoire. **Crée-en une par appareil ou par outil** : si tu en perds une, tu coupes celle-là sans toucher aux autres.

| Droit | Permet de |
|---|---|
| `lecture` | Chercher et consulter |
| `ecriture` | Retenir et gérer les tâches |
| `admin` | Valider les oublis et effacer. À garder pour toi |

**Créer une clé** (elle ne s'affiche qu'une fois, range-la dans ton gestionnaire de mots de passe) :

```bash
~/BenLeClone/benleclone cle telephone lecture,ecriture
```

**Voir les clés existantes** et leur dernière utilisation :

```bash
~/BenLeClone/benleclone clients
```

**Couper une clé**, tout de suite et définitivement :

```bash
~/BenLeClone/benleclone revoquer telephone
```

Un nom ne sert qu'une fois : pour remplacer « telephone », crée par exemple « telephone2 ».

**Tu as perdu ta clé administrateur ?** Coupe-la, puis crées-en une autre :

```bash
~/BenLeClone/benleclone cle ben2 lecture,ecriture,admin
```

## 7. Sauvegardes et changement de machine

**Automatique** : une copie par jour dans `~/BenLeClone/sauvegardes`, actualisée toutes les heures. Les 14 derniers jours sont gardés.

**Attention :** ces copies sont sur le même Mac et ne sont pas chiffrées. Si le Mac est perdu, elles le sont aussi. Copie-les de temps en temps sur un disque externe, ou utilise Time Machine.

**Faire une copie maintenant** (choisis un nom de fichier qui n'existe pas encore) :

```bash
~/BenLeClone/benleclone exporter ~/Desktop/memoire.json
```

**Changer de Mac** : installe BenLeClone sur le nouveau, copie le fichier dessus, puis, avant d'y enregistrer quoi que ce soit :

```bash
~/BenLeClone/benleclone importer ~/Desktop/memoire.json
```

Les clés ne sont pas copiées : le nouveau Mac a les siennes. Pour passer sur un serveur, suis le fichier `cerveau/README.md` du dépôt.

**Revenir à une ancienne copie** sur ce Mac. Les données actuelles sont mises de côté, pas effacées. Remplace la date par celle voulue :

```bash
launchctl bootout gui/$UID/fr.champly.benleclone; sleep 3; mv ~/BenLeClone/donnees ~/BenLeClone/donnees-ancien
```

```bash
~/BenLeClone/benleclone importer ~/BenLeClone/sauvegardes/benleclone-2026-12-30.json
```

Tes anciennes clés ne marchent plus après cette opération : recrée-les (partie 6).

## 8. Mise à jour et dépannage

**Mettre à jour** : ta mémoire, tes clés et tes réglages sont conservés. Il faut 2,5 Go libres pendant l'opération.

```bash
curl -fsSL https://raw.githubusercontent.com/benchamply-cmyk/Clone-Champly/main/cerveau/installer-mac.sh | bash
```

Ouvre ensuite `chrome://extensions` et clique sur la flèche de rechargement de l'extension BenLeClone.

| Problème | Que faire |
|---|---|
| La page ne s'ouvre pas | Lance `~/BenLeClone/benleclone clients` : cela redémarre BenLeClone |
| « Clé absente, inconnue ou révoquée » | Vérifie la clé collée, ou crées-en une autre (partie 6) |
| « Cette clé n'a pas le droit… » | Utilise une clé avec le bon droit (partie 6) |
| « Le nom a déjà servi » | Choisis un autre nom de clé, par exemple « telephone2 » |
| « BenLeClone est déjà ouvert » | Attends 10 secondes et relance la commande |
| Pas de notification | Vois la partie 4 |
| L'extension affiche « ! » | Ouvre-la et vérifie l'adresse et la clé dans **Réglages** |
| Il ne retrouve pas un souvenir | Essaie d'autres mots dans l'onglet Mémoire |

**Toujours bloqué ?** Affiche la fin du journal :

```bash
tail -20 ~/BenLeClone/journal.txt
```

## 9. Ce qu'il ne fait pas encore

- **Répondre avec ses propres phrases** : sans modèle de langage, il montre ce qu'il trouve sans l'expliquer.
- **Annuler un effacement, ou revenir à l'ancienne version d'un souvenir depuis la page.**
- **Modifier le texte d'une tâche.** En attendant, abandonne-la et recrée-la.
- **Fonctionner sur ton téléphone** ou hors de ce Mac : il faudra un serveur.
- **Lire Notion, Drive, GitHub, tes mails ou ton agenda.**
- **Gérer ton compte Claude** : tes chats et tes projets Claude restent à gérer dans Claude.
- **Faire le bilan de ta semaine** ou trier la mémoire tout seul.

## Historique

| Version | Date | Changements |
|---|---|---|
| 1.2 | 30/12/2026 | Corriger et effacer un souvenir, reporter une tâche depuis la page |
| 1.1 | 30/12/2026 | Commande de mise à jour plus courte |
| 1.0 | 30/12/2026 | Première version |
