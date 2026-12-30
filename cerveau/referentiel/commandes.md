# BLC — Commandes et raccourcis — v1.0 — INT

| Version | Date | Concerne |
|---|---|---|
| **1.0** | 30/12/2026 | Tout ce que tu peux écrire à Ben Le Clone pour lui donner un ordre |

Écris une phrase ou son raccourci dans l'onglet Discuter : le résultat est le même. `/` seul affiche tous tes raccourcis.

## 1. Raccourcis

Remplace `…` par ton texte.

### Enregistrer

| Raccourci | Ce qu'il écrit pour toi | Exemple |
|---|---|---|
| `/r …` | `Retiens : …` | `/r Léa préfère le matin` |
| `/d …` | `Retiens cette décision : …` | `/d on garde ce nom #Flemme` |
| `/pref …` | `Retiens cette préférence : …` | `/pref réponses courtes` |
| `/t …` | `Tâche : …` | `/t appeler Léa demain` |
| `/a …` | `Tâche : Amélioration : …` | `/a il ne comprend pas « mes rendez-vous »` |

### Voir

| Raccourci | Ce qu'il écrit pour toi |
|---|---|
| `/jour` | `Point du jour` |
| `/go` | `Par quoi je commence ?` |
| `/semaine` | `Bilan de la semaine` |
| `/taches` | `Mes tâches ?` |
| `/projets` | `Mes projets ?` |
| `/projet …` | `Où en est … ?` |
| `/routines` | `Mes routines ?` |
| `/skills` | `Skills ?` |
| `/montre …` | `Montre …` |
| `/aide` | `Montre Commandes et raccourcis` |

### Agir

| Raccourci | Ce qu'il écrit pour toi |
|---|---|
| `/lance …` | `Lance …` |
| `/verif` | `Vérifie mes infos` |
| `/verif …` | `Vérifie que …` |
| `/annule` | `Annule` |

## 2. Phrases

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
| `Annule` | Défait ta dernière action, pendant 24 heures |

`Mes tâches ?`, `Mes projets ?`, `Où en est Flemme ?` ou toute autre question : il montre ce qu'il trouve.

## 3. Précisions utiles

- **Ranger dans un projet** : termine par `#` et son nom, avec ou sans raccourci. Le projet doit exister.
- **Dater une tâche** : termine par `aujourd'hui`, `demain`, `après-demain`, un jour de la semaine, `15/01` ou `15/01/2027`.
- **Répéter** : `Chaque jour :`, `Chaque jour ouvré :`, `Chaque lundi :`, `Chaque mois :` ou `Le 5 de chaque mois :`.
- **Preuve** : seule une ligne qui commence par ✓ confirme un enregistrement.

## 4. Créer tes raccourcis

Dépose dans ton dossier `documents` un fichier `mes-raccourcis.md` comme celui-ci. Il est lu en une minute environ. À nom égal, le tien remplace celui d'ici.

```text
# Mes raccourcis

| Raccourci | Phrase |
|---|---|
| `/reu …` | `Lance Préparer une réunion pour …` |
| `/achat …` | `Tâche : acheter … #Maison` |
```

Un raccourci abrège une phrase que Ben Le Clone comprend déjà. Il n'ajoute pas de nouvelle fonction.

## 5. Dans le Terminal du Mac

Chaque commande commence par `~/BenLeClone/benleclone`. Le détail est dans le mode d'emploi, à la partie indiquée.

| Commande | Effet | Partie |
|---|---|---|
| `rappel` | Affiche une notification d'essai | 4 |
| `iphone <nom>` | Lie un iPhone | 6 |
| `github` | Range la clé GitHub en lecture seule | 3 |
| `github-oublier` | Oublie la clé GitHub | 3 |
| `import-claude <fichiers>` | Reprend un export Claude | 3 |
| `cle <nom> <droits>` | Crée une clé d'accès | 6 |
| `clients` | Liste les clés | 6 |
| `revoquer <nom>` | Coupe une clé | 6 |
| `sauvegarde-vers <lieu>` | Choisit où sauvegarder | 7 |
| `sauvegarde` | Sauvegarde tout de suite | 7 |
| `sauvegarde-code` | Copie le code de secours | 7 |
| `sauvegarde-essai` | Vérifie que tout se recharge | 7 |
| `sauvegarde-oublier <lieu>` | Arrête une destination | 7 |
| `restaurer <fichier>` | Recharge une sauvegarde chiffrée | 7 |
| `exporter <fichier>` | Copie la mémoire, non chiffrée | 7 |
| `importer <fichier>` | Recharge cette copie | 7 |

## Historique

| Version | Date | Changements |
|---|---|---|
| 1.0 | 30/12/2026 | Première version, avec les raccourcis |
