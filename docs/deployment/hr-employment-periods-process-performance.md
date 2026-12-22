# RH — réembauches, indicateurs et suivi des actions

## Périodes d’emploi

La rubrique **Données contractuelles → Parcours dans la compagnie → Gérer les périodes** permet de conserver plusieurs embauches et départs pour une même personne. Chaque période porte son contrat et son motif de départ. Clôturer la période précédente avant d’ajouter une réembauche ; les interruptions sont conservées et les chevauchements sont refusés côté application et côté base.

La migration `20261101215413_hr_employment_periods.sql` ajoute `people.employment_periods` et reprend les dates existantes sans créer de doublon de collaborateur. Le déclencheur synchronise les colonnes historiques `hired_on`, `departed_on`, `contract_type`, `departure_reason` avec la dernière période. Les éditions des anciens champs mettent à jour cette dernière période et conservent les périodes antérieures.

La migration complémentaire `20261101220454_hr_employment_history_validation.sql` protège aussi les remplacements explicites de l’historique dans le déclencheur, même à travers une future API privilégiée. Les éditions en libre-service des champs de date historiques déjà autorisés restent compatibles.

Les règles RLS existantes de `people` restent applicables : les profils Admin, Direction et Armement autorisés dans la compagnie peuvent gérer l’historique. Le nouvel éditeur n’est pas proposé en libre-service Marin ou Capitaine. Les contrôles d’accès ne reposent pas sur une simulation de ces profils dans une session de gestionnaire.

L’enregistrement explicite d’une dernière période ouverte réactive aussi la fiche (`active = true`) pour les modules qui utilisent encore ce drapeau. Le statut RH et les indicateurs restent calculés à partir des dates ; une réembauche future n’est pas ajoutée prématurément à l’effectif actuel.

Dans **RH / Brevets → En poste**, une fiche active avec un contrat terminé et une réembauche enregistrée apparaît une seule fois, avec la mention **Retour prévu**. La date de reprise est visible pour les profils habilités à consulter les données contractuelles. La fiche quitte la liste **Anciens** pendant cette attente. Les premières embauches futures restent accessibles via la liste complète. Les indicateurs d’effectifs continuent de suivre les dates réelles.

## Convention de calcul

- L’embauche est incluse et le départ est exclu, conformément à la convention déjà utilisée dans les indicateurs SeaPilot. Un départ le même jour que l’embauche reste accepté pour préserver les données existantes ; cette période contribue zéro jour aux effectifs et à l’ancienneté.
- L’effectif à une date compte chaque personne une seule fois si une de ses périodes couvre cette date. Une absence entre deux contrats n’est pas comptée.
- Les sorties et le turnover comptent chaque départ de période dans la fenêtre de calcul, même si la personne est revenue depuis. Le turnover CDI sélectionne les périodes CDI, et non le seul contrat actuel.
- Le détail des sorties reprend le contrat et le motif de la période concernée. L’effectif moyen reste une moyenne des effectifs quotidiens.
- L’ancienneté moyenne correspond au cumul des durées travaillées des collaborateurs présents ; les interruptions et périodes futures sont exclues.
- Les lectures RH sont paginées par lots de 500, avec un ordre déterministe comprenant l’identifiant, pour dépasser les limites de lignes du serveur.

## Indicateurs et navigation

### Plan de formation et rapport KPI RH

Le plan porte sur les échéances de l’année suivante, indépendamment de l’année choisie pour les indicateurs. Pour chaque formation et certificat médical, la fiche doit être active et une période d’emploi doit couvrir la date d’échéance. Le jour d’embauche est inclus, le jour de départ est exclu. Une réembauche peut donc couvrir une autre échéance du même plan. Le récapitulatif financier, le cumul trimestriel et les lignes du plan utilisent les mêmes actions. Les libellés EM I, II et III reprennent les tarifs des intitulés complets.

Dans le ruban RH / Brevets, le bouton **Coûts des formations** se trouve à côté de **Plan de formation**. Les profils Administration, Direction et Armement peuvent modifier les tarifs unitaires en euros pour toute l’entreprise. Les tarifs initiaux sont conservés jusqu’au premier enregistrement. EM II est facultatif et sans tarif par défaut. Un champ vide exclut EM II du plan, tandis qu’un montant de 0 € inclut les formations gratuites.

