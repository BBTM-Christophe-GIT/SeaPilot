# Maintenance MARAD pour la flotte

À l’ouverture de **Maintenance → Marad**, la synthèse affiche le dernier relevé sauvegardé de chaque navire accessible, puis s’actualise automatiquement en arrière-plan. Le filtre **Flotte** ou **Navire** reste disponible pendant la lecture. En cas d’indisponibilité temporaire de MARAD, les relevés sauvegardés restent affichés. Les listes détaillées et la frise s’alimentent lorsque les fiches MARAD sont reçues.

La synthèse montre les tâches par statut, les retards critiques et les pièces sous leur minimum ou en rupture. Les listes permettent de rechercher une tâche ou une pièce et d’ouvrir sa fiche avec les champs transmis par MARAD. L’export **Exporter les indicateurs en PNG** télécharge la synthèse du périmètre affiché, avec la date, la couverture et les graphiques. Les compteurs partiels indiquent le nombre de navires couverts.

La frise **Échéances et expirations** affiche chaque mois de janvier à décembre pour l’année sélectionnée. Choisissez les échéances des tâches ou les expirations des pièces. **Exporter le graphique en PNG** télécharge la frise de l’année, de la source et du périmètre affichés. Les barres de **Répartition du stock** montrent l’état des références au moment du relevé. Les dates proviennent des fiches courantes de l’API MARAD. [Inventaire des données MARAD](./marad-api-inventory.md)

## Score Maintenance

L’axe **Maintenance** du diagramme d’accueil se renseigne automatiquement à l’ouverture et lors d’un changement de périmètre. Le calcul porte sur les navires suivis et accessibles au compte. Sélectionner l’axe permet de voir ses composantes et d’actualiser le relevé.

- **Tâches de maintenance, 75 % du score.** Pourcentage de tâches à jour ou proches de l’échéance parmi les tâches à jour, proches de l’échéance ou en retard. Une tâche sans intervalle ou sans statut reconnu est visible dans le tableau de bord et ne participe pas au calcul.
- **Pièces en stock, 25 % du score.** Pourcentage de références dont la quantité connue est positive et atteint le minimum lorsqu’un minimum positif est renseigné. Une quantité inconnue est exclue du calcul. Les références sont comptées par navire.

Les numérateurs et dénominateurs sont additionnés sur les navires du périmètre avant calcul des pourcentages. Le score reste indisponible lorsqu’un des deux relevés manque pour un navire ou lorsqu’un des deux pourcentages ne peut pas être calculé.

## Évolution mensuelle de la maintenance

Sous les indicateurs de maintenance, le graphique **Évolution mensuelle de la maintenance** affiche par défaut les courbes du score global, de la ponctualité des tâches et de la conformité du stock sur une échelle commune de 0 à 100 %. Les valeurs exactes de janvier à décembre sont consultables pour l’année et le périmètre choisis. Le sélecteur permet d’afficher un score seul ou de suivre les tâches en retard, les retards critiques et les ruptures. L’écart par rapport au mois précédent s’affiche en points de pourcentage pour les scores et en nombre pour les compteurs. En janvier, la comparaison peut reprendre le relevé de décembre précédent. Le graphique peut être téléchargé en PNG.

Chaque mois utilise le dernier relevé complet sur une même journée en heure de Paris. Si aucune journée ne couvre tous les navires, le graphique indique la couverture du relevé le plus complet et laisse la valeur du périmètre indisponible. Le mois en cours est provisoire. Les courbes s’interrompent lorsqu’un score manque, et une comparaison exige deux mois consécutifs renseignés sur le même ensemble de navires. Les dates d’échéance et d’expiration des fiches en cours restent consultables dans la frise.

La collecte quotidienne enregistre les compteurs agrégés par navire et par jour. Un relevé entre dans l’historique quand les lectures tâches et stock ont toutes deux abouti. La collecte démarre à son activation et les deux API de lecture fournissent des états courants. Les fiches détaillées restent consultables dans la synthèse du dernier relevé à la demande.

Appliquer `20261208084617_marad_daily_snapshots.sql` avant le déploiement. La collecte Vercel sur `/api/marad-collection` est planifiée à 04 h 15 UTC. Elle utilise `CRON_SECRET` et `SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` côté serveur, avec la clé et la société MARAD déjà configurées. La lecture `GET /api/marad-indicators?view=history&year=<année>` utilise les droits et navires suivis du compte connecté. [Sécurisation des tâches Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs)

Appliquer `20261208091057_marad_latest_snapshots.sql` pour activer la restitution des relevés sauvegardés à l’ouverture. `GET /api/marad-indicators?view=opening` inclut les compteurs du dernier relevé disponible des navires suivis et autorisés. Les lectures automatiques à l’ouverture fournissent les fiches détaillées. La collecte quotidienne alimente les sauvegardes.

