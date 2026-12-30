# BenLeClone pour iPhone

App native (SwiftUI, iOS 17 ou plus récent), sans aucun composant extérieur. Elle garde sa propre copie de la mémoire et
marche seule, hors ligne. Elle se synchronise avec le Mac quand les deux sont sur le même Wi-Fi.

| Dossier | Contenu |
|---|---|
| `Coeur/` | Carnet hors ligne, recherche, rappels, chiffrement, synchronisation. Se teste avec `swift test`, même sous Linux |
| `App/` | Écrans, Face ID, trousseau, notifications |
| `EssaisInterface/` | Parcours automatique dans le simulateur |
| `project.yml` | Décrit le projet Xcode, généré par `xcodegen` |

## Synchronisation

- Le Mac ouvre le port 8788 sur le réseau local, seulement si un iPhone est lié. Il ne sert ni la page ni l'API.
- Tout est chiffré en AES-256-GCM avec une clé partagée une seule fois par QR code. La réponse est liée à la demande.
- Le téléphone envoie ses actions en attente, chacune avec un identifiant : renvoyée après une coupure, elle n'est appliquée
  qu'une fois. Il reçoit ensuite toute la mémoire à jour. Si un même élément change des deux côtés, la dernière action reçue
  gagne ; l'ancien texte d'un souvenir reste dans l'historique du Mac.
- Essai avec le vrai programme : `LIEN='benleclone://…' swift test --filter testAvecLeMac` dans `Coeur/`.

## Envoyer l'app sur TestFlight

À faire une fois, avec un compte Apple Developer :

1. Sur [developer.apple.com](https://developer.apple.com/account/resources/identifiers/list), crée l'identifiant d'app
   `fr.champly.benleclone` (type App, sans option).
2. Sur [App Store Connect](https://appstoreconnect.apple.com/apps), crée une app iOS avec cet identifiant. Le nom doit être
   libre dans tout l'App Store.
3. Dans Utilisateurs et accès > Intégrations > API App Store Connect, crée une **clé d'équipe** avec le rôle **Admin**
   (nécessaire pour signer sans Mac). Télécharge le fichier `.p8` : il n'est proposé qu'une fois.
4. Dans le dépôt GitHub, Settings > Secrets and variables > Actions, ajoute ces quatre secrets :

| Secret | Valeur |
|---|---|
| `APPLE_TEAM_ID` | Identifiant d'équipe, sur developer.apple.com > Membership |
| `ASC_KEY_ID` | Identifiant de la clé |
| `ASC_ISSUER_ID` | Issuer ID, au-dessus de la liste des clés |
| `ASC_KEY_P8` | Tout le contenu du fichier `.p8` |

Ensuite, pour chaque version : Actions > **TestFlight** > **Run workflow**, sur `main`. Ajoute-toi comme testeur interne dans
App Store Connect, puis installe l'app TestFlight sur l'iPhone. Une version TestFlight expire au bout de 90 jours.

Avant de compiler, la tâche vérifie la clé, l'identifiant et la fiche de l'app chez Apple. En cas d'échec, la cause et la
solution s'affichent sous « Annotations », en bas de la page de la tâche.