Chaque export recharge le barème de l’entreprise et additionne les montants en centimes. Les PDF déjà produits restent inchangés. Si un autre gestionnaire a modifié les coûts entre-temps, le formulaire demande de recharger les tarifs avant d’enregistrer. Si les tarifs sont indisponibles, l’export s’interrompt pour éviter un budget erroné.

Le module et les exports calculent l’ancienneté à partir des jours travaillés cumulés des personnes présentes à la date de référence, divisés par 365,25. Les courbes démarrent à la première période connue. Les départs historiques restent comptés dans leur période. Les cartes sur douze mois glissants et les courbes par année civile peuvent donc présenter des taux différents.

Le graphique par fonction et la pyramide des âges portent sur le même effectif en poste que la carte RH, y compris dans la liste complète. Les stagiaires sont identifiés par la période courante ou les indications de la fiche. Les fonctions sédentaires du catalogue et les mentions sédentaires du grade ou du rôle sont regroupées.

Les alertes concernent les documents rattachés aux personnes présentes. Le statut passe à « Échu » le lendemain de la date limite. Une échéance dans les 90 jours donne lieu à un renouvellement si la personne est en poste à cette échéance. Un certificat encore valable reste pris en compte pour la conformité médicale du jour. Le filtrage de la liste par type de document conserve les justificatifs médicaux autorisés pour les personnes sélectionnées. Les imports à rattacher restent disponibles dans le registre.

Les calculs sont réalisés à la lecture, sans modification des fiches RH. Déployer la migration `20261222090348_hr_training_costs.sql` avant la version 3.159.0 du module pour créer le barème par entreprise et les fonctions de lecture et d’enregistrement. Le test `supabase/tests/hr_training_costs_test.sql` vérifie les rôles, l’isolation des entreprises, les montants et les conflits de révision.

### Tableau de bord

Les six indicateurs sont regroupés en quatre panneaux compacts : anneau de répartition des effectifs, documents à revalider, urgences, puis trois lignes pour le turnover, l’ancienneté et la conformité médicale. L’anneau médical représente le pourcentage réel et adapte sa couleur au résultat. Le bandeau mesure 148 px de haut dans la vérification ordinateur à 1536 px de large ; les sous-totaux restent tous visibles et la disposition s’adapte au mobile.

L’évolution des effectifs conserve le choix de l’année, le détail du turnover et les causes de départ. Elle utilise une aire graduée, des libellés lisibles, un résumé de variation et une liste de valeurs accessible aux lecteurs d’écran. Les animations respectent `prefers-reduced-motion`.

**À revalider** conserve la même définition : documents échus ou à renouveler. Le total est désormais explicitement égal à **Certificats + Visites médicales + Autres documents**. Ce dernier sous-total, affiché lorsqu’il est non nul, comprend les documents administratifs ; ils ne sont pas reclassés artificiellement en certificats. Les documents échus restent également présents dans l’indicateur Urgent.

Le suivi partagé des rendez-vous et actions RH s’affiche sous la fiche sélectionnée. Une planification porte sa date et son lieu et reste distincte de la conformité d’un document ou de la réalisation effective d’une action. Les entretiens s’appuient sur le module Entretiens et son état réel, et non sur une échéance documentaire utilisée comme preuve de réalisation.

Les liens du radar peuvent cibler `/modules/humanResources?person=ID&document=ID&actions=1`. La personne est recherchée dans les données autorisées, le document est mis en évidence et le suivi des actions est amené à l’écran. Les règles de visibilité continuent de s’appliquer.

## Vérification

Les tests `employmentPeriods.test.ts` couvrent les interruptions, réembauches, sorties multiples, contrats historiques, ancienneté cumulée, validations et pagination. `EmploymentPeriodsPanel.test.tsx` couvre l’enregistrement d’une réembauche et l’absence d’édition pour un profil en lecture seule. Les suites RH existantes couvrent les filtres, documents, permissions et commandes conservées.

Avant livraison : appliquer la migration, vérifier les données historiques et les refus de chevauchement, exécuter les suites RH et le build de production, puis vérifier les vues ordinateur et mobile.
