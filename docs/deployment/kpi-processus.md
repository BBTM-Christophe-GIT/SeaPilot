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
- **Objectifs** affecte un objectif actif de la direction à une carte sans changer son axe stratégique, ses suivis ni ses pièces jointes. Sans affectation explicite, le classement utilise le nom ou l’icône de l’axe, puis le processus du premier indicateur lié. Qualité reçoit les objectifs restant sans correspondance.
- Dans une carte de l’année en cours, **Ajouter un objectif** ou le bouton **+** d’un indicateur ouvre l’éditeur de la politique. L’axe stratégique reste obligatoire. Après avoir choisi un premier indicateur, **Ajouter un indicateur** permet d’en associer plusieurs à la même tâche. La croix retire uniquement le lien choisi. Les cartes et les rapports présentent ces indicateurs dans l’ordre choisi, avec un avancement et un commentaire par objectif. Les liens ne modifient ni les cibles ni le poids des indicateurs dans les scores. En cas de conflit lors du second enregistrement, celui de l’affectation à la carte, le message invite à actualiser et à reprendre l’affectation dans **Organiser**.
- **Années** et **Navires** s’appliquent aux cartes, aux analyses et au PDF. Les sélecteurs du rapport permettent de revenir directement à un exercice et un navire. Pour une sélection multiple, les fiches portent sur l’année la plus récente. Les chapitres comparatifs conservent les autres années.
- **Rapport PDF** inclut initialement tous les chapitres autorisés et toutes leurs pages. **Processus seuls** isole les fiches A4. Chaque processus commence sur une nouvelle page. Les longues listes et les commentaires qui dépassent la page se poursuivent sur une feuille supplémentaire. Le sommaire tient compte de la sélection finale.
- **Indicateurs et commentaires** permet de choisir les lignes de chaque fiche et d’ajouter une note facultative par objectif. Ces réglages concernent uniquement le PDF en cours et son périmètre. Ils ne modifient ni les objectifs ni les poids. Les chapitres détaillés se sélectionnent séparément. La série de chaque indicateur utilise sa propre échelle, avec une ligne de cible lorsqu’elle existe.

## Score pondéré

Dans **Cibles et poids**, choisir pour chaque indicateur un seuil minimal ou maximal et un poids relatif. Les critères techniques de premier niveau commencent à 100 % minimum et poids 1. Les autres indicateurs, y compris les sous-critères déjà représentés par leur parent, restent sans cible jusqu’à leur paramétrage. Les cibles et les poids s’appliquent à la compagnie pour toutes les années.

Une cible atteinte vaut 100 %. Sinon, l’atteinte vaut 100 fois la mesure divisée par le minimum ou 100 fois le plafond divisé par la mesure. L’atteinte est bornée entre 0 et 100 %. Un plafond de zéro dépassé vaut 0 %. On divise la somme des atteintes multipliées par leurs poids par la somme des poids retenus. Le score est arrondi au dixième. Une mesure nulle au sens numérique compte. Une mesure manquante, une cible vide ou un poids de zéro n’entre pas dans la moyenne. Sans mesure éligible le processus est non noté.

Le radar d’accueil utilise cette formule pour l’année en cours. Les filtres de projet ne ventilent ni les objectifs de compagnie ni les critères techniques du radar. À périmètre égal, MARAD peut présenter un décalage entre la lecture directe de l’accueil et le dernier relevé enregistré. Pour une année passée, la progression est le dernier suivi disponible au 31 décembre pour les objectifs encore actifs. Les liens, le classement et les intitulés restent actuels. Les situations sans historique ne sont pas projetées sur les mois passés.

Sur l’accueil, quand aucune cible du processus n’est active, **Opérations** indique le nombre d’escales renseignées et **Environnement** le carburant consommé en m³. Ces cumuls proviennent des DPR soumis ou validés depuis le 1er janvier, jusqu’au jour courant, dans le périmètre autorisé de la compagnie ou du navire sélectionné. Ils exigent l’accès aux modules KPI et DPR et suivent le classement des indicateurs. Une escale entièrement vide est ignorée. Sans DPR accessible ou sans relevé de carburant, la mesure correspondante reste indisponible. Les cumuls sont exclus du tracé en pourcentage et du classement des priorités. Une cible active conserve la règle de notation de la compagnie.

