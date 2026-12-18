# Longueurs et charges de rupture dans les inventaires

## Saisie dans les deux registres

Dans **Accessoires de levage** ou **Remorques**, ouvrir la fiche du matériel. La longueur en mètres est facultative. Saisir une longueur strictement positive, jusqu’à 100 000 m. La CMU est exprimée en tonnes. Sélectionner **tf** ou **kN** pour la charge de rupture minimale (CRM / MBL). Changer l’unité convertit la valeur sans modifier sa grandeur. La fiche est enregistrée en tonnes-force et se rouvre en tf. Le plan de remorquage utilise cette même valeur. [Une tonne-force équivaut à 9,80665 kN](https://www.unido.org/publications/ot/9654250/pdf#page=22).

La CMU et la CRM se saisissent indépendamment. Vérifier les valeurs sur le certificat du fabricant. Laisser vide une valeur inconnue. Par exemple, avec une CRM de 426 kN seule, le plan indique 43,44 tf et la CMU reste vide.

La CMU est affichée à la tonne la plus proche. Les valeurs positives inférieures à une demi-tonne portent la mention « < 1 t ». Sélectionner la CMU pour accéder à sa valeur précise. L’arrondi ne change jamais la CRM, le calcul du maillon faible ou la valeur enregistrée.

Un remplacement archive les caractéristiques de la pièce précédente. Renseigner la longueur et les caractéristiques du nouveau matériel.

## Manille de jonction

La fiche ne demande plus de charge spécifique à deux brins ni d’angle. Les valeurs fabricant déjà enregistrées sont conservées sur le matériel concerné. Dans le [plan de remorquage](plan-remorquage.md#longueurs-et-résistance-du-train-en-traction), l’angle est calculé à partir de la longueur utile de chaque brin et de leur écartement. L’angle modifie la projection des résistances des brins dans l’axe du train. Il ne suffit pas pour déterminer la résistance d’une manille dans un montage donné.

## Déploiement et tests

Appliquer `20261218133156_lifting_ratings_lengths_captains.sql` après `20261217080001_lifting_minimum_breaking_load.sql` et `20261218111618_lifting_bridle_breaking_load.sql`, avant la version 3.153.0 de l’application.

- `lifting_inventory.length_m` est vide sur les anciennes fiches. Les anciennes données `mbl_factor` restent compatibles avec les versions précédentes. L’application les ignore et n’utilise que les charges saisies.
- Une mise à jour par un ancien client qui omet les nouvelles clés préserve ces données. Un remplacement remet les champs à leurs valeurs initiales. L’historique existant reste accessible.
- Les contrôles conservent les caractéristiques enregistrées lors de leur création. Les fonctions de gestion vérifient les [droits du profil](../lifting-register.md#accès-et-conservation) sur le navire.
- Sur une base de test, exécuter `supabase/tests/lifting_ratings_lengths_captains_test.sql` et les tests de régression de levage. La recette navigateur authentifiée est dans `e2e/profiles.spec.ts`.
