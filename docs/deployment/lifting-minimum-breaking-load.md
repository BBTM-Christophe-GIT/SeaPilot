# Longueurs et charges de rupture dans les inventaires

## Saisie dans les deux registres

Dans **Accessoires de levage** ou **Remorques**, ouvrir la fiche du matériel. La longueur en mètres est facultative. Saisir une longueur strictement positive, jusqu’à 100 000 m. La CMU est exprimée en tonnes. Sélectionner **tf** ou **kN** pour la charge de rupture minimale (CRM / MBL). Changer l’unité convertit la valeur sans modifier sa grandeur. La fiche est enregistrée en tonnes-force et se rouvre en tf. Le plan de remorquage utilise cette même valeur. [Une tonne-force équivaut à 9,80665 kN](https://www.unido.org/publications/ot/9654250/pdf#page=22).

Si une CMU est renseignée et que la charge de rupture est vide, le logiciel propose une estimation en tf égale à la CMU en t multipliée par le coefficient de sécurité. Le coefficient est modifiable par matériel et doit être au moins égal à 1. La valeur initiale de 5 est une convention de saisie. Elle ne s’applique pas nécessairement au matériel. Les [coefficients d’utilisation varient selon le type d’accessoire](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006679605/2026-03-23). Vérifier la notice et le certificat.

Si seule la CRM est renseignée, la CMU estimée est la CRM convertie en tf divisée par ce même coefficient. Avec une CRM de 426 kN et un coefficient de 5, le plan affiche 43,44 tf et une CMU estimée arrondie à 9 t. La valeur de calcul est d’environ 8,687982 t. Cette estimation n’autorise pas une charge en service. Vérifier la CMU sur le certificat.

La CMU est affichée à la tonne la plus proche. Les valeurs positives inférieures à une demi-tonne portent la mention « < 1 t ». Sélectionner la CMU pour accéder à sa valeur précise. L’arrondi ne change jamais la CRM, le calcul du maillon faible ou la valeur enregistrée.

Si les deux valeurs sont renseignées, elles sont conservées. Pour revenir au calcul automatique, effacer la valeur à estimer ou utiliser **Recalculer la CMU** ou **Recalculer la CRM**. Seules les valeurs explicites sont enregistrées, les autres sont recalculées à la lecture. Sans CMU ni charge saisie, aucune charge n’est calculée. Un remplacement archive les caractéristiques de la pièce précédente. Renseigner la longueur et les caractéristiques du nouveau matériel.

## Manille de jonction

La fiche ne demande plus de charge spécifique à deux brins ni d’angle. Les valeurs fabricant déjà enregistrées sont conservées sur le matériel concerné. Dans le [plan de remorquage](plan-remorquage.md#longueurs-et-résistance-du-train-en-traction), l’angle est calculé à partir de la longueur utile de chaque brin et de leur écartement. L’angle modifie la projection des résistances des brins dans l’axe du train. Il ne suffit pas pour déterminer la résistance d’une manille dans un montage donné.

## Déploiement et tests

Appliquer `20261218133156_lifting_ratings_lengths_captains.sql` après `20261217080001_lifting_minimum_breaking_load.sql` et `20261218111618_lifting_bridle_breaking_load.sql`, avant la version 3.153.0 de l’application.

- `lifting_inventory.length_m` est vide sur les anciennes fiches. `mbl_factor` vaut 5 par défaut. `mbl_tonnes` demeure la valeur explicite, sans écriture de la valeur calculée dans cette colonne.
- Une mise à jour par un ancien client qui omet les nouvelles clés préserve ces données. Un remplacement remet les champs à leurs valeurs initiales. L’historique existant reste accessible.
- Les contrôles conservent les caractéristiques enregistrées lors de leur création. Les fonctions de gestion vérifient les [droits du profil](../lifting-register.md#accès-et-conservation) sur le navire.
- Sur une base de test, exécuter `supabase/tests/lifting_ratings_lengths_captains_test.sql` et les tests de régression de levage. La recette navigateur authentifiée est dans `e2e/profiles.spec.ts`.