## Matrice de maturité

La jauge affiche le premier niveau visé dont le seuil reste à atteindre. L’aiguille avance dans son secteur en proportion des cases visées réalisées pour ce seul niveau. Avec trois réalisations sur cinq au niveau 1, elle se place à 60 % du premier secteur, même si d’autres niveaux comportent des réalisations. Une fois tous les seuils validés, elle indique le taux réel du dernier niveau visé. Les niveaux personnalisés se partagent les 240° de la jauge. Une jauge grise sans aiguille distingue les processus non évalués ou indisponibles. La synthèse de la matrice et le PDF conservent le dernier niveau validé et les totaux de la campagne.

La fenêtre affiche toutes les lignes dans un seul tableau, sans pagination ni défilement interne. Chaque tâche apparaît une fois au premier niveau coché dans l’ordre défini. Les tâches sans objectif de niveau sont regroupées à la fin. Les flèches déplacent une tâche dans son groupe. Les filtres ne changent pas les calculs.

### Suivi par niveau, processus et pilote

Sur une carte dépliée, **Objectifs de la politique** regroupe les tâches par premier niveau visé dans l’ordre de la matrice, même si ce niveau est déjà réalisé. Les tâches d’un même niveau gardent leur ordre manuel. Les tâches sans cible viennent ensuite sous **Sans niveau**. Les objectifs indépendants de la matrice restent visibles sous **Autres objectifs**. Les rubriques vides sont masquées.

Le fond de chaque tâche reprend en teinte légère la couleur du secteur de la jauge. Le libellé et le nombre de tâches restent visibles dans chaque en-tête. Pour une échelle personnalisée, la position centrale du niveau détermine le secteur. La teinte décrit le niveau visé, le pourcentage indique l’avancement. La validation des niveaux et le score du processus gardent leurs propres règles de calcul.

**Masquer les tâches à 100 %** est décoché par défaut. La case est partagée entre les cartes et la matrice tant que la page KPI reste ouverte. Elle retire uniquement les tâches dont l’avancement vaut exactement 100 % et conserve les tâches sans mesure ainsi que les objectifs indépendants de la matrice. La jauge et le score conservent le périmètre complet. Le filtre s’applique au suivi par pilote et par processus, aux commentaires affichés et au rapport général, sans supprimer les notes saisies. Décochez la case pour retrouver toutes les tâches.

**Suivi et PDF** ouvre la matrice sur le processus de la carte. Depuis la commande **Maturité**, tous les processus sont sélectionnés au départ.

Dans la barre de filtres, **Pilotes** se trouve après **Projets**. La sélection est partagée avec **Maturité → Matrice**. Cochez une ou plusieurs personnes, bureaux ou équipes pour retrouver les tâches confiées à au moins un des pilotes choisis, à titre principal ou secondaire. **Sans pilote** permet d’inclure les tâches non attribuées. **Tous les pilotes** efface la sélection.

Le filtre par pilote s’applique aux tâches des cartes, à la matrice, aux deux exports de suivi et aux pages de processus du rapport général. Les objectifs indépendants de la matrice réapparaissent avec **Tous les pilotes**. Le rapport général signale le filtre sans nommer les personnes. Les indicateurs, les scores et les jauges gardent leur périmètre. La sélection se combine avec le masquage des tâches terminées, le processus et la recherche. La matrice reste commune à tous les navires de la compagnie.

- **PDF par processus** crée une fiche par processus dans l’ordre des cartes. Chaque tâche apparaît une seule fois avec tous ses pilotes, même si l’on a filtré la liste par l’un d’eux.
- **PDF par pilote** crée une fiche par pilote. Une tâche partagée apparaît sur la fiche de chaque pilote concerné, avec les noms des autres pilotes. En sélectionnant un seul pilote, on obtient uniquement sa fiche.

