# Jours fériés dans le Planning

Appliquer `20261224083000_planning_holiday_profiles.sql` puis `20261224090000_planning_holiday_preferences.sql` avant de déployer le client. La table `planning_holiday_profiles` conserve les autorisations par société et par profil. La table `planning_holiday_preferences` stocke le choix de chaque utilisateur pour sa société active.

La fonction `planning_holiday_permissions()` renvoie les droits et le choix de l’utilisateur connecté. Si la lecture des droits échoue, le bouton reste masqué. Seul un clic dans le Planning déclenche `planning_save_holiday_preference(p_enabled)`. En cas d’échec, le bouton reprend son état précédent et un message invite à réessayer. La démonstration reste sans écriture.

Dans **Administration → Planning → Jours fériés**, seuls les administrateurs peuvent modifier les droits de la société active. Par défaut, les cinq profils Admin, Direction, Armement, Capitaine et Marin ont accès au bouton. Pour un compte qui cumule plusieurs profils, une seule autorisation suffit. Ce réglage ne donne aucun droit supplémentaire sur les vues du Planning.

## Vérification

1. Ouvrir **Flotte** avec un compte qui n’a jamais modifié ce réglage. Les jours fériés sont masqués. Activer **Jours fériés** puis se déconnecter. Vérifier que le choix est conservé à la reconnexion, y compris dans un autre navigateur. Refaire le test après désactivation.
2. Dans **Flotte**, **Projet** et **Équipages**, vérifier que **Fête nationale** apparaît une seule fois le 14 juillet. Déplier les lignes des navires, bureaux, projets et équipages. Le même fond gris clair, hachuré en diagonale, doit couvrir toute la colonne. Le nom ne se répète pas dans les cases. Le calendrier couvre la France métropolitaine, cas général, sans les particularités locales.
3. Vérifier une mission sur plusieurs jours et un statut au même endroit. Les deux restent au premier plan avec leurs couleurs, leurs textes et leurs commandes. Les hachures ne doivent ni les recouvrir ni intercepter de clic. Masquer les jours fériés et vérifier que les missions, statuts et soldes restent identiques.
4. Sur le même poste, connecter un autre utilisateur du même profil et vérifier que son choix est indépendant.
5. Retirer le droit à un profil de test, rouvrir le Planning avec un compte qui possède uniquement ce profil et vérifier que le bouton disparaît. Rétablir le droit et vérifier que le compte retrouve son choix.

Les tests SQL `planning_holiday_profiles_test.sql` et `planning_holiday_preferences_test.sql` vérifient les autorisations et l’isolation des comptes et sociétés sur la base de test.
