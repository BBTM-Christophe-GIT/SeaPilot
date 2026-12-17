# Apparaux du navire et dessins de remorquage

## Remorqué

Dans **Projets → Remorqués**, ouvrir la fiche puis **Modifier** ou choisir **Ajouter**. La rubrique **Dessins pour le plan de remorquage** accepte une **Vue en plan** et une **Vue de profil**, ensemble ou séparément. Chaque fichier PNG ou JPEG est limité à 5 Mo. Recadrer chaque vue au ras de la coque et vérifier la longueur hors tout pour la mise à l’échelle. Contrôler les aperçus puis enregistrer. La photo reste indépendante.

Un administrateur ou un membre de la Direction peut ajouter ou remplacer un dessin. Le plan de remorquage est réservé aux administrateurs autorisés. Les nouveaux plans proposent la dernière révision de chaque vue des remorqués actifs. Le remplacement du profil conserve le dessin en plan et inversement. Les versions antérieures conservent leur chemin privé, y compris après archivage du remorqué.

La liste des remorqués utilise des lignes de 58 px. La miniature privilégie le profil fourni puis la photo. Si aucun profil n’est fourni et qu’aucune photo ne s’affiche, le profil automatique prend le relais. À défaut, le pictogramme de navire reste visible.

### Schémas automatiques

Une longueur et une largeur hors tout positives, avec une largeur au plus égale à la longueur, permettent de compléter les vues manquantes. La fiche actualise chaque aperçu pendant la saisie et propose **Télécharger le SVG**. Un fichier importé garde la priorité pour sa propre vue. Une erreur de lecture est signalée sans générer de dessin de remplacement. Aucun schéma ne crée de fichier privé et aucune donnée métier n’est modifiée par la génération.

La vue en plan reprend le rapport largeur sur longueur. Sur le profil, le tirant d’eau positif détermine la distance entre la flottaison et le fond de coque. La flottaison est omise si la valeur manque ou sort du cadre. La partie émergée reste indicative. Le [guide de Transports Canada](https://tc.canada.ca/sites/default/files/migrated/tp15392f.pdf#page=20) distingue le franc-bord du tirant d’eau.

L’étrave est figurée à droite si elle est renseignée. Un contour interrompu signale une extrémité incertaine. Les spuds apparaissent uniquement si leur présence est confirmée. Leur nombre, leurs emplacements et leur hauteur sont symboliques. Une [fiche technique de ponton ENKA](https://www.enkamarine.com/wp-content/uploads/2020/09/CORUH.pdf#page=2) illustre les données distinctes nécessaires pour décrire ces équipements. Un dessin constructeur reste nécessaire pour connaître les formes réelles et les points de connexion.

Les champs **Étrave** et **Spud** proposent chacun **Oui**, **Non** et **Non renseigné**. Les deux valeurs sont indépendantes. Le tirant d’eau est exprimé en mètres dans le champ **Tirant d’eau max**.

## Fiche du navire

- **Apparaux de levage** regroupe les treuils, le cabestan et la grue. Saisir la CMU en tonnes ou laisser le champ vide si elle est inconnue. La grue accepte une courbe de charge en PDF de 10 Mo maximum. Le remplacement de la grue requiert sa propre courbe.
- **LSA** contient le champ **Bossoir**.
- **Dessins du navire** permet de personnaliser la vue en plan et la vue de profil des trois remorqueurs. Chaque dessin accepte un PNG ou un JPEG de 5 Mo maximum.

Les utilisateurs qui peuvent consulter le navire voient ses apparaux et ses documents. La modification requiert le rôle administrateur et le droit de gérer le navire. En cas de modification concurrente, recharger la fiche avant de réessayer.

## Déploiement et contrôles

Pour la version 3.147.0, appliquer `20261217133730_project_towed_drawing_sources.sql` après la migration des champs Étrave et Spud, avant le déploiement du client. Vérifier `supabase/tests/project_towed_drawing_sources_test.sql` en environnement de test. L’appel en lecture seule `projects_towed_drawing_sources` conserve le contrôle de société et de profil. Il complète les références des fichiers avec les paramètres de génération des vues absentes. L’ancien appel `projects_towed_drawings` reste disponible.

Pour la version 3.146.1, appliquer `20261217125730_project_towed_bow_spud.sql` après les migrations des dessins. Les colonnes `has_bow` et `has_spud` sont facultatives. La migration ne modifie aucune fiche existante et n’importe aucune donnée métier. Le nouveau formulaire transmet les deux champs à `projects_save_towed_asset`. L’ancienne signature conserve les valeurs en place. Vérifier `supabase/tests/project_towed_bow_spud_test.sql` en environnement de test.

Appliquer `20261217080002_project_towed_drawings.sql` et `20261217080004_vessel_gear.sql`, puis `20261217110939_project_towed_profile_drawings.sql` avant la mise à jour du client. La fonction `projects_save_towed_drawings` enregistre les deux vues dans la même transaction. Le stockage privé PostgreSQL conserve les dessins par entreprise et par révision, sans URL publique ni fichier à synchroniser entre navigateurs. La démo utilise uniquement des données en mémoire.

Les essais SQL `project_towed_drawings_test.sql` et `vessel_gear_test.sql` couvrent les rôles, la séparation entre entreprises et navires, le remplacement et le contrôle de version. Les tests Vitest sont dans `ProjectCatalogDialogs.test.tsx`, `projectTowedDrawings.test.ts`, `VesselGearCards.test.tsx` et `vesselGear.test.ts`.
