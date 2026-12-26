# SeaPilot - beta · Navires en 3D · 3.170.4

## Déploiement et accès

Avant de publier le client, appliquer les migrations `20261225195958_home_vessel_roster.sql`, `20261225200004_qhse_event_followup.sql`, `20261225200012_home_vessel_equipment.sql` et `20261225200849_qhse_event_file_gateway.sql` dans cet ordre. La dernière rend la lecture des médias compatible avec la passerelle documentaire qui évalue les droits à partir du chemin du fichier.

Ouvrir **SeaPilot - beta** sous **Accueil** dans la barre latérale. Cette page dédiée (`/seapilot-beta`) reprend les droits d’accès de l’accueil et charge séparément les données de la carte. La page d’accueil conserve son tableau de bord.

Les profils Administrateur, Direction et Armement voient les navires actifs de leur entreprise. Les autres profils voient uniquement les navires auxquels le planning confirme leur affectation à l’heure de consultation. Sans affectation active, la liste reste vide. BR71 est exclue de la carte.

Pour la version 3.170.1, appliquer ensuite `20261226063829_home_vessel_roster_employment_periods.sql`. Le calcul de l’équipage tient compte de toutes les périodes d’emploi couvrant la date du jour à Paris. Les heures de relève et les droits de chaque bordée restent applicables.

Depuis la version 3.170.2, chaque vignette affiche les prénoms et noms des marins affectés au navire, dans l’ordre des fonctions du jour. La mention « 0 à bord » reste visible lorsqu’aucun marin n’est affecté.

Les vignettes WebP occupent deux lignes au maximum. Un clic charge la maquette du navire choisi en plein écran. Les positions des marins et du mobilier sont indicatives. Les plans à jour du bord font référence.

Les neuf coques reprennent les teintes de [GOURY](./maquettes-goury-suroit.md). Les lignes de séparation du rouge et du gris d’HIRONDELLE et de HOLENN sont des estimations graphiques, à 0,88 m et 0,43 m dans leurs repères respectifs.

## Maquettes et équipage

