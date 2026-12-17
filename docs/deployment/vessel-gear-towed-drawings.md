# Apparaux du navire et dessins de remorquage

## Remorqué

Dans **Projets → Remorqués**, ouvrir la fiche puis **Modifier** ou choisir **Ajouter**. La rubrique **Dessins pour le plan de remorquage** accepte une **Vue en plan** et une **Vue de profil**, ensemble ou séparément. Chaque fichier PNG ou JPEG est limité à 5 Mo. Recadrer chaque vue au ras de la coque et vérifier la longueur hors tout pour la mise à l’échelle. Contrôler les aperçus puis enregistrer. La photo reste indépendante.

Un administrateur ou un membre de la Direction peut ajouter ou remplacer un dessin. Le plan de remorquage est réservé aux administrateurs autorisés. Les nouveaux plans proposent la dernière révision de chaque vue des remorqués actifs. Le remplacement du profil conserve le dessin en plan et inversement. Les versions antérieures conservent leur chemin privé, y compris après archivage du remorqué.

La liste des remorqués utilise des lignes de 58 px. La miniature affiche la vue de profil lorsqu’elle est disponible et accessible. En son absence ou en cas d’erreur, la photo prend le relais, puis le pictogramme de navire si aucune image ne peut être affichée.

Les champs **Étrave** et **Spud** proposent chacun **Oui**, **Non** et **Non renseigné**. Les deux valeurs sont indépendantes. Le tirant d’eau est exprimé en mètres dans le champ **Tirant d’eau max**.

## Fiche du navire

- **Apparaux de levage** regroupe les treuils, le cabestan et la grue. Saisir la CMU en tonnes ou laisser le champ vide si elle est inconnue. La grue accepte une courbe de charge en PDF de 10 Mo maximum. Le remplacement de la grue requiert sa propre courbe.
- **LSA** contient le champ **Bossoir**.
- **Dessins du navire** permet de personnaliser la vue en plan et la vue de profil des trois remorqueurs. Chaque dessin accepte un PNG ou un JPEG de 5 Mo maximum.

Les utilisateurs qui peuvent consulter le navire voient ses apparaux et ses documents. La modification requiert le rôle administrateur et le droit de gérer le navire. En cas de modification concurrente, recharger la fiche avant de réessayer.

## Déploiement et contrôles

Pour la version 3.146.1, appliquer `20261217125730_project_towed_bow_spud.sql` après les migrations des dessins. Les colonnes `has_bow` et `has_spud` sont facultatives. La migration ne modifie aucune fiche existante et n’importe aucune donnée métier. Le nouveau formulaire transmet les deux champs à `projects_save_towed_asset`. L’ancienne signature conserve les valeurs en place. Vérifier `supabase/tests/project_towed_bow_spud_test.sql` en environnement de test.

Appliquer `20261217080002_project_towed_drawings.sql` et `20261217080004_vessel_gear.sql`, puis `20261217110939_project_towed_profile_drawings.sql` avant la mise à jour du client. La fonction `projects_save_towed_drawings` enregistre les deux vues dans la même transaction. Le stockage privé PostgreSQL conserve les dessins par entreprise et par révision, sans URL publique ni fichier à synchroniser entre navigateurs. La démo utilise uniquement des données en mémoire.

Les essais SQL `project_towed_drawings_test.sql` et `vessel_gear_test.sql` couvrent les rôles, la séparation entre entreprises et navires, le remplacement et le contrôle de version. Les tests Vitest sont dans `ProjectCatalogDialogs.test.tsx`, `projectTowedDrawings.test.ts`, `VesselGearCards.test.tsx` et `vesselGear.test.ts`.
