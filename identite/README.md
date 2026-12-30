# Identité de Ben Le Clone — v1.2

Le nom affiché est « Ben Le Clone ». Le code, les dossiers et les commandes gardent `BenLeClone` / `benleclone`.

## Logo

« bc », pour Ben et son clone. Le « b » corail, c'est Ben. Le « c » bleu, c'est le clone, qui fait un clin d'œil dans son
ouverture. Les yeux sont des curseurs de terminal.

| Fichier | Usage |
|---|---|
| `horizontal-*`, `vertical-*` | Logo avec le nom |
| `symbole-*` | « bc » seul, à partir de 48 px |
| `mini-*` | « bc » simplifié, de 24 à 48 px |
| `*-fond-clair`, `*-fond-sombre` | Version en couleurs selon le fond |
| `*-mono-nuit`, `*-mono-blanc` | Une seule couleur |

En dessous de 24 px, le « b » est affiché seul. Laisser autour du logo un espace égal à la largeur de la « tige » du b. Ne pas
l'étirer, l'incliner ni changer ses couleurs.

## Avatars

`avatars/` : Ben et son clone en pied (fond transparent) et en photo de profil. Pour l'accueil, la discussion, les écrans vides et
les profils. L'icône de l'app reste « bc » : un visage est illisible en petit.

## Couleurs

Deux valeurs : thème clair / thème sombre. [`tokens.json`](tokens.json) est la seule source ; `cerveau/web/identite.css` reprend ces
valeurs et `npm test` vérifie qu'elles sont identiques.

| Nom | Valeur | Usage |
|---|---|---|
| `nuit` | `#0F1430` | Couleur de marque. Fond des icônes, du logo et des bannières ; texte sur corail et sur bleu clone. |
| `brume` | `#EEF1F8` | Couleur de marque. Texte et logo sur nuit. |
| `corail` | `#F5522D` | Couleur de marque : Ben, le « b ». Grandes surfaces et logo. Jamais en petit texte sur fond clair. |
| `bleu-clone` | `#86ACFF` | Couleur de marque : le clone, sur fond sombre. |
| `bleu-profond` | `#2747C7` | Couleur de marque : le clone, sur fond clair. Texte blanc dessus. |
| `ardoise` | `#5B6485` | Couleur de marque neutre. Short du mini-Ben, éléments discrets. |
| `fond` | `#EEF1F8` / `#0F1430` | Fond de page. |
| `surface` | `#FFFFFF` / `#1A2147` | Cartes, champs et boutons, posés sur fond. |
| `surface-creuse` | `#DFE5F2` / `#0A0E24` | Survol des boutons, code, en-têtes de tableau. |
| `texte` | `#0F1430` / `#EEF1F8` | Texte courant et titres sur fond, surface, surface-creuse et les bulles. |
| `discret` | `#535C7C` / `#A9B3D3` | Texte secondaire et exemples de saisie sur fond, surface et surface-creuse. |
| `lien` | `#2747C7` / `#86ACFF` | Liens sur fond et surface. |
| `focus` | `#2747C7` / `#86ACFF` | Contour de 3 px autour de l'élément actif au clavier. |
| `trait` | `#C9D0E4` / `#333C6B` | Séparations décoratives et bord des cartes. |
| `bord` | `#767F9F` / `#7580AB` | Bord des champs et des boutons, tranche des touches. |
| `action` | `#F5522D` | Fond du bouton principal. Un seul par formulaire. |
| `action-survol` | `#FF6A47` | Bouton principal au survol. |
| `action-texte` | `#0F1430` | Texte sur action et action-survol. |
| `action-tranche` | `#A92F10` | Tranche du bouton principal, sous la touche. |
| `actif` | `#0F1430` / `#2747C7` | Fond de l'onglet ouvert. |
| `actif-texte` | `#EEF1F8` / `#FFFFFF` | Texte sur actif. |
| `bulle-ben` | `#FFDDD1` / `#4C2431` | Message de Ben. Texte en couleur texte. |
| `bulle-clone` | `#DCE7FF` / `#1E2C66` | Réponse du clone. Texte en couleur texte. |
| `succes` | `#0A6246` / `#63D9A8` | « ✓ » et confirmations, sur fond, surface et succes-fond. |
| `succes-fond` | `#D5F0E4` / `#11382F` | Fond d'une confirmation. |
| `alerte` | `#734600` / `#FFC45C` | « ⚠ » et retards, sur fond, surface et alerte-fond. |
| `alerte-fond` | `#FFEBC2` / `#3D2E0C` | Fond d'un avertissement. |
| `erreur` | `#A3123F` / `#FF9DB0` | Échecs et effacement, sur fond, surface et erreur-fond. |
| `erreur-fond` | `#FFDCE4` / `#47142A` | Fond d'une erreur. |

Un message ne repose jamais sur la couleur seule : toujours un signe (✓, ⚠) ou une phrase.

## Polices

VT323 pour le nom et les titres, à partir de 20 px. JetBrains Mono pour les textes. Toutes deux sont libres (licence OFL, dans
`polices/`) et servies par l'app, sans appel à Internet.

| Style | Taille / ligne | Usage |
|---|---|---|
| `affiche` | 72px / 66px | Accueil et bannières. |
| `titre-1` | 44px / 44px | Titre de page. |
| `titre-2` | 32px / 34px | Titre de partie. |
| `titre-3` | 26px / 28px | Titre de groupe dans une liste. |
| `grand` | 18px / 28px | Phrase d'accueil. |
| `courant` | 15px / 23px | Texte, champs et boutons. |
| `fort` | 15px / 23px, gras | Bouton principal, message de Ben. |
| `petit` | 13px / 20px | Détails sous une ligne. |

## Espaces, arrondis, relief

| Nom | Valeur | Usage |
|---|---|---|
| `espace-1` | 4px | Entre une icône et son texte. |
| `espace-2` | 8px | Entre deux boutons, entre deux lignes d'une carte. |
| `espace-3` | 12px | Intérieur des champs, marge de page sur téléphone. |
| `espace-4` | 16px | Intérieur des cartes et des bulles. |
| `espace-5` | 24px | Entre deux groupes. |
| `espace-6` | 40px | Avant un grand titre. |
| `espace-7` | 64px | Autour de l'accueil. |
| `rayon-petit` | 6px | Code, étiquettes. |
| `rayon-moyen` | 10px | Boutons, champs, onglets. |
| `rayon-grand` | 16px | Cartes et bulles. |
| `rayon-rond` | 999px | Avatars. |

Les boutons ont une tranche de 3 px et s'enfoncent au clic, comme une touche de vieux clavier. Rien d'autre n'a d'ombre.
