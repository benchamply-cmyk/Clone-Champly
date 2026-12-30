# BLC — Mode d'emploi de Ben Le Clone — v4.0 — INT

| Version | Date | Concerne |
|---|---|---|
| **4.0** | 30/12/2026 | Version légère pour Mac et app iPhone |

Ben Le Clone est ton secrétaire et le gardien de ta mémoire. Il lit tes chats et tes documents, liste tes tâches, prépare tes plannings et tes plans d'action, contrôle et corrige tes fichiers. Tout reste sur ton Mac.

**Une journée avec lui :**

| Moment | Écris | Tu obtiens |
|---|---|---|
| À tout moment | `/ou` | Où tu en es sur chaque projet, et par quoi commencer |
| Le matin | `/jour` | Le retard, le jour même, tes projets |
| Pour t'organiser | `/planning` | Une répartition de tes tâches, jour par jour, autour de tes rendez-vous |
| Avant un rendez-vous | `Prépare mon prochain rendez-vous` | Ce que ta mémoire en sait |
| Après un chat Claude | `/chat 1` | Ta demande, tes choix et ce qui reste à faire |
| Avant d'avancer sur un projet | `/plan Flemme` | Un plan d'action daté, dans un fichier |
| Le vendredi | `/semaine`, puis `/audit` | Le bilan, et ce qui cloche |

**Pour l'ouvrir :** [http://localhost:8787](http://localhost:8787), depuis ce Mac uniquement. Sur iPhone, utilise l'app (partie 6). Il démarre tout seul avec ta session.

**Ce qu'il sait faire, ce qui est prévu et le sens des mots :** onglet **Référentiel**, « Dossier du projet », en haut de la liste.

**Aller plus vite :** écris `/` dans Discuter pour voir tes raccourcis. `/t appeler Léa demain` ajoute une tâche, `/jour` donne le point du jour. Tout est dans « Commandes et raccourcis », onglet **Référentiel**, avec la façon de créer les tiens.

**Quelque chose coince ?** Note-le avec `/a` et ta remarque. Une fois par mois, `/lance amélioration continue` t'aide à choisir quoi corriger.

**À savoir :** seule une ligne qui commence par **✓** prouve que quelque chose a été enregistré.

## 1. Retenir

**Depuis l'onglet Discuter**, commence ta phrase par « Retiens » :

- `Retiens que Léa préfère les réunions le matin`
- `Retiens cette décision : on garde le nom BenLeClone`

Pour ranger dans un projet existant, termine par `#` et son nom : `Retiens que Léa valide les maquettes #Flemme`.

Tu peux préciser le type à la place de « décision » : préférence, fait, procédure ou note.

**Depuis Chrome**, avec l'extension :

- sélectionne un texte, clic droit, **Retenir dans Ben Le Clone**. « OK » s'affiche sur l'icône si c'est fait, « ! » en cas d'échec ;
- ou clique sur l'icône pour écrire une note et choisir son projet et son type.

**Conseils**

- Une seule idée par souvenir, compréhensible dans six mois.
- Écris « le 15 janvier 2027 » plutôt que « mardi prochain ».
- N'enregistre ni mot de passe ni numéro de carte. Ben Le Clone refuse les plus évidents, mais pas tous.

Si tu enregistres deux fois la même phrase, il répond « Déjà connu ». Si un souvenir très proche existe, il te le signale.

## 2. Retrouver

- **Onglet Discuter** : pose ta question, par exemple `Qu'est-ce que j'ai décidé pour le nom ?`. Il affiche jusqu'à 5 souvenirs proches.
- **Onglet Mémoire** : tape quelques mots. Il affiche jusqu'à 30 souvenirs, avec leur type, leur projet et leur date.
- **Extension Chrome** : le champ de recherche fait la même chose, sans quitter ta page.

Il cherche par mots et par sens : « vélo » peut retrouver « bicyclette ». Il montre toujours ses souvenirs les plus proches, même quand ce n'est pas la réponse : à toi de juger.

Une question qui contient « tâche » ou « à faire » affiche ta liste de tâches, sauf si elle commence par « Comment ». Ajoute le nom d'un projet pour ne voir que les siennes.

`Où en est Flemme ?` affiche l'état du projet, et `Mes projets ?` la liste avec les points à surveiller.

### Tes chats

Ben Le Clone garde tes chats Claude en entier et les lit pour toi. Pour les lui donner : partie 3, « Reprendre tes anciens chats Claude ».

- `Mes chats ?` les liste, le plus récent d'abord, avec un numéro.
- `Lis le chat 1` montre ta demande, tes choix repérés, ce qui reste à faire et le résumé écrit par Claude. Tu peux aussi donner le titre, ou écrire `Lis le dernier chat`.
- `Ajoute les tâches du chat 1` transforme ce qui reste à faire en tâches sans date. Termine par `#Flemme` pour les ranger dans un projet. `Annule` les retire toutes.
- `Cherche dans mes chats : logo` montre les passages qui en parlent.

