# Pilotage des processus et radar d’accueil

## Audit et périmètre

Les mesures étaient réparties entre la synthèse KPI, les chapitres PDF, le radar technique et les tableaux RH/Brevets. La politique QHSE possédait ses axes et son historique, sans lien stable avec une mesure. Reprendre directement les axes techniques aurait notamment laissé la pharmacie dans Sécurité et les visites médicales dans les RH.

Le catalogue `src/features/kpi/kpiIndicatorCatalog.ts` recense 93 clés stables. Une clé figure dans une seule catégorie. Une même mesure peut en outre être liée à plusieurs objectifs. Le classement initial, modifiable dans **KPI → Organiser**, est défini dans `kpiOrganization.ts`.

| Processus | Catégories | Indicateurs | Périmètre initial |
| --- | ---: | ---: | --- |
| Ressources humaines | 6 | 24 | Effectifs, mouvements, ancienneté, démographie, brevets, formations et entretiens |
| Qualité | 5 | 13 | SMS, audits, plan d’action, gouvernance et satisfaction |
| Sécurité | 5 | 28 | Exposition, accidents, prévention, exercices, LSA et produits chimiques |
| Environnement | 3 | 7 | Consommations, émissions et déchets |
| Santé | 2 | 8 | Visites médicales, conformité et pharmacie |
| Maintenance | 3 | 5 | Maintenance MARAD, stock, certificats de flotte, levage et remorques |
| Opérations | 3 | 8 | Escales, durées et achats |

Les dix indicateurs du chapitre RH/Brevets reprennent les calculs du module RH. Les valeurs d’effectifs à la date d’édition et en fin d’exercice restent distinctes. Les indicateurs optionnels dépendent des droits et des sources disponibles. La préversion sans MARAD présente 91 indicateurs sur les 93 du catalogue.

## Utilisation

- L’accueil et les cartes utilisent le même ordre de processus et la même fonction de calcul. Sélectionner un sommet puis **Voir les indicateurs KPI** déplie la carte correspondante. **Détails techniques** conserve le suivi des tâches. Le comparatif des unités garde ses critères techniques.
- Dans **Organiser**, les flèches déplacent un processus, une catégorie ou un indicateur. Déplacer une catégorie transfère tous ses indicateurs. On peut créer un processus vide, y ajouter une catégorie puis y affecter des mesures. L’enregistrement concerne toute la compagnie.
- **Objectifs** affecte un objectif actif de la direction à une carte sans changer son axe stratégique, ses suivis ni ses pièces jointes. Sans affectation explicite, le classement utilise le nom ou l’icône de l’axe, puis le processus de l’indicateur lié. Qualité reçoit les objectifs restant sans correspondance.
- Dans une carte de l’année en cours, **Ajouter un objectif** ou le bouton **+** d’un indicateur ouvre l’éditeur de la politique. L’axe stratégique reste obligatoire. On peut aussi lier, remplacer ou retirer une mesure sur un objectif existant. L’objectif et l’indicateur sont sauvegardés ensemble. En cas de conflit lors du second enregistrement, celui de l’affectation à la carte, le message invite à actualiser et à reprendre l’affectation dans **Organiser**.
- **Années** et **Navires** s’appliquent aux cartes, aux analyses et au PDF. Les sélecteurs du rapport permettent de revenir directement à un exercice et un navire. Pour une sélection multiple, les fiches portent sur l’année la plus récente. Les chapitres comparatifs conservent les autres années.
- **Rapport PDF** inclut initialement tous les chapitres autorisés et toutes leurs pages. **Processus seuls** isole les fiches A4. Chaque processus commence sur une nouvelle page. Les longues listes et les commentaires qui dépassent la page se poursuivent sur une feuille supplémentaire. Le sommaire tient compte de la sélection finale.
- **Indicateurs et commentaires** permet de choisir les lignes de chaque fiche et d’ajouter une note facultative par objectif. Ces réglages concernent uniquement le PDF en cours et son périmètre. Ils ne modifient ni les objectifs ni les poids. Les chapitres détaillés se sélectionnent séparément. La série de chaque indicateur utilise sa propre échelle, avec une ligne de cible lorsqu’elle existe.

## Score pondéré