- GOURY conserve son étrave et son gaillard. Le bulbe suit le profil COPREXMA 568-10-06 B avec un raccord continu au fond et aux bordés. Les sections transversales sont estimées.
- LE ROZEL et LANDEMER utilisent une coque commune de 38 couples pour le [Damen Stan Tug 1906](https://www.bbtm.fr/flotte-navires-professionnels-pavillon-francais.php), relevée sur la maquette de LANDEMER. Les équipements propres au [ROZEL](https://www.bbtm.fr/_fichiers/2026_-_brochure_le_rozel.pdf) et à [LANDEMER](https://www.bbtm.fr/_fichiers/2026_-_brochure_landemer_2026.pdf) sont conservés.
- Les [photos de KROKDUR](https://www.bbtm.fr/_fichiers/2026_-_brochure_krokdur.pdf) montrent le platelage en bois, la timonerie, le mât et la grue articulée en position de travail. Ces éléments ont servi de références.
- Les tenues distinguent les six fonctions du planning. Le capitaine se trouve à la passerelle, le second et le matelot au milieu de la zone de travail. Le chef mécanicien se trouve à la machine ou près de la propulsion si les volumes intérieurs ne sont pas modélisés. Les noms apparaissent dans **Équipage**. Cliquer sur un nom permet de voir le pont concerné.

## Retrouver un élément

Les alertes d’exercices de sécurité suivent le marin dans son affectation du jour. Cliquer sur le compteur à côté de son nom, la cloche sur la maquette ou une alerte dans **Activité** ouvre son registre dans le volet de droite. Le registre affiche l’année et l’exercice concernés et regroupe les exercices du marin sur tous ses navires. On peut consulter une autre année et exporter le carnet en PDF. Le compteur général du navire exclut ces alertes. Si le marin est à terre, ses échéances restent consultables dans son carnet individuel.

Le 1er janvier à minuit, heure de Paris, les alertes d’exercices de l’année écoulée quittent les compteurs individuels, les repères et le volet **Activité**. La carte se met à jour même si elle reste ouverte ou si l’onglet sort de veille. Les échéances de la nouvelle année apparaissent selon le planning. Le registre conserve l’historique et les autres alertes restent suivies.

- À l’ouverture, seules les alertes localisées portent un repère rouge ou orange. Un compteur regroupe celles qui partagent le même point. **Activité** détaille les alertes autorisées, y compris celles sans position, les relevés MARAD par navire, les permis ouverts ou en pause et les événements QHSE non soldés.
- Combiner plusieurs filtres dans **Modules**. La recherche par mots-clés ignore la casse et les accents. Elle couvre les activités, lieux, descriptions, noms, fonctions, registres et équipements chargés dans le périmètre filtré. Elle ne lit pas le contenu des fichiers.
- Les alertes de suivi du temps de travail sont masquées par défaut dans les compteurs, sur la maquette et dans **Activité**. Pour les afficher, sélectionner **Modules → Équipage**. **Effacer** rétablit la vue par défaut. Les alertes des documents RH restent visibles.
- Cliquer sur un nom sous un navire, sur la maquette ou dans **Équipage** pour choisir **Fiche RH** ou **Suivi du temps de travail** selon ses droits. Fermer la fenêtre pour retrouver la même vue du navire. Les alertes du marin ouvrent le document ou la journée concernés. Un marin accède uniquement à ses propres données RH et horaires.
- Dans **Registres et matériel**, le livre vert ouvre le registre de pharmacie. Les deux autres livres donnent accès au registre des exercices et au registre médical. Le classeur bleu ouvre les procédures QHSE autorisées. Sélectionner le rangement des produits chimiques pour ouvrir leur registre. HOLENN et TENDER n’ont pas d’armoire des certificats.

## Soutes et météo marine

La version 3.170.4 réutilise les droits et les services d’[Opérations en mer](./sea-operations.md). Elle ne nécessite aucune nouvelle migration.

- **Soutes** indique sur chaque vignette autorisée la quantité de carburant et, quand la capacité est connue, le pourcentage de remplissage. « Non renseigné » signale l’absence de stock connu. Sélectionner la jauge pour consulter le dernier relevé dans le volet du navire. Les administrateurs, la direction, l’armement et les capitaines habilités peuvent y saisir ou corriger les niveaux par cuve avec la date et l’heure de Paris. L’enregistrement actualise aussi la vignette. Le marin dispose de la lecture seule dans son périmètre.
- Pour **GOURY**, le point météo se situe au centre de la « Zone de Travaux » du projet P144, parc éolien de Dieppe – Le Tréport. Le calcul utilise la surface du polygone et exclut la zone tampon. En démonstration ou lorsque le projet est inaccessible, la carte conserve le centre de référence du parc (50,149727° N et 1,128467° E).
- Pour les autres navires, **Météo marine** utilise le dernier point de route dont l’heure de passage prévue est écoulée parmi les GO signés accessibles, hors révisions remplacées. Il s’agit d’une position planifiée qui peut être ancienne. La date du point est distincte de l’heure de prévision. Il n’y a aucun suivi GPS. Sans point exploitable, la maquette garde son fond neutre.
- La prévision est demandée à l’ouverture du navire et actualisée toutes les quinze minutes quand la page est visible. Le fond illustre les conditions générales du moment (éclaircies, nuages, pluie, nuit, brouillard, etc.). La mention « Venteux » apparaît à partir de la force 5. Le bandeau en bas à droite indique la hauteur significative de la mer totale (Hs) en mètres, la vitesse en nœuds, la [force Beaufort](https://weather.metoffice.gov.uk/guides/coast-and-sea/beaufort-scale) et la provenance du vent en degrés. Si seule la houle est disponible, le libellé devient « Hs houle ». Déplier le bandeau pour consulter les coordonnées, les horaires de Paris et les sources ou pour actualiser les données.

La vue 3D demande le ciel du moment à `/api/sea-operation-weather?sky=1` pour un seul point authentifié par navire et date. La préversion publique exige en plus `preview=1` sur Vercel. Le serveur transmet à [MET Norway](https://api.met.no/weatherapi/locationforecast/2.0/documentation) les seules coordonnées arrondies au centième de degré. Un cache par point conserve la série horaire au moins trois heures et tient compte de l’expiration annoncée. L’illustration SeaPilot interprète le symbole horaire de Locationforecast ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr)). Les prévisions marines et le ciel peuvent s’afficher indépendamment en cas d’indisponibilité partielle. L’appel du registre GO/NO GO reste inchangé.

## Intervenir à bord

Sur la maquette, le clic droit ou **Maj + F10** propose **Permis de travail**, **Accident**, **Quasi-accident** et **Situation dangereuse** si le registre QHSE autorise le navire. Le formulaire s’ouvre dans le volet de droite, sous la maquette sur un écran étroit. Le lieu sélectionné est prérempli. Cliquer sur la même maquette pour déplacer le repère ou tracer une zone d’exclusion. Le glisser avec le bouton droit déplace la vue. Les repères LSA restent sélectionnables sans pied de présentation.

**Annuler** ou **Échap** ferme la saisie et conserve la vue du navire. Une déclaration enregistrée rejoint le suivi des événements. Un permis reste en attente de signature du capitaine dans le registre avant de rejoindre les permis ouverts.

Les gestionnaires du registre des remorques peuvent placer une remorque active du même navire sur un treuil libre. Chaque remorque occupe au plus un treuil.

Les droits Flotte et Levage régissent respectivement les fichiers des machines et des treuils. Joindre un ou plusieurs documents privés sous **Plan**, **Procédure**, **Manuel**, **Photo** ou **Spécifications**. Chaque image JPEG ou PNG est limitée à 5 Mo et chaque PDF à 10 Mo. **Photo** accepte uniquement les images.

Les accidents, presque accidents et situations dangereuses restent visibles jusqu’à leur clôture. Le [suivi des déclarations QHSE](./qhse-work-permits.md) détaille les commentaires nominatifs, les statuts, les pièces jointes et les actions correctives.

## Vérification et vignettes

Avec pnpm 10.34.5, exécuter `pnpm test src/features/home src/features/workPermits src/features/marad`, puis `pnpm test:permissions` sur la base locale isolée et `pnpm build`. Vérifier les droits Marin et Capitaine avec des comptes de test authentifiés propres à chaque profil. La simulation de profil ne valide pas les permissions.

Après modification des maquettes, exécuter `pnpm exec node scripts/render-home-vessels.mjs` avec Chromium de Playwright installé. Ajouter `goury` à la commande pour limiter la régénération à ce navire. Vérifier les WebP produits dans `public/vessels/models/`.