Il repère les choix à des mots comme « on garde », « je valide » ou « go merge », et le reste à faire aux listes de la fin. Il peut en oublier ou se tromper : relis avant d'ajouter. Une ligne qui ressemble à un mot de passe est masquée.

### Tes documents

Ben Le Clone lit aussi des fichiers. Quand l'un d'eux répond à ta question, il affiche le passage et le nom du document.

**Ajouter les tiens** : dépose tes fichiers `.md`, `.txt` ou `.pdf` dans ce dossier. Ils sont lus en une minute environ. Tu peux créer des sous-dossiers.

```bash
open ~/BenLeClone/documents
```

L'onglet **Référentiel** les montre tous, avec les fiches et les listes d'étapes livrées avec Ben Le Clone. **Relire le dossier** le met à jour tout de suite.

- Si tu modifies ou supprimes un fichier, Ben Le Clone suit. Le fichier reste l'original.
- Un fichier qui semble contenir un mot de passe, un PDF scanné ou un fichier de plus de 20 Mo n'est pas lu. L'onglet dit pourquoi.
- `Montre Nommer et versionner ses documents` affiche un document dans Discuter.

### Vérifier une information

- `Vérifie mes infos` compare tes souvenirs, tes documents, tes tâches et tes projets, et montre ce qui se contredit.
- `Vérifie que le lancement est prévu le 12 mars` montre les sources d'accord et celles qui disent autre chose.

Ben Le Clone compare des phrases qui se ressemblent : dates, montants, versions, « oui » contre « non ». Il ne sait pas laquelle est vraie, et une phrase tournée autrement peut lui échapper. Tu tranches dans l'onglet **À valider** (partie 5).

### Contrôler avec un audit

- `Audit` passe tout en revue : tâches, projets, documents, sauvegardes et écarts entre tes sources.
- `Audit de Flemme` ne regarde qu'un projet, et `Audit de mes documents` que tes fichiers.
- `Audit de` suivi du titre d'un document contrôle ce fichier.

Le résultat est classé : à traiter d'abord, à compléter, à ranger. Chaque point dit quoi faire. Il voit par exemple un projet sans but, une tâche en double, un montant sans HT ni TTC, une date passée ou un nom de fichier sans version. Il ne juge pas le fond.

### Corriger, ranger, effacer

**Corriger ou effacer un souvenir** : cherche-le dans l'onglet Mémoire. Sous chaque résultat :

- **Corriger** : modifie le texte, puis **Enregistrer**. L'ancienne version est gardée dans la base.
- **Ranger** : place le souvenir dans un projet, ou l'en sort.
- **Effacer** : supprime le souvenir pour de bon, après confirmation. **Annuler** n'y peut rien. Ce bouton n'apparaît qu'avec une clé administrateur. Pour un chat, sa copie complète part avec. Le texte reste dans les sauvegardes des jours précédents, jusqu'à leur remplacement (partie 7). D'un souvenir importé de Claude, Ben Le Clone garde une empreinte, sans le texte, pour ne pas le ramener à l'import suivant.

## 3. Tâches et projets

### Tâches

**Savoir quoi faire** : dans Discuter, écris

- `Où j'en suis ?` : chaque projet « en cours », avec ce qui est fait, la suite et ce qui bloque ;
- `Point du jour` : tes rendez-vous, ce qui est en retard, ce qui est pour aujourd'hui et tes projets en cours ;
- `Par quoi je commence ?` : la tâche à faire en premier, et pourquoi ;
- `Bilan de la semaine` : ce que tu as terminé et décidé en 7 jours, ce qui bloque et ce qui arrive. Une notification te le rappelle le vendredi (partie 4).

**Dicter une tâche** dans l'onglet Discuter :

- `Tâche : appeler Léa pour demain`
- `Tâche : payer l'assurance avant le 15/01`
- `Tâche : relancer Paul pour lundi #Flemme`
- `Tâche : ranger le bureau`

Dates comprises, à placer en fin de phrase : aujourd'hui, demain, après-demain, un jour de la semaine, `15/01`, `15/01/2027`. Un jour de la semaine désigne toujours le prochain.

**Ou les saisir** dans l'onglet Tâches, avec un calendrier pour la date et le choix du projet.

**Voir la liste** : onglet Tâches, ou demande `Mes tâches ?`. Elles sont groupées : en retard, aujourd'hui, 7 prochains jours, plus tard, sans date. `Mes tâches pour Flemme ?` ne montre qu'un projet.

**Changer la date** : dans l'onglet Tâches, clique sur **Reporter** (ou **Dater** si elle n'a pas de date), choisis le jour, puis **Changer la date**. Ben Le Clone compte les reports : au bout de 3, le rappel te demande s'il faut la découper ou l'abandonner.

**Modifier** : dans l'onglet Tâches, ce bouton change le texte, la date, le projet ou la priorité. Vide la date pour ne plus en avoir.

