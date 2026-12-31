# BLC — Skills de Ben Le Clone — v1.2 — INT

| Version | Date | Concerne |
|---|---|---|
| **1.2** | 30/12/2026 | Les méthodes que Ben Le Clone transforme en tâches |

Un skill est une liste d'étapes écrite dans un fichier. Quand tu le lances, chaque étape devient une tâche, avec sa date. Ben Le Clone ne fait pas les étapes à ta place : il te les rappelle.

## 1. Catalogue

| N° | Skill | Quand s'en servir | Ce que tu obtiens | Étapes |
|---|---|---|---|---|
| S1 | Démarrer un projet | Tu as une idée à cadrer | Un but, une petite version et un prochain pas | 6 |
| S2 | Clore un projet | C'est fini, ou tu arrêtes | Rien ne traîne, et trois leçons gardées | 6 |
| S3 | Préparer une réunion | Avant un rendez-vous qui doit décider | Un objectif, trois questions et un compte rendu | 5 |
| S4 | Prendre une décision | Tu hésites entre plusieurs options | Un choix, avec sa raison en mémoire | 5 |
| S5 | Débloquer une tâche | Tu la reportes depuis longtemps | Une première action de 15 minutes, ou un abandon assumé | 4 |
| S6 | Revue de la semaine | Le vendredi | Des tâches à jour et trois résultats pour la suite | 6 |
| S7 | Publier une version | Avant de mettre en ligne un site ou une app | Une version vérifiée, avec un retour en arrière possible | 7 |
| S8 | Trier des documents | Un dossier devient illisible | Une seule version de référence par document | 7 |
| S9 | Amélioration continue | Une fois par mois | Un défaut de Ben Le Clone corrigé, ou un skill retiré | 6 |
| S10 | Passer une recette | Une version est prête à être essayée | Une décision de publier ou non, avec les défauts notés | 7 |

## 2. S'en servir

| Tu veux | Écris | Raccourci |
|---|---|---|
| Voir la liste | `Skills ?` | `/skills` |
| Lire un skill avant de le lancer | `Montre Prendre une décision` | `/montre prendre une décision` |
| Le lancer | `Lance Prendre une décision` | `/lance prendre une décision` |
| Le lancer dans un projet | `Lance Prendre une décision pour Flemme` | `/lance prendre une décision pour Flemme` |
| Tout défaire | `Annule` | `/annule` |

Relancer un skill n'ajoute pas les étapes encore ouvertes.

## 3. Lequel choisir

- Tu ne sais pas par où commencer : ce n'est pas un skill, écris `/go`.
- Tu veux un plan, un audit, un compte rendu ou un planning : ce sont des fonctions, il les fait lui-même. Vois « Commandes et raccourcis ».
- Une seule tâche coince : S5. Tout le projet est flou : S1.
- Tu repousses un choix : S4. Le choix dépend d'autres personnes : S3.
- Tu dois savoir si une version est bonne : S10. Elle l'est, tu la mets en ligne : S7.
- Un projet ne sert plus : S2, plutôt que de le laisser en pause.

## 4. Créer un skill

Dépose un fichier `.md` dans ton dossier `documents`. Des cases à cocher suffisent à en faire un skill.

```text
# Préparer un voyage

Pour partir sans rien oublier.

## Étapes

- [ ] Réserver le train (J+0)
- [ ] Prévenir la personne qui garde le chat (J+1)
- [ ] Faire la valise (J+5)
```

`(J+1)` veut dire « demain », et reste facultatif.

## 5. Un bon skill

- Il sert au moins trois fois par an. Sinon, une simple tâche suffit.
- Il a 4 à 7 étapes. Au-delà, il y a deux skills.
- Chaque étape commence par un verbe et dit quand elle est finie.
- Il se termine par une trace : une décision retenue, un prochain pas ou un document.
- Son titre dit la situation, pour le retrouver sans réfléchir.

## Historique

| Version | Date | Changements |
|---|---|---|
| 1.2 | 30/12/2026 | S10, Passer une recette |
| 1.1 | 30/12/2026 | Différence avec ce que Ben Le Clone fait lui-même |
| 1.0 | 30/12/2026 | Première version : les huit skills livrés, et S9 |
