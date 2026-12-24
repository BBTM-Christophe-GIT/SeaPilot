# Formations de la fiche RH dans le Planning · 3.167.0

Déployer `20261223151955_planning_hr_trainings.sql` avant le client. La fonction de lecture `planning_hr_trainings()` fournit au Planning les rendez-vous datés de type Formation ou Brevet / certificat, planifiés ou réalisés. Une date de début seule vaut une journée et le dernier jour est inclus. Les échéances, visites médicales et entretiens ne créent aucune formation.

Après la migration initiale, appliquer dans cet ordre les migrations suivantes avant la version 3.167.0.

1. `20261224080000_hr_training_optional_location.sql` rend le lieu facultatif pour les formations et les brevets ou certificats, y compris pour le calcul de l’indicateur RH.
2. `20261224080100_planning_hr_training_details.sql` ajoute la lecture à la demande des informations du rendez-vous.
3. `20261224080200_remove_planning_training_sea_days.sql` ajoute le retrait contrôlé des jours en conflit. Lors d’une découpe qui conserve un jour isolé, si l’heure de fin ne suit pas celle du début, la période se termine à la fin de cette journée.

Les rendez-vous existants sont visibles dès le chargement. Après une modification dans RH, utiliser **Actualiser** sur un planning déjà ouvert. Une annulation ou une suppression retire la formation. Aucune nouvelle diffusion du planning n’est nécessaire. Le titre reste modifiable dans la fiche RH.

## Affichage

Les vues Flotte et Équipages affichent le statut Formation et l’intitulé sur la ligne de la personne. Les jours consécutifs portant le même titre sont regroupés en une plage avec un seul intitulé centré. Les rendez-vous d’origine restent distincts dans la fiche RH. Dans Flotte sans filtre de navire, un collaborateur sans affectation peut apparaître avec sa formation seule.

La formation remplace l’affichage « En Mer » sur les jours concernés, y compris dans le PDF individuel. Dans la grille, le triangle signale le conflit et les hachures rouges délimitent les jours où le statut effectif est « En Mer ». Les autres statuts et les absences restent visibles. Le bouton **Alertes** de la vue **Flotte** regroupe les conflits par formation et par navire. Chaque avertissement indique la première journée en conflit dans la période affichée et ne bloque pas la planification.

Sélectionner la formation dans la grille ou dans **Flotte → Alertes**. La fenêtre indique les jours en conflit dans la période affichée. Si les droits RH le permettent, elle affiche aussi le détail de chaque rendez-vous regroupé, y compris les informations pour l’équipe et le téléchargement de la pièce jointe.

## Retrait des journées en mer

Les gestionnaires peuvent ouvrir l’affectation, modifier le statut d’un jour ou choisir **Supprimer « En Mer »**. Vérifier les navires et les dates indiqués avant de confirmer. L’alerte du ruban cible un seul navire. Les autres dates, les statuts différents et les rendez-vous RH sont conservés.

Le serveur vérifie les dates des rendez-vous, le marin, l’affectation et les statuts journaliers. En cas de conflit périmé, actualiser la grille. La suppression utilise les contrôles d’édition, les verrouillages et l’historique de la grille. Elle raccourcit ou découpe les périodes en conservant les notes des jours restants.

La simple consultation ne change pas les données du planning. Tant que les journées en mer restent enregistrées, elles réapparaissent si la formation est déplacée ou annulée. Après une suppression confirmée, les journées retirées ne sont pas recréées automatiquement. Comme pour les autres modifications du planning, diffuser la nouvelle version aux équipages selon le processus habituel.

## Accès et vérifications

Les fonctions de lecture utilisent les droits et les politiques de sécurité du compte connecté. Elles contrôlent la société active et l’accès en lecture au Planning. Marin et Capitaine accèdent uniquement à leurs propres rendez-vous. Si le module RH est masqué, seul le libellé générique Formation est transmis. Les champs privés sont chargés à l’ouverture du détail et restent en dehors des exports, des versions diffusées et du journal de suppression.

Exécuter les tests SQL `hr_action_planning_test.sql`, `radar_hr_aggregates_test.sql`, `planning_hr_trainings_test.sql` et `remove_planning_training_sea_days_test.sql` sous `supabase/tests` sur la base de test, puis `pnpm test src/features/planning`. Vérifier une formation sur plusieurs jours avec un jour de repos au milieu, une modification concurrente et l’annulation de la confirmation.