**Les finir** : dans l'onglet Tâches, clique sur **Terminée** ou **Abandonner**. La tâche disparaît de la liste.

### Planning

1. Écris `Planning ?`. Ben Le Clone garde les dates que tu as fixées, puis répartit les tâches en retard et sans date sur les deux prochaines semaines, du lundi au vendredi, les plus urgentes d'abord. Rien n'est encore changé.
2. Si cela te va, écris `Applique le planning`. Les tâches marquées « proposé » reçoivent leur date. `Annule` remet les dates d'avant.

Il met trois tâches par jour au plus. Pour changer : `Planning avec 5 tâches par jour`. Il laisse de côté les projets en pause.

Si ton agenda est relié (ci-dessous), deux heures de rendez-vous entre 8 h et 19 h prennent la place d'une tâche, et une journée entière ne reçoit rien. Les jours fériés comptent si tu suis leur calendrier.

### Relier ton agenda

Ben Le Clone lit l'app Calendrier de ton Mac, donc aussi iCloud, Google ou Outlook s'ils y sont. Il ne crée, ne modifie et n'efface aucun rendez-vous.

1. Écris `Mes calendriers ?`. La première fois, macOS demande l'accès pour « Agenda Ben Le Clone » : accepte l'accès complet, c'est le seul qui permet de lire.
2. Écris `Suis les calendriers 1, 3`, avec les numéros affichés. Cette liste remplace la précédente.

Ensuite :

- `Mon agenda ?` montre les 7 prochains jours. `Mon agenda aujourd'hui` et `Mes rendez-vous de demain` marchent aussi.
- `Prépare mon prochain rendez-vous`, ou `Prépare mon rendez-vous avec Léa`, montre ce que ta mémoire, tes documents et tes chats en disent.
- `Ne suis plus mon agenda` oublie tes choix et les rendez-vous lus.

Seuls les calendriers choisis sont lus : titre, heure et lieu, sur deux semaines. Ces informations restent sur le Mac. Elles ne vont ni dans les sauvegardes, ni sur l'iPhone, ni dans « Copier pour Claude ». Seule exception : si tu écris `Crée un planning`, tes rendez-vous sont dans ce fichier, qui est sauvegardé comme tes documents.

### Créer un document

| Écris | Le fichier contient |
|---|---|
| `Crée un plan d'action pour Flemme` | But, actions classées et datées, blocages, décisions, pistes vues dans tes chats |
| `Crée un plan d'action` | La même chose pour tous tes projets « en cours » |
| `Crée un planning` | Tes deux prochaines semaines |
| `Crée un audit pour Flemme` | L'audit du projet |
| `Crée une fiche projet pour Flemme` | État, tâches, décisions, documents et chats |
| `Crée un compte rendu du chat 1` | Demande, résumé, décisions, reste à faire |
| `Crée un document sur le salon` | Ce que ta mémoire, tes documents et tes chats en disent |

Les fichiers arrivent dans `documents/crees`, avec un nom comme `FLE — Plan d'action Flemme — v1.0 — INT.md`. Le refaire crée la version suivante : l'ancienne reste.

Ben Le Clone assemble ce qu'il connaît, il n'invente pas : ce qui manque est marqué « À compléter ». `Annule` n'efface pas un fichier : retire-le toi-même du dossier.

### Corriger un document

- `Corrige devis salon` retire les fautes de forme : espaces, ponctuation, guillemets, mots répétés et une vingtaine de fautes courantes. Il liste aussi ce que toi seul peux corriger.
- `Corrige devis salon : remplace « mars » par « avril »` change un mot partout dans le document.

L'original n'est jamais modifié : la correction est un nouveau fichier, avec la version suivante. Seuls les `.md` et `.txt` de ton dossier `documents` se corrigent. Ce n'est pas un correcteur d'orthographe complet.

### Annuler

Après une action, un bouton **Annuler** apparaît en bas de la page et dit ce qu'il va défaire. Dans Discuter, écris `Annule`. Recommence pour remonter plus loin, jusqu'à 24 heures en arrière.

- Cela marche pour les tâches, les souvenirs, les projets, les routines, les bilans collés et les listes d'étapes, qui se défont en une fois.
- Cela ne marche pas pour un effacement, un écart marqué « C'est normal », le choix des dépôts GitHub, un import, ni ce qui vient de l'iPhone.
- Si l'élément a changé depuis, Ben Le Clone refuse plutôt que d'écraser. Chaque clé n'annule que ses propres actions.

### Tâches qui reviennent

Dans Discuter, écris le rythme, deux-points, puis la tâche :

- `Chaque lundi : préparer la semaine`
- `Tous les jours : lire mon point du jour`
- `Chaque jour ouvré : relever le courrier` (du lundi au vendredi)
- `Le 5 de chaque mois : envoyer les factures #Flemme`