Dans **Cibles et poids**, choisir pour chaque indicateur un seuil minimal ou maximal et un poids relatif. Les critères techniques de premier niveau commencent à 100 % minimum et poids 1. Les autres indicateurs, y compris les sous-critères déjà représentés par leur parent, restent sans cible jusqu’à leur paramétrage. Les cibles et les poids s’appliquent à la compagnie pour toutes les années.

Une cible atteinte vaut 100 %. Sinon, l’atteinte vaut 100 fois la mesure divisée par le minimum ou 100 fois le plafond divisé par la mesure. L’atteinte est bornée entre 0 et 100 %. Un plafond de zéro dépassé vaut 0 %. On divise la somme des atteintes multipliées par leurs poids par la somme des poids retenus. Le score est arrondi au dixième. Une mesure nulle au sens numérique compte. Une mesure manquante, une cible vide ou un poids de zéro n’entre pas dans la moyenne. Sans mesure éligible le processus est non noté.

Le radar d’accueil utilise cette formule pour l’année en cours. Les filtres de projet ne ventilent ni les objectifs de compagnie ni les critères techniques du radar. À périmètre égal, MARAD peut présenter un décalage entre la lecture directe de l’accueil et le dernier relevé enregistré. Pour une année passée, la progression est le dernier suivi disponible au 31 décembre pour les objectifs encore actifs. Les liens, le classement et les intitulés restent actuels. Les situations sans historique ne sont pas projetées sur les mois passés.

## Matrice de maturité

**Maturité** ouvre la campagne annuelle de la compagnie, commune à tous les navires. Les onglets **Matrice**, **Niveaux** et **Pilotes** permettent de créer, modifier, déplacer et retirer les lignes et les niveaux, de définir les seuils et d’éditer les propositions de pilotes. La section conserve le nom de la feuille d’origine indépendamment du processus KPI. Une catégorie peut attendre sa première tâche. Les pilotes multiples sont du texte libre.

Chaque couple tâche et niveau avec une case **Objectif** cochée compte une fois. Le numérateur compte les mêmes cases avec **Réalisé** coché. Un niveau est atteint dès que son taux atteint le seuil, initialement 100 %. La progression suit l’ordre des niveaux, ignore les niveaux sans objectif et s’arrête au premier seuil manqué. Sans objectif le processus est « Non évalué ». La maturité apparaît sur la carte et dans la fiche PDF. Elle ne modifie ni le score pondéré ni l’avancement des objectifs de la direction.

Le classeur de départ et les données de campagne restent privés. Ils ne sont pas inclus dans le code ou la préversion publique. La reprise de 2026 conserve les sept sections, cinq catégories à compléter, 141 tâches, 147 cases Objectif et cinq cases Réalisé. La répartition initiale suit les cartes existantes.

| Section du classeur | Affectation initiale modifiable |
| --- | --- |
| Administratif et Financier | Qualité |
| Ressources Humaines | Ressources humaines, y compris le suivi commun des brevets et visites |
| Technique | Maintenance |
| Achat - Logistique | Maintenance pour les apparaux de levage et les stocks, Opérations pour le reste |
| Opérations & Commercial | Opérations |
| HSE | Sécurité et Environnement pour les tâches préfixées ainsi, Qualité pour les autres |
| Marins | Sécurité pour les quatre tâches, les rubriques vides suivent leur objet |

## Accès et mise en service

Appliquer, dans l’ordre, `20261224120000_qhse_policy_indicator.sql`, `20261224121000_kpi_organization.sql` puis `20261224134150_kpi_maturity.sql` avant mise en production. Voir [les droits et les migrations de la politique](qhse-policy.md). Aucun changement de variable d’environnement. Sans configuration enregistrée, le classement initial est utilisé. Une erreur de lecture de la configuration désactive l’édition avec un avertissement.

Les profils Administration et Direction peuvent modifier le classement, les cibles et la maturité dans le module KPI. L’accès à la politique est contrôlé séparément. Sans accès KPI, le radar technique reste disponible pour les profils habilités. Les données RH globales sont limitées aux profils de compagnie disposant du module RH, puis filtrées par fonction, section et catégorie de document. Le journal médical est exclu. Les tests de droits utilisent des identités SQL et des fixtures de profils indépendantes.

La préversion Vercel utilise une compagnie de démonstration en mémoire. Les changements persistent pendant la navigation et sont réinitialisés au rechargement complet du navigateur. Les migrations sont testées en transaction sur une base locale. La préversion ne les applique pas à la base de production.