Les deux exports appliquent les filtres de la matrice. Chaque fiche commence sur une nouvelle page du même fichier et reprend les rubriques par niveau, y compris en cas de changement de page. Les catégories vides sont exclues. Si la matrice contient des changements non enregistrés, le PDF porte la mention **Brouillon**. L’export ne sauvegarde aucune modification. Le rapport général par processus et la fenêtre de commentaires suivent aussi le classement des cartes.

Chaque fiche distingue les tâches terminées, en cours, à démarrer et sans mesure. Elle indique les niveaux visés et réalisés, l’échéance éventuelle et la source du pourcentage. Pour les objectifs liés, le rapport utilise le suivi de la politique QHSE ou le dernier suivi disponible au 31 décembre pour une campagne passée. Les intitulés et les affectations sont ceux de la fiche actuelle. Pour les tâches sans lien, la progression est la part de niveaux visés réalisés. Une progression indisponible ne compte pas comme un zéro.

La lecture et l’export s’appuient sur les données accessibles dans la matrice. Le rapport individuel reste distinct du rapport général QHSE. Il ne consulte pas l’annuaire RH et ne contient ni notes de suivi, ni pièces jointes, ni identifiants internes.

### Édition de la matrice

Une tâche renseignée constitue un objectif. La grille, la carte, le rapport et la politique utilisent le même objectif lié par UUID, même si plusieurs intitulés sont identiques. L’affectation au processus KPI se modifie dans la matrice, l’axe stratégique dans la fiche d’objectif. Les catégories vides restent des emplacements à compléter. Le pilote et le libellé de la fiche priment sur les données initiales de la tâche. Les quatre textes de plus de 250 caractères sont conservés dans la description de l’objectif et dans la tâche d’origine.

Avec les droits d’édition des deux modules, **Modifier la tâche** sur la carte et le crayon de la matrice ouvrent la même fiche. **Classement** permet de choisir le processus, la section, la catégorie et un objectif disponible. **Ajouter un suivi** déplie les champs de progression et les pièces jointes dans la fiche. **Enregistrer** valide ensemble la campagne, les champs de l’objectif, les pilotes et le suivi éventuel. Le retour à la matrice conserve les filtres. Retirer une ligne ou remplacer son lien conserve la fiche et ses suivis. Une ligne sans lien reste visible dans les KPI avec le taux de réalisation de ses cases visées.

Dans la campagne en cours, la progression et les cases **Réalisé** sont liées dans les deux sens.

- Saisir 100 % coche chaque niveau marqué **Objectif**. En cas de baisse ultérieure, les validations acquises restent cochées et redeviennent modifiables.
- Cocher **Réalisé** sur la dernière cible manquante affiche immédiatement 100 % dans la matrice ou la fiche. On peut annuler la coche avant d’enregistrer. Une tâche sans cible, une coche hors cible ou la seule suppression d’un niveau ne déclenchent aucun suivi.
- **Enregistrer** inscrit une seule progression à 100 % pour l’objectif lié. Si vous avez ajouté un suivi, sa date, sa note et ses pièces jointes sont conservées. Pour une nouvelle tâche entièrement réalisée, la progression initiale vaut 100 %.

L’annuaire est réservé aux éditeurs. Il utilise les dates de présence RH du jour à Paris et propose les capitaines, chefs mécaniciens et équipages de tous les navires actifs, indépendamment du filtre du rapport. **Choisir les pilotes** permet de cocher plusieurs collaborateurs, groupes ou bureaux. Le premier pilote est le responsable principal de la politique. L’annuaire regroupe les collaborateurs par bureau ou navire selon leur fonction et les affectations du jour accessibles à l’utilisateur. Les personnes sans affectation connue restent disponibles dans **Autres collaborateurs**. Les suggestions manuelles restent modifiables. Les noms du répertoire ne sont pas copiés en bloc dans la campagne.

**Maturité** ouvre la campagne annuelle de la compagnie, commune à tous les navires. Les onglets **Matrice**, **Niveaux** et **Pilotes** permettent de créer, modifier, déplacer et retirer les lignes et les niveaux, de définir les seuils et d’éditer les propositions de pilotes. La section conserve le nom de la feuille d’origine indépendamment du processus KPI. Une catégorie peut attendre sa première tâche.

