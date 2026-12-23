# Formations de la fiche RH dans le Planning · 3.166.0

Déployer `20261223151955_planning_hr_trainings.sql` avant le client. La fonction de lecture `planning_hr_trainings()` fournit au Planning les rendez-vous datés de type Formation ou Brevet / certificat, planifiés ou réalisés. Une date de début seule vaut une journée et le dernier jour est inclus. Les échéances, visites médicales et entretiens ne créent aucune formation.

Les rendez-vous existants sont visibles dès le chargement. Après une modification dans RH, utiliser **Actualiser** sur un planning déjà ouvert. Une annulation ou une suppression retire la formation. Aucune nouvelle diffusion du planning n’est nécessaire. Le titre reste modifiable dans la fiche RH.

## Affichage

Les vues Flotte et Équipages affichent le statut Formation et l’intitulé sur la ligne de la personne. Les jours consécutifs portant le même titre sont regroupés en une plage avec un seul intitulé centré. Les rendez-vous d’origine restent distincts dans la fiche RH. Ouvrir la plage pour afficher le texte intégral et les dates. En cas de chevauchement, une ligne supplémentaire préserve les affectations et les absences. Dans Flotte sans filtre de navire, un collaborateur sans affectation peut apparaître avec sa formation seule. Le PDF individuel reprend les dates et le titre de la personne sélectionnée.

Les rendez-vous sont lus indépendamment de la version diffusée. Cette présentation ne modifie ni les données opérationnelles, ni les soldes, ni les exports de paie. Elle n’ajoute aucune affectation, absence ou inscription à un calendrier externe.

## Accès et vérifications

La fonction utilise les droits et les politiques de sécurité du compte connecté. Elle contrôle la société active et l’accès en lecture au Planning. Les gestionnaires autorisés accèdent aux formations visibles dans leur société. Marin et Capitaine accèdent uniquement à leurs propres rendez-vous. Si le module RH est masqué, seul le libellé générique Formation est transmis. Aucune note, pièce jointe, adresse ou identité du responsable n’est transférée.

Exécuter `supabase/tests/planning_hr_trainings_test.sql` sur la base de test et `pnpm test src/features/planning`. Vérifier une formation sur plusieurs jours, un changement de date et une annulation dans les deux vues et le PDF. En cas de retour à la version précédente, la fonction peut rester en place sans modifier le planning publié.