## Sélection des navires suivis

Avec un compte Administrateur, ouvrez **Navires suivis** dans le groupe **Configuration**, cochez les navires qui disposent d’un accès MARAD et cliquez sur **Enregistrer**. Cette sélection est partagée par la société et peut être vide. Les autres profils voient les navires suivis auxquels ils ont accès, selon leurs droits et leurs affectations. La sélection initiale de BBTM comprend **GOURY, LANDEMER, LE ROZEL et SUROIT**.

Appliquer la migration `20261207090314_marad_vessel_settings.sql` avant de déployer le code qui utilise cette sélection.

**Ouvrir MARAD** lance dans un nouvel onglet le lien direct si les Liens utiles de la société proposent un lien MARAD unique vers un navire. Le portail MARAD sert de destination par défaut. [Portail MARAD](https://www.marad.online/)

## Configuration Vercel

Demander à MARAD une clé dédiée à SeaPilot avec un accès en lecture à `GET /api/JobOperations` et `GET /api/Parts/GetPartsPerVessel` pour les navires autorisés de la société. Dans le projet Vercel `sea-pilot`, ouvrir **Environment Variables**, choisir **Production** et ajouter les variables ci-dessous. Elles restent côté serveur et s’utilisent sans préfixe `VITE_`. Redéployer pour les appliquer. [Service d’intégration MARAD](https://www.marad.com/services/integration) · [Variables Vercel](https://vercel.com/docs/environment-variables)

| Variable | Valeur |
| --- | --- |
| `MARAD_API_KEY` | Clé unique MARAD pour la société. Sélectionner le type **Secret** et saisir la clé directement dans Vercel. |
| `MARAD_SEAPILOT_COMPANY_ID` | Identifiant numérique de la société active dans SeaPilot. |
| `MARAD_VESSEL_NAMES` | Facultatif. Objet JSON associant les identifiants SeaPilot aux noms exacts dans MARAD uniquement pour les navires dont le nom diffère, par exemple `{"42":"Nom exact dans MARAD"}`. |

Dans **Table Editor** du projet Supabase de production, relever `id` dans `public.companies`. Dans `public.vessels`, vérifier les navires actifs de ce `company_id` avec `asset_kind = vessel`. Si le navire porte le même nom dans les deux applications, la correspondance est automatique. Pour un nom différent, repérer l’`id` du navire SeaPilot et copier le nom exact de sa fiche MARAD dans `MARAD_VESSEL_NAMES`. Chaque nom MARAD résolu doit désigner un seul navire de la flotte.

Si l’ancien couple `MARAD_SEAPILOT_VESSEL_ID` et `MARAD_VESSEL_NAME` reste renseigné, il fournit une correspondance pour ce navire en l’absence d’une entrée dans `MARAD_VESSEL_NAMES`. La fonction réutilise `SUPABASE_URL` ou `VITE_SUPABASE_URL` et la clé Supabase existante (`SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` ou `VITE_SUPABASE_ANON_KEY`).

## Lecture et vérification

`GET /api/marad-indicators` liste les navires suivis accessibles au compte. `PUT /api/marad-indicators` enregistre la sélection pour un administrateur. Ces deux requêtes se limitent à SeaPilot. Les lectures avec `?vesselId=<id>&view=dashboard` apportent les fiches et les compteurs à la demande dans Marad. La vue `maintenance` utilisée au chargement du diagramme d’accueil reçoit uniquement les compteurs. La requête `?vesselId=<id>` reste disponible pour le compteur des tâches en retard. SeaPilot transmet le nom du navire à MARAD après vérification des droits et de la sélection, puis respecte le délai de reprise indiqué en cas de limitation. [Inventaire des données MARAD](./marad-api-inventory.md) · [Limites d’appels](https://external02.marad.ms/api/releasenotes) · [Conditions MARAD, article 14](https://www.marad.com/legal/terms)

1. Ouvrir **Maintenance → Marad** et vérifier l’apparition des relevés sauvegardés, puis l’actualisation automatique. Vérifier la flotte visible, les graphiques mensuels, le détail d’une tâche, celui d’une pièce et l’export PNG. Dans l’accueil, vérifier le chargement automatique du score **Maintenance**, puis sélectionner un navire suivi et vérifier le périmètre de la lecture.
2. Tester un compte Administrateur, des comptes Direction et Armement autorisés et des comptes réels Marin et Capitaine. Vérifier l’enregistrement de la sélection avec l’administrateur, les affectations embarquées et le refus d’une lecture hors périmètre ou pour un navire non suivi.
3. Vérifier qu’une réponse indisponible ou limitée apparaît comme telle et qu’un total partiel indique que des navires manquent.
