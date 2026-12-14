# Radar — périmètres et comparaison des entités

`fetchProcessPerformanceDashboard` complète le chargement historique avec un résultat contenant le périmètre global autorisé et les processus de chaque entité accessible. `fetchProcessPerformance` conserve son retour historique sous forme de liste de processus.

Le catalogue des entités provient de `vessels` sous RLS : navires, quais et bureaux actifs. Il respecte le tri partagé `compareFleetAssets` : navires du plus long au plus court, puis quais et bureaux. Un profil terrain reçoit uniquement les entités de ses affectations courantes autorisées ; aucun périmètre compagnie n’est utilisé par défaut lorsqu’il manque une affectation.

Les processus de chaque entité utilisent les mêmes critères, poids, échéances et règles de calcul que le périmètre global. Une obligation non applicable reste `null`, sans conformité inventée. Un registre LSA ou remorques absent sur un navire autorisé est en revanche une obligation non remplie : note 0 et action de saisie. Une source inaccessible ou un chargement incomplet reste identifié comme indisponible et n’est pas assimilé à un registre absent.

Les collaborateurs sont rattachés aux entités par les affectations Planning couvrant la date courante et non annulées. Les personnes sans affectation restent dans le bilan compagnie ; elles ne sont pas recopiées dans chaque navire ou bureau. Dans le détail des actions RH, le capitaine conserve le périmètre de sa bordée et le marin son propre dossier. Le score commun est calculé séparément.

Les achats et certificats sont rattachés par identifiant d’entité. En l’absence d’identifiant, un nom exact normalisé peut être utilisé ; un identifiant étranger n’est jamais remplacé par un nom homonyme. Les sites d’audit de bureaux ou quais sans `vessel_id` sont rapprochés par nom exact, sans recherche partielle ni rapprochement supposé.

Le chargement initial utilise `includeEntities:false` : synthèse globale et catalogue, sans portraits RH ni calcul de toutes les unités. `entityIds:[id]` calcule ensuite une seule unité ; la comparaison charge les autres à la demande. Les sources sont réutilisées pendant 30 secondes dans un cache mémoire borné et isolé par client, droits, personne, modules et date. Les registres partagent les inventaires et métadonnées FDS. Les présences détaillées des exercices utilisent le RPC mensuel existant. Le registre médical est retiré du radar, sans changement du module ni lecture de données cliniques.

« Comparer les unités » utilise leurs noms comme axes et une moyenne à poids égaux des processus notés, avec couverture explicite. Une source indisponible suspend le total. Un clic ouvre le radar des processus de l’unité ; un clic sur un processus ouvre ses composantes en barres horizontales. La liste de chips n’a aucun défilement interne.

Les tests couvrent les entités navire/quai/bureau, le tri, les RH non affectés, les périodes passées/futures/annulées, les sites d’audit nommés, les rôles réels, les catégories médicales masquées et la réutilisation des lectures des registres. Le nouveau RPC des exercices et ses garde-fous sont livrés par `20261102074236_process_exercise_monthly_performance.sql`, avec tests SQL des profils réels ; les règles d’accès existantes restent la référence.

## Comparer deux comptes sur le même navire

Choisir le navire dans **Périmètre du radar**, puis actualiser la performance sur les deux postes. L’heure de lecture correspond au début du chargement des données, en heure de Paris. Les filtres de la file des priorités agissent séparément.

Un compte embarqué affecté à un seul navire reçoit dès l’ouverture les mêmes indicateurs que le bureau filtré sur ce navire. La sélection explicite du navire et la comparaison des unités utilisent la même projection. Un périmètre personnel couvrant plusieurs unités, la vue compagnie, les bureaux et les quais conservent leurs calculs propres.

- **Exercices**. Toutes les bordées du navire participent au score. Chaque obligation est comptée une fois par personne, type et période civile close, au vu des jours de présence et des participations aux rapports soumis ou validés. Les participations TBT restent hors score. Le nombre de personnes évaluées compte les personnes ayant au moins une obligation close.
- **RH**. La note et l’effectif communs utilisent les affectations du jour hors annulations et les périodes d’emploi. Les détails nominatifs, les actions et les présences restent limités aux données accessibles au compte.
- **Audits ISM**. La campagne annuelle pèse 75 % et le traitement des écarts 25 % quand les deux critères sont applicables. Une campagne terminée avec onze écarts ouverts donne 75 %.
- **Achats, flotte et procédures**. Les mêmes rattachements s’appliquent à chaque session. Les procédures retenues doivent être publiées et le nom du navire doit être sans ambiguïté.
- **Registres**. Produits chimiques, LSA, pharmacie, levage et remorques utilisent déjà les inventaires complets du navire accessible, indépendamment de la bordée.

## Déploiement et contrôle

Appliquer dans l’ordre les quatre migrations `20261214123001` à `20261214123004` avant la publication du client. Seul le point d’entrée `vessel_radar_scores` accepte les identifiants sélectionnés. Il vérifie le compte, la société active, le module et les navires autorisés. La date de calcul est celle de Paris. Les fonctions de calcul ne peuvent pas être appelées directement par le client. Aucune modification des politiques de lecture des dossiers.

`fetchProcessPerformanceDetails` lit les actions accessibles. `fetchProcessPerformanceDashboard` superpose les scores communs en un appel groupé. En cas d’échec, les scores concernés sont indiqués indisponibles. L’actualisation relance les lectures. Les quatre suites SQL (agrégats et rôles) sont intégrées à `pnpm test:permissions`.
