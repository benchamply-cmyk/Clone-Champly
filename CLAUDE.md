# Ben Le Clone

Le code est dans `cerveau/`. Installation et API : `cerveau/README.md`. L'app iPhone est dans `ios/` (`ios/README.md`).

## Mode d'emploi : à tenir à jour dans le même commit

`cerveau/MODE-EMPLOI.md` est le guide de Ben, affiché sur `/mode-emploi`. Toute modification de Ben Le Clone le met à jour
**dans le même commit que le code** :

1. Corriger les parties concernées, y compris « 9. Ce qu'il ne fait pas encore » quand une fonction arrive.
2. Augmenter le numéro de version dans le titre et dans le tableau de tête, avec la date du jour : +0.1 pour un ajout ou
   une correction, +1.0 pour un changement qui modifie les habitudes de Ben.
3. Ajouter une ligne en haut du tableau « Historique », en fin de document. Ne jamais supprimer les anciennes. Si rien ne
   change pour Ben, écrire « Amélioration interne ».

`cerveau/referentiel/dossier-projet.md` est la seule liste des fonctions et des skills. Quand une fonction ou un skill arrive,
change ou est abandonné, le mettre à jour dans le même commit (version et historique compris). Vocabulaire : « fonction » = codé
dans le programme ; « skill » = liste d'étapes dans un fichier. Les numéros des fonctions à venir ne changent jamais.

Rédaction : français simple, sans jargon, tutoiement. Garder les 9 parties et leur ordre. N'écrire que ce que le code fait
vraiment, et vérifier chaque commande citée.

`npm test`, lancé dans `cerveau/`, vérifie la structure, les versions et les commandes citées ; pas l'exactitude du texte.
