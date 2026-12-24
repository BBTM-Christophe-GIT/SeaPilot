# Jours fériés des bureaux dans le Planning

Appliquer `20261224083000_planning_holiday_profiles.sql` avant de déployer le client. La table `planning_holiday_profiles` conserve les autorisations par société et par profil. Si la lecture des droits échoue, le bouton reste masqué.

Dans **Administration → Planning → Jours fériés**, seuls les administrateurs peuvent modifier les droits de la société active. Par défaut, les cinq profils Admin, Direction, Armement, Capitaine et Marin ont accès au bouton. Pour un compte qui cumule plusieurs profils, une seule autorisation suffit. Ce réglage ne donne aucun droit supplémentaire sur les vues du Planning.

## Vérification

1. Ouvrir **Flotte**. Les jours fériés sont masqués à l’ouverture. Cliquer sur **Jours fériés** puis passer à **Équipages** avec un compte habilité. Le choix reste actif jusqu’à un second clic ou à la fermeture du module.
2. Vérifier le 14 juillet dans **Armement - Cherbourg** et sur un navire. Seules les cases des bureaux affichent **Fête nationale** sur fond gris clair. Le calendrier couvre la France métropolitaine, cas général, sans les particularités locales.
3. Vérifier que les commandes habituelles restent accessibles sur une case occupée et que les statuts et les soldes ne changent pas.
4. Retirer le droit à un profil de test, rouvrir le Planning avec un compte qui possède uniquement ce profil et vérifier que le bouton disparaît. Rétablir le droit après le contrôle.