La tâche apparaît le jour venu. Si la précédente n'est pas finie, il n'en ajoute pas une deuxième. Les routines sont en bas de l'onglet Tâches, avec **Arrêter**. Celles d'un projet en pause ou terminé s'arrêtent avec lui.

### Skills : ses listes d'étapes

Ben Le Clone connaît dix méthodes, par exemple Démarrer un projet, Préparer une réunion ou Prendre une décision. Écris `Skills ?` pour la liste. Le document « Skills de Ben Le Clone » aide à choisir.

`Lance Préparer une réunion pour Flemme` ajoute chaque étape à tes tâches, avec ses dates. Tu peux aussi cliquer sur **Lancer** dans l'onglet Référentiel. La relancer n'ajoute pas les étapes encore ouvertes.

**Créer la tienne** : dépose dans ton dossier `documents` un fichier `.md` avec un titre et des lignes comme celles-ci. `(J+2)` veut dire « dans deux jours » et reste facultatif.

```text
# Préparer un voyage
- [ ] Réserver le train
- [ ] Faire la valise (J+2)
```

### Tâches créées toutes seules

Pour tes projets « en cours » seulement, Ben Le Clone ajoute une tâche quand :

- le projet n'a pas de prochain pas ;
- il n'a pas bougé depuis 14 jours ;
- une PR attend depuis plus de 7 jours, si tu suis ton code.

Il en garde cinq ouvertes au maximum. Quand la situation est réglée, il retire la tâche. Si tu l'abandonnes, il n'insiste pas tant que la situation dure.

**Pour les arrêter**, ajoute la ligne `AUTOMATISMES=non` dans tes réglages, ou remplace `oui` par `non` si elle existe, puis applique le changement comme pour les heures de rappel (partie 4). Tes routines continuent.

### Projets

La page s'ouvre sur l'onglet **Projets**. Il montre où tu en es, de haut en bas.

**1. Maintenant, une seule chose** : la tâche la plus urgente, et pourquoi.

- **C'est fait** la termine et montre la suivante.
- **Commencer 10 min** la marque comme commencée et lance un compte à rebours sur la page. Rien ne sonne, et fermer ou recharger la page l'arrête.
- **Trop gros** te demande le tout premier geste, faisable en 10 minutes. Il devient une tâche du jour et passe devant ; la grosse tâche reste ouverte.

Une tâche commencée passe avant les autres, pour finir ce qui est entamé.

**2. Tes projets « en cours »**, une carte chacun :

| Sur la carte | Ce que c'est |
|---|---|
| **Fait (7 j)** | Tâches terminées, PR fusionnées et décisions des 7 derniers jours |
| **Ensuite** | Le prochain pas, ou à défaut la première tâche |
| **Bloque** | Ce qui demande ton attention |

L'étiquette dit « à débloquer », « avance » ou « calme » (rien d'enregistré en 7 jours). « Rien d'enregistré » ne veut pas dire que tu n'as rien fait : il ne voit que ce qui est noté chez lui, ou sur GitHub si tu suis ton code.

**3. Les autres** : en pause, idées et terminés.

Un projet est « à débloquer » quand :

- une tâche est en retard ;
- un projet « en cours » n'a pas de prochain pas ;
- un projet « en cours » n'a pas bougé depuis 14 jours ;
- une PR attend depuis plus de 7 jours, si tu suis ton code (plus bas).

Clique sur **Ouvrir** pour voir ses tâches, ses décisions et ses chats Claude, et sur **Modifier** pour changer son statut, son but ou son prochain pas. Mets « en pause » ce que tu ne suis pas en ce moment : cela calme les alertes.

Tu peux aussi écrire dans Discuter : `Prochain pas de Flemme : envoyer le devis`.

### Travailler avec Claude

Ben Le Clone ne se connecte pas à Claude : c'est toi qui fais passer les informations, par copier-coller.

1. Dans le projet, clique sur **Copier pour Claude**, puis colle le texte au début de ton chat. Il contient l'état du projet, ses tâches, ses décisions et ses notes : **ce que tu colles part chez Claude**.
2. Travaille normalement. À la fin, écris `bilan` : Claude répond avec un résumé dans le bon format.
3. Copie ce résumé, reviens dans le projet et clique sur **Coller un bilan**, puis **Vérifier**. Ben Le Clone montre ce qui va changer.
4. Clique sur **Tout enregistrer**. Les tâches, les décisions et le prochain pas sont à jour.

### Suivre ton code sur GitHub

C'est facultatif et éteint par défaut. Ben Le Clone lit les titres des PR et des derniers commits, leurs dates et le nombre de tickets ouverts. Il ne lit pas ton code et ne modifie rien sur GitHub.

