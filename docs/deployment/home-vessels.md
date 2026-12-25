# Accueil · Navires en 3D · 3.170.0

## Déploiement et accès

Avant de publier le client, appliquer les migrations `20261225195958_home_vessel_roster.sql`, `20261225200004_qhse_event_followup.sql`, `20261225200012_home_vessel_equipment.sql` et `20261225200849_qhse_event_file_gateway.sql` dans cet ordre. La dernière rend la lecture des médias compatible avec la passerelle documentaire qui évalue les droits à partir du chemin du fichier.

Au-dessus de **Pilotage des processus**, les profils Administrateur, Direction et Armement voient les navires actifs de leur entreprise. Les autres profils voient uniquement les navires auxquels le planning confirme leur affectation à l’heure de consultation. Sans affectation active, la liste reste vide. BR71 est exclue de l’accueil.

Les vignettes WebP occupent deux lignes au maximum. Un clic charge la maquette du navire choisi en plein écran. Les positions des marins et du mobilier sont indicatives. Les plans à jour du bord font référence.

Les neuf coques reprennent les teintes de [GOURY](./maquettes-goury-suroit.md). Les lignes de séparation du rouge et du gris d’HIRONDELLE et de HOLENN sont des estimations graphiques, à 0,88 m et 0,43 m dans leurs repères respectifs.

## Retrouver un élément

- À l’ouverture, seules les alertes localisées portent un repère rouge ou orange. Un compteur regroupe celles qui partagent le même point. **Activité** détaille les alertes autorisées, y compris celles sans position, les relevés MARAD par navire, les permis ouverts ou en pause et les événements QHSE non soldés.
- Combiner plusieurs filtres dans **Modules**. La recherche par mots-clés ignore la casse et les accents. Elle couvre les activités, lieux, descriptions, noms, fonctions, registres et équipements chargés dans le périmètre filtré. Elle ne lit pas le contenu des fichiers.
- Dans **Équipage**, sélectionner un marin pour consulter ses alertes et, selon les droits, ouvrir sa fiche RH ou saisir son temps de travail. Le marin accède uniquement à ses propres données RH et horaires.
- Dans **Registres et matériel**, le livre vert ouvre le registre de pharmacie. Les deux autres livres donnent accès au registre des exercices et au registre médical. Le classeur bleu ouvre les procédures QHSE autorisées. Sélectionner le rangement des produits chimiques pour ouvrir leur registre. HOLENN et TENDER n’ont pas d’armoire des certificats.

## Intervenir à bord

Les gestionnaires du registre des remorques peuvent placer une remorque active du même navire sur un treuil libre. Chaque remorque occupe au plus un treuil.

Les droits Flotte et Levage régissent respectivement les fichiers des machines et des treuils. Joindre un ou plusieurs documents privés sous **Plan**, **Procédure**, **Manuel**, **Photo** ou **Spécifications**. Chaque image JPEG ou PNG est limitée à 5 Mo et chaque PDF à 10 Mo. **Photo** accepte uniquement les images.

Les accidents, presque accidents et situations dangereuses restent visibles jusqu’à leur clôture. Le [suivi des déclarations QHSE](./qhse-work-permits.md) détaille les commentaires nominatifs, les statuts, les pièces jointes et les actions correctives.

## Vérification et vignettes

Avec pnpm 10.34.5, exécuter `pnpm test src/features/home src/features/workPermits src/features/marad`, puis `pnpm test:permissions` sur la base locale isolée et `pnpm build`. Vérifier les droits Marin et Capitaine avec des comptes de test authentifiés propres à chaque profil. La simulation de profil ne valide pas les permissions.

Après modification des maquettes, exécuter `pnpm exec node scripts/render-home-vessels.mjs` avec Chromium de Playwright installé. Ajouter `goury` à la commande pour limiter la régénération à ce navire. Vérifier les WebP produits dans `public/vessels/models/`.