Chaque couple tâche et niveau avec une case **Objectif** cochée compte une fois. Le numérateur compte les mêmes cases avec **Réalisé** coché. Un niveau est atteint dès que son taux atteint le seuil, initialement 100 %. La progression suit l’ordre des niveaux, ignore les niveaux sans objectif et s’arrête au premier seuil manqué. Sans objectif le processus est « Non évalué ». La maturité apparaît sur la carte et dans la fiche PDF. Le seuil du processus reste indépendant du score pondéré et de la validation de chaque tâche.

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

Pour la version 3.169.7, appliquer `20261224181244_kpi_complete_policy_progress.sql` après la migration 3.169.6. Les deux écritures de la matrice comparent les cases reçues à la révision enregistrée et synchronisent les objectifs actifs de l’année en cours à Paris. Les autorisations restent inchangées. La migration ne modifie aucune donnée existante.

Pour la version 3.169.6, appliquer `20261224172442_kpi_complete_maturity_goals.sql` après la migration 3.169.4. Les écritures dans la matrice et les suivis de la politique avec ou sans pièces jointes valident les niveaux visés de la campagne courante (année à Paris) pour les objectifs et axes actifs, avec les droits des deux modules. Une sauvegarde combinée avance la révision une seule fois. Un suivi direct modifie la révision de la matrice seulement si de nouvelles cases sont validées. Aucun rattrapage en masse ni modification des campagnes antérieures.

La version 3.169.5 réutilise la configuration enregistrée de la campagne et les droits de lecture existants. Aucune migration ou variable d’environnement supplémentaire n’est requise.

Pour la version 3.169.4, appliquer `20261224162834_kpi_objective_indicators.sql` après la migration 3.169.3 et avant de mettre à jour le client. Les liens multiples sont enregistrés avec l’objectif et sa révision. La première clé reste compatible avec `indicator_id`. La création du PDF par pilote est locale au navigateur et utilise les droits de lecture de la matrice et de la politique.

La version 3.169.3 nécessite `20261224155028_kpi_edit_maturity_objective.sql` après les migrations de la version 3.169.2. La fonction `kpi_save_maturity_objectives` vérifie les révisions de la matrice et de l’objectif avant de valider la fiche. Les pilotes supplémentaires sont enregistrés dans `additional_owners`. Le premier enregistrement de l’historique mentionne le responsable principal. Les nouveaux suivis conservent la liste complète au moment de la saisie. Les entrées historiques restent inchangées. Les correspondances nominatives des anciens codes ont été traitées séparément dans la campagne concernée.

La version 3.169.2 ajoute la migration `20261224151426_kpi_maturity_objectives.sql` après les trois migrations ci-dessous. Elle valide les références par entreprise et campagne et ajoute la création transactionnelle `kpi_save_maturity_objectives`. Le jeu de données privé est repris séparément, sans identifiant ni donnée personnelle dans les migrations. Le classement initial des 141 tâches de 2026 utilise les sept axes existants en fonction du texte, de la catégorie et du service. L’avancement initial reflète les cases visées réalisées à la date de reprise.

Appliquer, dans l’ordre, `20261224120000_qhse_policy_indicator.sql`, `20261224121000_kpi_organization.sql` puis `20261224134150_kpi_maturity.sql` avant mise en production. Voir [les droits et les migrations de la politique](qhse-policy.md). Aucun changement de variable d’environnement. Sans configuration enregistrée, le classement initial est utilisé. Une erreur de lecture de la configuration désactive l’édition avec un avertissement.

Les profils Administration et Direction peuvent modifier le classement, les cibles et la maturité dans le module KPI. L’accès à la politique est contrôlé séparément. Sans accès KPI, le radar technique reste disponible pour les profils habilités. Les données RH globales sont limitées aux profils de compagnie disposant du module RH, puis filtrées par fonction, section et catégorie de document. Le journal médical est exclu. Les tests de droits utilisent des identités SQL et des fixtures de profils indépendantes.

La préversion Vercel utilise une compagnie de démonstration en mémoire. Les changements persistent pendant la navigation et sont réinitialisés au rechargement complet du navigateur. Les migrations sont testées en transaction sur une base locale. La préversion ne les applique pas à la base de production.