**1. Crée une clé en lecture seule** sur [GitHub](https://github.com/settings/personal-access-tokens/new) :

- **Resource owner** : ton compte. **Expiration** : 90 jours par exemple.
- **Repository access** : **Only select repositories**, puis choisis tes dépôts.
- **Permissions** : ajoute **Contents** et **Pull requests**, en **Read-only**. N'ajoute rien d'autre : « Metadata » se met tout seul.

**2. Donne-la à Ben Le Clone.** La clé ne s'affiche pas quand tu la colles, c'est normal. Ne la colle nulle part ailleurs.

```bash
~/BenLeClone/benleclone github
```

**3. Choisis les dépôts** : Projets > **Ouvrir** > **Dépôts GitHub**, un par ligne, sous la forme `proprietaire/depot`. Un dépôt n'appartient qu'à un seul projet.

Ben Le Clone relit GitHub au démarrage, puis toutes les heures quand le Mac est allumé. **Relire GitHub** le fait tout de suite. Du code envoyé sur GitHub compte comme une activité du projet, et **Copier pour Claude** inclut ces informations.

**Pour arrêter**, lance cette commande, puis supprime la clé sur GitHub :

```bash
~/BenLeClone/benleclone github-oublier
```

La clé est rangée dans un fichier que seul ton compte Mac peut lire. Elle n'est pas dans les sauvegardes.

### Reprendre tes anciens chats Claude

Dans Claude : Réglages > Confidentialité > Exporter les données. Télécharge les archives `projects`, `memories` et `conversations`, sans les décompresser. Compte d'abord, sans rien enregistrer :

```bash
~/BenLeClone/benleclone import-claude --essai ~/Downloads/{projects,memories,conversations}-*.zip
```

Si les nombres te semblent justes, lance l'import :

```bash
~/BenLeClone/benleclone import-claude ~/Downloads/{projects,memories,conversations}-*.zip
```

- Tes projets Claude et les sujets que Claude suit dans sa mémoire deviennent des projets. Ils arrivent « en pause » : active ceux que tu suis. Un projet déjà présent n'est pas modifié.
- Chaque chat est gardé en entier dans `documents/chats`, sauf les pièces jointes et les images. Dans l'onglet Mémoire, tu retrouves son titre, sa date, son lien, ta première demande et son résumé.
- **Tu as déjà fait un import avant la version 3.0 ?** Relance-le avec les mêmes archives : il ajoute les chats complets.
- Un chat est rangé dans un projet si Claude l'indique, ou s'il parle d'un seul projet. Sinon, range-le avec **Ranger**.
- Tu peux relancer la commande : rien n'est créé en double, et le résumé d'un chat continué est mis à jour, sauf si tu l'as corrigé. Un souvenir que tu as corrigé, effacé ou accepté d'oublier ne revient pas.
- Si un fichier a un format inconnu, il est signalé et laissé de côté.

**Garder un seul chat, sans export** : ouvre-le dans Chrome, clique sur l'icône de l'extension, puis sur **Garder ce chat en entier**. Remonte d'abord en haut du chat : seul le texte chargé dans la page est lu. Le recommencer plus tard met la copie à jour si elle est plus longue.

## 4. Rappels

Une notification s'affiche sur ton Mac à **8 h 30** et à **18 h**, s'il y a des tâches pour aujourd'hui ou en retard. Sinon, rien. Une tâche sans date n'est jamais rappelée. Le **lundi matin**, une deuxième notification cite les projets « en cours » à relancer. Il y en a une de plus si ta sauvegarde hors du Mac ne marche plus. Si le Mac dormait, tu reçois seulement le dernier rappel manqué, au réveil.

Le **vendredi à 18 h**, une notification annonce ta revue de la semaine. Si le Mac dormait, elle arrive au réveil, jusqu'au lundi. À tout moment, écris `Bilan de la semaine` dans Discuter.

**Essayer maintenant**, dans l'application Terminal :

```bash
~/BenLeClone/benleclone rappel
```

Rien ne s'affiche ? Ouvre Réglages Système > Notifications > **Éditeur de script**, puis autorise les notifications.

**Changer les heures** : ouvre les réglages, modifie la ligne `RAPPELS`, enregistre.

```bash
open -e ~/BenLeClone/reglages.txt
```

Laisse `RAPPELS=` vide pour ne plus rien recevoir. Pour changer le jour du bilan, modifie la ligne `BILAN=vendredi`, ou ajoute-la si elle n'existe pas ; `BILAN=` vide le supprime. Applique ensuite le changement :

```bash
~/BenLeClone/benleclone clients
```

## 5. À valider

Cet onglet réunit ce que Ben Le Clone ne décide pas à ta place. Il n'apparaît qu'avec une clé administrateur.

**Écarts entre tes sources** : contradictions, dates passées, doublons, projet terminé avec des tâches ouvertes, document illisible. Chaque source est affichée.

- **Ouvrir** : le souvenir s'affiche, avec **Corriger**, **Ranger** et **Effacer**. Pour un document, corrige le fichier.
- **C'est normal** : l'écart n'est plus signalé, sauf si un des textes change.

**Souvenirs à ranger** : un souvenir sans projet qui n'en cite qu'un. Un clic le range.

**Oublis proposés** : un outil branché à Ben Le Clone ne peut pas effacer un souvenir, il peut seulement proposer de l'oublier. Aucun ne le fait encore.

- **Oublier** : le souvenir ne sort plus dans les recherches. Il reste archivé dans la base.
- **Garder** : rien ne change.

## 6. Clés d'accès et iPhone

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

### Ton iPhone

L'app garde sa propre copie de ta mémoire. Elle marche partout, même sans réseau et Mac éteint : retenir, chercher, corriger, gérer tes tâches et tes projets. Elle s'ouvre avec Face ID ou le code de l'iPhone, et te rappelle tes tâches à 8 h 30.

Son installation est expliquée dans [ios/README.md](https://github.com/benchamply-cmyk/BenLeClone/blob/main/ios/README.md).

**La relier à ton Mac**, une seule fois et sur le même Wi-Fi :

1. Sur le Mac, lance cette commande. Un QR code s'ouvre dans Aperçu.

```bash
~/BenLeClone/benleclone iphone iphone
```

2. Scanne-le avec l'appareil photo de l'iPhone, ouvre le lien et touche **Lier**. Accepte l'accès au réseau local.
3. Ferme la fenêtre d'Aperçu : ce code donne accès à ta mémoire. L'image s'efface du Mac au bout de 5 minutes.

Tant que l'iPhone n'est pas relié, tu peux relancer la même commande : elle redonne le même code.

Ensuite, la synchronisation se fait à l'ouverture de l'app et après chaque ajout, si le Mac est allumé sur le même Wi-Fi. Pour la forcer, tire une liste vers le bas. Ce que tu ajoutes dehors attend dans le téléphone : n'efface pas l'app avant d'avoir synchronisé.

Si le Mac refuse quelque chose, par exemple un mot de passe, tu le retrouves dans l'onglet Réglages de l'app.

**iPhone perdu ?** Coupe-le avec la commande ci-dessous, en mettant `iphone` à la place de `telephone`. Cela arrête la synchronisation, mais n'efface pas la copie du téléphone : pour cela, efface l'iPhone depuis iCloud.com.

### Voir et couper les accès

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

**Attention :** ces copies sont sur le même Mac, ne sont pas chiffrées et ne contiennent pas ton dossier `documents`. Si le Mac est perdu, elles le sont aussi : active la sauvegarde ci-dessous.

### Sauvegarde chiffrée hors du Mac

Chaque jour, Ben Le Clone chiffre ta mémoire et ton dossier `documents`, puis dépose un fichier là où tu veux. Sans ton **code de secours**, ce fichier est illisible, même pour Google.

**1. Google Drive.** Installe l'app [Google Drive pour ordinateur](https://support.google.com/drive/answer/12178485) et connecte-toi. Ben Le Clone n'a pas accès à ton compte : il dépose le fichier dans le dossier Drive du Mac, et l'app l'envoie.

```bash
~/BenLeClone/benleclone sauvegarde-vers drive
```

**2. Range le code de secours.** La première fois, il est placé dans le presse-papiers : colle-le tout de suite dans ton gestionnaire de mots de passe. **Si tu le perds et que le Mac est perdu aussi, tes sauvegardes sont définitivement illisibles.** Pour le reprendre tant que le Mac marche :

```bash
~/BenLeClone/benleclone sauvegarde-code
```

**3. Le disque externe.** Branche-le et remplace `MonDisque` par son nom, tel qu'il apparaît dans le Finder :

```bash
~/BenLeClone/benleclone sauvegarde-vers /Volumes/MonDisque
```

Ensuite, branche-le quand tu veux : la copie du jour se fait dans les 10 minutes. Éjecte-le avant de le débrancher.

**4. Vérifie que tout se recharge.** Colle ton code depuis ton gestionnaire de mots de passe : c'est la preuve qu'il est bien rangé. Ta mémoire actuelle n'est pas touchée.

```bash
~/BenLeClone/benleclone sauvegarde-essai
```

À savoir :

- Les 14 dernières copies sont gardées sur chaque destination, dans un dossier `BenLeClone`.
- `Point du jour` et une notification le lundi te préviennent si une copie échoue, si Drive n'en a pas eu depuis 3 jours ou le disque depuis 14 jours.
- Ben Le Clone vérifie le fichier qu'il dépose, pas son envoi par Google : regarde de temps en temps qu'il apparaît sur drive.google.com.
- Tes clés d'accès, tes réglages, la clé GitHub et le code n'y sont pas.

**Sauvegarder tout de suite**, sur toutes les destinations :

```bash
~/BenLeClone/benleclone sauvegarde
```

**Arrêter une destination.** Les fichiers déjà copiés y restent :

```bash
~/BenLeClone/benleclone sauvegarde-oublier drive
```

### Copier et recharger à la main

**Faire une copie maintenant** (choisis un nom de fichier qui n'existe pas encore) :

```bash
~/BenLeClone/benleclone exporter ~/Desktop/memoire.json
```

**Changer de Mac, ou repartir après une perte** : installe Ben Le Clone sur le nouveau. Avant d'y enregistrer quoi que ce soit, copie la sauvegarde la plus récente sur le Bureau et recharge-la avec ton code de secours. Remplace la date :

```bash
~/BenLeClone/benleclone restaurer ~/Desktop/benleclone-2026-12-30.blcs
```

Choisis ensuite à nouveau tes destinations : le code reste le même. Avec une copie `.json`, qui ne contient pas tes documents, la commande est :

```bash
~/BenLeClone/benleclone importer ~/Desktop/memoire.json
```

Les clés ne sont pas copiées : le nouveau Mac a les siennes. Pour passer sur un serveur, suis le fichier `cerveau/README.md` du dépôt.

**Revenir à une ancienne copie** sur ce Mac. Les données actuelles sont mises de côté, pas effacées. Remplace la date par celle voulue :

```bash
launchctl bootout gui/$UID/fr.champly.benleclone; sleep 3; mv ~/BenLeClone/donnees/base ~/BenLeClone/donnees/base-$(date +%Y%m%d-%H%M)
```

```bash
~/BenLeClone/benleclone importer ~/BenLeClone/sauvegardes/benleclone-2026-12-30.json
```

Tes anciennes clés ne marchent plus après cette opération : recrée-les (partie 6).

## 8. Mise à jour et dépannage

**Mettre à jour** : ta mémoire, tes clés et tes réglages sont conservés. Il faut 2,5 Go libres pendant l'opération.

```bash
curl -fsSL https://raw.githubusercontent.com/benchamply-cmyk/BenLeClone/main/cerveau/installer-mac.sh | bash
```

Ouvre ensuite `chrome://extensions` et clique sur la flèche de rechargement de l'extension Ben Le Clone.

| Problème | Que faire |
|---|---|
| La page ne s'ouvre pas | Lance `~/BenLeClone/benleclone clients` : cela redémarre Ben Le Clone |
| « Clé absente, inconnue ou révoquée » | Vérifie la clé collée, ou crées-en une autre (partie 6) |
| « Cette clé n'a pas le droit… » | Utilise une clé avec le bon droit (partie 6) |
| « Le nom a déjà servi » | Choisis un autre nom de clé, par exemple « telephone2 » |
| « Ben Le Clone est déjà ouvert » | Attends 10 secondes et relance la commande |
| « Clé GitHub refusée ou expirée » | Crée une nouvelle clé et relance `~/BenLeClone/benleclone github` (partie 3) |
| L'iPhone ne lit pas le QR code | Vérifie que l'app est installée, agrandis la fenêtre d'Aperçu et recule un peu l'iPhone. Touche ensuite le lien jaune qui apparaît |
| L'iPhone affiche « Mac injoignable » | Allume le Mac, mets les deux sur le même Wi-Fi, et vérifie Réglages > Confidentialité > Réseau local sur l'iPhone |
| Sauvegarde refusée (« macOS refuse l'accès ») | Réglages Système > Confidentialité et sécurité > Fichiers et dossiers : autorise `node`. S'il n'y est pas : Accès complet au disque, bouton +, puis Cmd+Maj+G et colle `~/BenLeClone/node/bin/node`. Relance ensuite `~/BenLeClone/benleclone sauvegarde` |
| « Dossier introuvable, ou disque non branché » | Branche le disque et vérifie son nom dans le Finder |
| « 404 » pendant l'installation ou la mise à jour | Le dépôt GitHub est privé : la commande ne marche que s'il est public. Ta mémoire n'est pas touchée |
| Pas de notification | Vois la partie 4 |
| L'extension affiche « ! » | Ouvre-la et vérifie l'adresse et la clé dans **Réglages** |
| « macOS refuse l'accès au Calendrier » | Réglages Système > Confidentialité et sécurité > Calendriers : donne l'accès complet à « Agenda Ben Le Clone » |
| Un document n'apparaît pas | Vérifie qu'il finit par `.md`, `.txt` ou `.pdf`, puis clique sur **Relire le dossier** dans l'onglet Référentiel |
| Trop d'écarts signalés | Clique sur **C'est normal** : ils ne reviennent pas |
| Il ne retrouve pas un souvenir | Essaie d'autres mots dans l'onglet Mémoire |

**Toujours bloqué ?** Affiche la fin du journal :

```bash
tail -20 ~/BenLeClone/journal.txt
```

## 9. Ce qu'il ne fait pas encore

- **Rédiger, reformuler ou résumer avec ses propres mots** : sans modèle de langage, il assemble, classe et contrôle. Les résumés de chats viennent de Claude.
- **Corriger toute l'orthographe**, ou modifier un fichier Word, Excel ou PDF.
- **Créer ou déplacer un rendez-vous** : il lit seulement les calendriers choisis.
- **Savoir quelle source dit vrai**, ou vérifier sur Internet : il montre les écarts entre tes propres sources.
- **Lire Word, Excel ou un PDF scanné.**
- **Vérifier que Google Drive a bien envoyé la sauvegarde.**
- **Annuler un effacement**, ou une action de plus de 24 heures.
- **Synchroniser l'iPhone hors de chez toi** : les deux doivent être sur le même Wi-Fi.
- **Sur iPhone** : chercher par sens, effacer un souvenir, retenir un texte depuis une autre app, lire tes documents et tes chats, voir ton agenda, créer un document, faire un audit ou un planning, lancer une liste d'étapes, créer une routine, modifier le texte d'une tâche ou annuler. Les tâches créées sur le Mac, elles, arrivent sur le téléphone.
- **Lire Notion, Drive ou tes mails.**
- **Se synchroniser tout seul avec Claude** : il faut copier les bilans, et refaire un export ou utiliser l'extension pour les nouveaux chats.
- **Agir dans ton compte Claude** : supprimer un chat ou changer les instructions d'un projet se fait dans Claude.
- **Voir si les tests d'une PR passent**, ni agir sur GitHub.
- **Trier la mémoire tout seul.**

Ce qui est prévu, en pause ou non retenu est dans l'onglet Référentiel : « Dossier du projet ». L'ordre des travaux est dans « Plan d'action ».

## Historique

| Version | Date | Changements |
|---|---|---|
| 4.0 | 30/12/2026 | La page s'ouvre sur **Projets**, qui montre où tu en es et une seule tâche à faire maintenant, avec un départ de 10 minutes. La même vue s'écrit `/ou` dans Discuter |
| 3.3 | 30/12/2026 | Nouveau skill « Passer une recette », pour décider si une version peut être publiée |
| 3.2 | 30/12/2026 | Ton agenda, en lecture seule : dans le point du jour et le planning, et pour préparer un rendez-vous |
| 3.1 | 30/12/2026 | Ton avatar et celui du clone à l'accueil, dans la discussion, dans l'extension et sur l'iPhone. Boutons, champs, listes et messages redessinés partout |
| 3.0 | 30/12/2026 | Ben Le Clone devient ton secrétaire : il lit tes chats en entier, crée des documents, plans d'action et plannings, fait des audits, corrige tes fichiers et groupe tes tâches par échéance |
| 2.6 | 30/12/2026 | Raccourcis comme `/t` ou `/jour`, et les tiens. Documents « Commandes et raccourcis », « Skills de Ben Le Clone » et « Amélioration continue », qui est aussi un neuvième skill |
| 2.5 | 30/12/2026 | Nouveau logo « bc », nouvelles couleurs et police rétro sur la page, l'extension et l'app iPhone. Le nom affiché devient « Ben Le Clone » ; le dossier et les commandes gardent `BenLeClone` |
| 2.4 | 30/12/2026 | Nouvelle adresse du dépôt GitHub, et explication de l'erreur 404 |
| 2.3 | 30/12/2026 | « Dossier du projet » : toutes les fonctions, les skills et le vocabulaire au même endroit. Les listes d'étapes s'appellent « skills ». Les documents du référentiel s'affichent mis en page, avec leurs tableaux |
| 2.2 | 30/12/2026 | Sauvegarde chiffrée vers Google Drive et un disque externe, documents compris, avec essai et restauration |
| 2.1 | 30/12/2026 | Modifier une tâche, annuler ses dernières actions, notification du bilan le vendredi |
| 2.0 | 30/12/2026 | Onglet Référentiel et dossier `documents`, listes d'étapes, point du jour, bilan de la semaine, priorités, routines, tâches créées par des règles et vérification croisée des sources |
| 1.10 | 30/12/2026 | Un souvenir importé puis effacé ne revient plus à l'import suivant |
| 1.9 | 30/12/2026 | Relancer l'import ne ramène plus un souvenir corrigé ou oublié |
| 1.8 | 30/12/2026 | Lier l'iPhone : le QR code s'ouvre en grand dans Aperçu, et la même commande le réaffiche |
| 1.7 | 30/12/2026 | App iPhone : identifiant aligné sur celui créé chez Apple |
| 1.6 | 30/12/2026 | Import adapté au nouveau format de Claude : fiches de mémoire et résumés de chats. Envoi de l'app iPhone : erreurs expliquées |
| 1.5 | 30/12/2026 | App iPhone, autonome et synchronisée avec le Mac |
| 1.4 | 30/12/2026 | Suivi de tes dépôts GitHub, en option |
| 1.3 | 30/12/2026 | Onglet Projets, échanges avec Claude par bilan, import complet de l'export Claude, rappel du lundi. La partie 3 devient « Tâches et projets » |
| 1.2 | 30/12/2026 | Corriger et effacer un souvenir, reporter une tâche depuis la page |
| 1.1 | 30/12/2026 | Commande de mise à jour plus courte |
| 1.0 | 30/12/2026 | Première version |
