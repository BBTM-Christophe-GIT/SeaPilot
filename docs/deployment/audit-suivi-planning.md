# Suivi des échéances, notifications et planning

Ces changements concernent le client web. Ils ne nécessitent aucune migration, nouvelle permission ou variable d’environnement. Les règles d’accès de la base et les fonctions de publication existantes s’appliquent.

## Accueil

Les listes d’échéances sont demandées par pages de 1 000 lignes. Le tri métier se termine par l’identifiant pour départager les dates identiques. Une page en erreur rend la source indisponible et évite de présenter un total tronqué. Les autres sources restent consultables.

- Les échéances des certificats de flotte, du registre LSA et des documents RH sont filtrées côté serveur sur l’horizon de 90 jours. Les documents sans date qui peuvent signaler une anomalie et les inaptitudes médicales restent examinés. Le registre LSA conserve sa règle fondée sur la date d’échéance.
- Les revues annuelles sont présélectionnées à partir de la date de diffusion. Le calcul du prochain anniversaire reste appliqué, y compris pour le 29 février.
- Les achats refusés sont écartés. Le calcul du stade de traitement reste appliqué à chaque demande.
- Les deux fonctions de notifications pharmacie sont paginées selon leur tri et leur identifiant. Le rapprochement des lignes hors dotation et des alertes de stock intervient après la dernière page.
- La fonction de couverture du temps de travail renvoie un document JSON unique et conserve ses propres règles.

Pour les profils Marin et Capitaine concernés par le périmètre des affectations, les affectations du jour sont toutes lues avant les autres listes. Les filtres de navires et de personnes s’appliquent à chaque page. En l’absence de fiche RH ou d’affectation éligible, aucune extension de périmètre n’est effectuée.

## Cloche

Une erreur de lecture affiche « Notifications incomplètes ». Pour chaque source en échec, la cloche conserve en mémoire les dernières lignes du compte courant et indique la date et l’heure locales de leur vérification. Si la première lecture échoue, elle indique que la vérification est indisponible. « Réessayer » relance les lectures en erreur. La mention « Vous êtes à jour » exige que les vérifications soient terminées, sans erreur et sans élément à traiter.

Le changement de compte, de client ou de périmètre rend les résultats précédents inaccessibles. Les réponses tardives ne remplacent pas une lecture plus récente. La conservation se limite à la session de la page, sans stockage persistant.

## Planning

L’échec d’une lecture complémentaire est signalé au-dessus du calendrier. « Actualiser » relance le chargement. Les certificats de flotte, les entretiens annuels, les formations RH, les métadonnées des versions, l’ordre des fonctions et l’historique peuvent manquer sans empêcher la consultation des affectations. Les visites et leurs prestataires sont lus indépendamment. Les erreurs des absences et des audits sont également signalées.

Les règles et documents RH utilisés pour les contrôles d’affectation, les navires, les personnes et les données de la grille restent indispensables. Un refus d’accès lors du chargement principal ferme la grille. Une panne réseau pendant l’actualisation peut laisser affichée la dernière grille du même compte avec un message d’erreur. Le changement de profil réinitialise également les sélections et dialogues. Les profils limités à la publication continuent à consulter exclusivement la dernière diffusion autorisée.

### Affichage du calendrier

Les lignes repliées sont exclues du rendu. Un observateur partagé par zone de défilement repère les lignes visibles et anticipe le défilement sur 320 pixels. Hors de cette zone, le planning suspend les mesures de titres, les mises à jour de largeur au zoom, la création des cases de fond et l’affichage quotidien des soldes. Les libellés, affectations et annotations restent présents. Les filtres, sélections, raccourcis et modèles d’export travaillent sur les données complètes.

La touche Tab rétablit les cibles au clavier. L’impression du navigateur rétablit toutes les cases des lignes dépliées avant la mise en page. Les impressions PDF conservent leurs données complètes, indépendamment de la zone visible et de l’état des lignes. En l’absence d’IntersectionObserver, le calendrier conserve le rendu intégral.

## Vérifications ciblées

- Contrôler une échéance en 1 001ᵉ position et simuler une seconde page indisponible.
- Faire échouer une lecture de la cloche après un succès puis dès l’ouverture. Réessayer et changer de compte pendant une requête.
- Tester une panne des certificats, un refus d’accès et l’indisponibilité des règles avec les fixtures des profils réels.
- Déplier, zoomer et faire défiler une grille. Vérifier la navigation au clavier, la sélection, la recherche et le retour à l’affichage normal après impression.
