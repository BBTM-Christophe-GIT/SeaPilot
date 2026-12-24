# Pilotage des processus et radar d’accueil

## Audit et périmètre de la préversion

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
- **Rapport PDF** reprend les processus, leurs objectifs et les catégories. Les chapitres détaillés se sélectionnent séparément. Un chapitre commun à plusieurs processus apparaît une seule fois dans **Rapports transversaux**. Le rapport du radar conserve le détail mensuel des critères techniques.

## Interprétation du score

La préversion retient la moyenne simple des avancements des objectifs actifs du processus, arrondie au dixième. Lier une mesure ne modifie pas le pourcentage saisi dans la politique. Un volume, une quantité de carburant et un taux de fréquence ne peuvent pas être additionnés comme des pourcentages d’atteinte.

Sans objectif mesuré, le score est la moyenne des axes techniques disponibles. Un axe entier conserve sa pondération d’origine. Si ses critères sont répartis, chaque processus reçoit la moyenne de ses critères renseignés dans cet axe. Les sous-critères des registres ne sont pas comptés deux fois. Une mesure à zéro compte. Une valeur indisponible affiche un tiret et ne crée aucun point artificiel sur le radar.

L’année courante est sélectionnée par défaut. Les cartes et la synthèse utilisent la dernière année choisie. Pour une année passée, la progression est le dernier suivi disponible au 31 décembre pour les objectifs encore actifs. Les liens, le classement et les intitulés restent actuels. Les périodes historiques supplémentaires du rapport radar restent techniques. Les actions ouvertes et les statuts des brevets sont des situations à la date de lecture. Les filtres de projet ne ventilent ni les objectifs de compagnie ni le radar. À périmètre égal, MARAD peut présenter un décalage entre la lecture directe de l’accueil et son dernier relevé enregistré dans les rapports.

## Accès et mise en service

Appliquer, dans l’ordre, `20261224120000_qhse_policy_indicator.sql` et `20261224121000_kpi_organization.sql` avant mise en production. Voir [les droits et les migrations de la politique](qhse-policy.md). Aucun changement de variable d’environnement. Sans configuration enregistrée, le classement initial est utilisé. Une erreur de lecture de la configuration désactive l’édition avec un avertissement.

Les profils Administration et Direction peuvent modifier le classement dans le module KPI. L’accès à la politique est contrôlé séparément. Sans accès KPI, le radar technique reste disponible pour les profils habilités. Les données RH globales sont limitées aux profils de compagnie disposant du module RH, puis filtrées par fonction, section et catégorie de document. Le journal médical est exclu. Les tests de droits utilisent des identités SQL et des fixtures de profils indépendantes.

La préversion Vercel utilise une compagnie de démonstration en mémoire. Les changements persistent pendant la navigation et sont réinitialisés au rechargement complet du navigateur. Les migrations sont testées en transaction sur une base locale. La préversion ne les applique pas à la base de production.
