# Suivi du Temps de Travail

## Saisie des plages fractionnées · 3.169.14

Dès que les droits du jour autorisent la saisie, le premier geste sur la grille reste actif jusqu’au relâchement. SeaPilot détache les anciens gestionnaires avant de rendre la grille interactive. Un changement de jour ou de personne, une perte du droit de saisie ou l’annulation du geste interrompent toujours une sélection en cours.

Pour les plages 11 h–12 h 30 et 15 h–18 h 30, la fiche conserve deux périodes, soit 5 h de travail et 7 h 30 d’amplitude dans le cas testé. Le test de régression couvre la première sélection dès l’ouverture des droits, la seconde plage et l’envoi des deux périodes au brouillon. Les tests Marin et Capitaine vérifient aussi la validation et la consultation des heures enregistrées. Aucun recalcul des journées passées.

## Organisation du jour · 3.139.0 · 14 décembre 2026

Dans **Aide à la décision**, le bouton **Organiser aujourd’hui** affiche les horaires proposés, les heures déjà saisies, la fin prévue du repos et les marges sur la journée, l’amplitude, sept jours glissants et le cycle renseigné. Le curseur ajuste la durée par pas de 15 minutes. La saisie au clavier reste disponible. Les jauges indiquent des marges propres à chaque critère. La proposition combine les contraintes. Sans confirmation, le simulateur indique les vérifications nécessaires.

Le Planning fournit le régime du jour. Une affectation identifiée peut être provisoire. Avant toute proposition, confirmer l’affectation du jour, l’historique, le repos effectif, le repos hebdomadaire et la compatibilité de la prochaine prise de service. Le simulateur n’enregistre aucune heure et ne modifie ni les seuils ni les validations du registre.

Le client de démonstration prépare un registre mensuel pour chaque marin de l’équipage dès la lecture du mois demandé. Les exemples historiques d’août sont conservés. Les heures de démonstration sont modifiables dans les brouillons ouverts et restent en mémoire dans l’onglet jusqu’au rechargement. Les signatures et validations réelles restent désactivées. Le volet Conformité présente une projection locale sur les seules heures connues. Il ne valide aucune période de repos.

Sur le mois courant, « Organiser aujourd’hui » reprend les heures du registre de démonstration sélectionné à midi fictif. Le scénario de 66 h sur les six jours précédents remplace temporairement ces heures par le cas témoin. En dehors du mois courant, le simulateur ouvre l’exemple indépendant à midi.

**Organiser aujourd’hui** ouvre une simulation en lecture seule. La démonstration utilise un exemple fictif à midi. Hors démonstration, le calcul se limite au registre sélectionné, à la journée courante modifiable et à l’affectation du Planning. Toute modification en attente doit être terminée. Les propositions restent à l’écran et ne sont jamais ajoutées aux heures réelles, aux signatures ou aux exports.

Le simulateur utilise les heures enregistrées, y compris les sept jours de part et d’autre disponibles dans le registre. Il attend la confirmation de l’historique, du repos effectif et du repos hebdomadaire. Il exclut les services de nuit et les propositions traversant minuit. Il renvoie une durée réduite ou explique pourquoi il ne propose rien. Les jours de changement d’heure à Paris sont renvoyés au contrôle manuel.

Les moyennes BBTM de 11 h en mer et 8 h à terre sont des repères prudents pour construire une proposition. Les amplitudes sont limitées respectivement à 14 h et 10 h. Le simulateur réserve une pause avant une nouvelle plage et scinde les demandes longues. Il vérifie le travail sur 24 h et 168 h aux bornes des plages, avec un plafond prudent de 12 h sur 24 h et un maximum BBTM de 84 h sur 168 h, ou un seuil configuré plus strict. Il protège au moins 10 h de repos, avec un bloc de 6 h minimum, sans utiliser plus de deux blocs pour atteindre le total. La réserve d’une heure pour les petites interruptions est une marge du simulateur. La qualification des pauses dépend du service réel.

**Plafond BBTM de 84 h sur 7 jours glissants.** La moyenne hebdomadaire sur le cycle reste limitée à 72 h (accord § 3.2.4, décret du 31 mars 2005, art. 7 et 13). Le simulateur demande la date de début, un nombre entier de semaines de 1 à 6 et les heures déjà réalisées et prévues sur le cycle complet, hors ajout. Ce total déclaré ne peut pas être inférieur aux plages connues du cycle. Il est à confirmer avec le régime, les compensations et le repos. Le moteur limite chaque ajout au solde du cycle (72 h × nombre de semaines moins le total déclaré) et au plafond glissant. Sans cycle confirmé, le repère ordinaire de 72 h sur 7 jours reste applicable. Un changement de cycle ou de total annule la confirmation.

Dans la démonstration, cocher les 66 h des six jours précédents porte le cumul à 71 h à midi. Pour une demande de quatre heures à 13 h, une heure est alors possible sans cycle. Un cycle confirmé de deux semaines comptant déjà 71 h permet les quatre heures dans ce scénario. Avec 143 h déjà réalisées ou programmées sur le même cycle, il ne reste qu’une heure sur les 144 h.

Le résultat est une aide à la préparation de la relève. L’armement et le capitaine doivent encore contrôler les quarts, les fonctions, le repos hebdomadaire à l’heure normale de prise de service, les moyennes du cycle, les compteurs mensuels et annuels, et les interventions. Aucune dérogation ne découle d’un statut Planning. Se référer à l’accord BBTM, art. 3, au [Code des transports](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032747783), aux [repos quotidiens](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000027724160) et au [décret 2005-305](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000810318).

### Lecture du volet Conformité

Un trou de couverture sur un autre jour reste consultable dans le détail de l’affectation. Il ne colore plus le jour sélectionné dans ce volet. Les heures enregistrées dépassant les repères ordinaires de 14 h sur 24 h ou de 72 h sur 7 jours sont signalées séparément avec la fenêtre témoin, même si d’autres fenêtres compatibles recouvrent l’affectation. Entre 72 h et 84 h, le volet demande une vérification du cycle. À 84 h exactement, il indique que le plafond est atteint. Au-delà de 84 h, le volet signale un dépassement BBTM. Ces indications ne modifient ni le verdict SQL ni les décisions d’approbation.

L’analyse de couverture existante recherche une chaîne de fenêtres compatibles. Elle peut ignorer une fenêtre défavorable ou compter des interruptions courtes comme repos. Une couverture continue ne vaut donc pas validation de la conformité. Une évolution du contrôle opposable nécessite de qualifier les pauses, les données inconnues et les dérogations, puis de tester les mêmes règles sur le serveur, les rapports et la saisie.

## Registre et règles historiques

Le module `/modules/workingTime` conserve les intervalles horodatés comme source de vérité pour les contrôles de travail et de repos. Plusieurs phases disjointes peuvent être saisies le même jour ; elles sont contrôlées ensemble puis enregistrées atomiquement par Supabase.

Les rôles `admin` et `armement` peuvent préparer une première saisie pour les fiches RH actives de leur société. Le Marin et le Capitaine saisissent dans leur périmètre personnel ou de bordée publiée. La Direction consulte en lecture seule. Chaque fiche RH disposant d’une date d’embauche reçoit automatiquement un registre pour chaque mois depuis son mois d’embauche. Pour le personnel sorti, la série s’arrête au mois de départ ; sinon elle va jusqu’au mois courant. La création ou la modification d’une fiche déclenche ce provisionnement, et le chargement du module garantit le mois demandé avant de lire les registres.

Dans **Administration → Planning**, la case **Modification des datas du registre** commande la correction des heures déjà enregistrées, y compris les brouillons, les ajouts sur une journée saisie et le retrait d’une plage. Le réglage est désactivé lors de la première configuration. Le compte administrateur déjà désigné conserve cette habilitation. Dans une société sans compte désigné, le premier administrateur qui active la case devient ce compte. La désactivation verrouille les corrections. La première saisie et les signatures ou validations des heures existantes restent autorisées dans les périmètres habituels. Une correction administrative d’une journée signée conserve l’ancienne approbation dans l’audit et remet les heures corrigées en brouillon à signer.

La frise fournit les heures du jour. Le serveur applique l’affectation Planning active de la personne lorsqu’elle existe. Les statuts Planning normalisés « En Mer » et « A Terre » sont éligibles. Les vacances, repos, arrêts et formations sont exclus.

Le commentaire est facultatif pour enregistrer un brouillon ou valider des heures conformes. Une nouvelle saisie exige un commentaire si son amplitude dépasse 12 h ou si les heures saisies dépassent une autre limite de durée applicable. À 12 h exactement, sans autre dépassement, le commentaire reste facultatif. Une alerte de proximité, une couverture à confirmer ou une anomalie sur une autre journée ne suffisent pas à l’imposer. Les contrôles de conformité et la justification des journées non conformes lors de l’approbation restent distincts.

Le workflow porte désormais sur une journée, pas sur tout le registre mensuel. Sous le commentaire, tout profil disposant du droit de saisie sur la journée bénéficie de « Enregistrer le brouillon » à côté de « Valider ». Le brouillon enregistre les périodes dans le registre sans créer de demande d’approbation ni figer de signature ; « Valider » signe et soumet la journée. Une signature active de l’auteur est obligatoire uniquement pour cette validation. La qualité de Capitaine vient exclusivement du libellé RH exact `Capitaine`, indépendamment du rôle applicatif : `Capitaine 200`, `Second capitaine` ou toute variante de casse ne confèrent pas cette qualité.

La saisie manuelle d’un mois reste ouverte jusqu’au 5 du mois suivant inclus, selon la date locale de Paris. Elle passe en lecture seule le 6. L’interface rappelle l’échéance pendant cette période de grâce puis indique explicitement la clôture. Le même verrou est appliqué dans les RPC de mutation.

Le capitaine désigné pour la journée peut valider une journée déjà soumise et justifier une non-conformité sans limite d’ancienneté, y compris pour les demandes en attente avant cette évolution. La date de travail ne peut pas être future. Les contrôles d’affectation du jour, les signatures et la protection des heures enregistrées restent en vigueur. Aucune journée validée n’est rouverte.

Le moteur historique regroupe les périodes de travail par cycle autour d’un repos continu de six heures. Ce découpage ne remet pas à zéro les obligations sur 24 heures. La fonction SQL `working_time_window_verdict` contrôle également le repos cumulé de chaque fenêtre testée. L’agrégation par couverture dans `working_time_assignment_analysis_batch` reste distincte de ce contrôle.

Le Capitaine RH valide directement sa propre journée avec sa signature active. Pour un Marin, le serveur résout l’unique personne de la même bordée dont la fonction RH est exactement `Capitaine` et dont l’affectation Planning est confirmée sur le même navire. Le rôle opérationnel de cette affectation peut être `Capitaine`, `2nd Capitaine` ou un autre libellé. Cette personne reçoit la demande dans l’onglet « Approbation », avec une pastille rouge indiquant le nombre de demandes, puis valide les heures avec sa propre signature active. Les signatures du Marin et du Capitaine sont conservées séparément. Le Capitaine affecté peut également préparer une première saisie pour un Marin de sa bordée et la valider directement lorsque les deux signatures de profil sont actives. L’apposition déléguée de la signature du titulaire conserve l’identité du Capitaine acteur dans l’instantané et le journal d’audit. Pour une journée non conforme, il renseigne la **Catégorie de cause** et le **Contexte opérationnel** avant d’utiliser l’action atomique « Valider la saisie des heures et la justification ». Les rôles Admin et Armement conservent la validation de secours.

## Cockpit mensuel

L’écran principal est organisé comme un cockpit mensuel : commandes métier regroupées en haut, équipage classé par service à gauche, calendrier et frise 24 heures au centre, synthèse de conformité à droite. Un administrateur, l’Armement ou la Direction peut basculer entre le personnel en poste et le personnel ancien ; la date locale `departed_on` détermine la catégorie. Le catalogue conserve une seule entrée visuelle par marin, même lorsque d’anciens registres hebdomadaires coexistent avec le registre mensuel.

À l’ouverture du mois courant, la journée locale du jour est sélectionnée ; un mois historique s’ouvre sur son premier jour. Dans la vue mensuelle, une journée non conforme affiche le contrôle en échec, la valeur mesurée, le seuil de la politique appliquée et les bornes exactes de la fenêtre glissante. L’alarme est rattachée à la date du dernier créneau de travail qui contribue à la fenêtre fautive. Lorsqu’une fenêtre de 24 heures encore non conforme se termine le lendemain avant toute nouvelle heure de travail, ce lendemain reste neutre et matérialise seulement la portion de fenêtre qui recouvre la journée par une fine ligne rouge directement dans la frise 00h–24h. Le libellé indique l’heure de départ à J−1 et l’heure de fin ; le détail complet reste disponible au survol et pour les lecteurs d’écran. Aucune justification supplémentaire n’est demandée. Les colonnes de repos sur 24 heures et de travail sur 7 jours d’une ligne en alarme reprennent le calcul fautif.

La barre de commandes reste centrée sur les fonctions d’aide à la décision et les documents. « Enregistrer le brouillon » et « Valider » apparaissent ensemble sous le commentaire pendant la saisie. Quand les heures sont déjà enregistrées et verrouillées, la commande de validation reste disponible si le profil peut signer ou approuver la journée. Les fonctions secondaires s’ouvrent dans des fenêtres dédiées. « Import » ouvre l’assistant XLSM réservé aux administrateurs, « Exposition HSE / IMCA » affiche les indicateurs et « Contrôles travail et repos » donne accès aux alertes.

Les intervalles affichés sont consolidés par personne et par mois, indépendamment du registre historique qui les porte. Après un import XLSM, les espaces Planning et Temps de travail sont rechargés ensemble : les phases importées apparaissent immédiatement, y compris plusieurs créneaux disjoints pour une même journée.

## Saisie multi-périodes

La grille affiche les 48 demi-heures de la journée sans défilement horizontal dès 516 px de largeur utile. Les indicateurs de conformité sont disposés au-dessus de la frise afin de lui réserver toute la largeur disponible.

Chaque clic-glissé ajoute immédiatement une période à la sélection. Les périodes disjointes sont conservées et les périodes adjacentes ou qui se recouvrent sont fusionnées. Les anciennes lignes récapitulatives munies des boutons « Corriger » et « Retirer » sont supprimées : une plage déjà enregistrée se sélectionne directement dans la frise, qui affiche alors ses actions de correction et de retrait. Pour chaque profil autorisé à saisir, « Enregistrer le brouillon » persiste la sélection sans soumission ; « Valider » l’enregistre puis déclenche le workflow de signature et d’approbation. Il n’existe plus de saisie manuelle Début/Fin, Navire, Bordée ou approbateur.

L’enregistrement de plusieurs périodes recalcule désormais les fenêtres de conformité une seule fois pour la journée. Le rechargement mensuel borne aussi les registres, heures, calculs, commentaires, signatures et approbations aux personnes déjà retournées par le périmètre serveur `working_time_entry_context` ; les politiques RLS restent appliquées comme contrôle d’autorisation final. Cette double limitation évite qu’une validation réussie soit suivie d’un délai serveur et d’un écran obsolète invitant à relancer l’action.

## Daily Progress Report

Le contexte DPR est résolu à partir de la date et du navire sélectionnés, indépendamment de l’émetteur. Le projet actif du Planning est automatiquement renseigné. La section « Personnel embarqué » ne propose que les personnes affectées au navire avec un statut Planning effectif « En Mer » ou « A Terre » ; les autres statuts, notamment « Vacance », sont exclus.

## Exports mensuels

Le PDF est généré à la demande dans le navigateur et n’est pas conservé. Il tient sur une seule page paysage et comprend l’identité, le navire, l’OMI, le pavillon, le validateur, les commentaires, une grille de 48 demi-heures, les totaux journaliers, le cumul glissant 7 jours calculé côté serveur, les anomalies et les deux signatures figées dans des cases placées au-dessus du tableau. Aucune page de synthèse supplémentaire n’est créée et le nom du produit n’apparaît pas dans le document.

Les bibliothèques PDF sont préchargées avec la page du module afin d’éviter un téléchargement différé vers un ancien fichier haché après déploiement. Si Vite détecte malgré tout un module préchargé devenu obsolète, l’application effectue une unique actualisation de récupération avant de rendre l’erreur à l’utilisateur.

## Exposition HSE / IMCA

`working_time_intervals` porte les heures réelles. `hse_exposure_hours` est un ledger séparé qui conserve la méthodologie versionnée utilisée pour les heures d’exposition.

- Sédentaires : une affectation issue d’un Planning publié produit 8 heures d’exposition par jour. Une saisie réelle ou un import Excel sur la même personne et la même date remplace cette valeur et empêche tout double comptage.
- Offshore : les heures réelles restent utilisées pour les contrôles travail/repos. Leur conversion en exposition exige un facteur explicite dans `hse_exposure_methodologies`.
- Aucun multiplicateur de taux n’est implicite. Tant que l’administrateur ne les renseigne pas, les taux concernés restent `null` et l’interface affiche « À configurer ».

Les classifications disponibles sont `FAT`, `LWDC`, `RWC`, `MTC`, `FAC`, `NEAR_MISS` et `SAFETY_OBSERVATION`. Le RPC `hse_kpi_summary` produit LTI, LTIFR, TRIR, FAR, les taux FAC/MTC/RWC, SOFR et les taux français de fréquence et de gravité, avec filtres période, navire, bordée, personne, fonction, client, projet, zone et population.

## Exploitation

1. L’administrateur crée ou complète une méthodologie datée et versionnée.
2. L’armement, la direction ou l’administrateur lance `refresh_hse_exposure_hours` sur la période.
3. Les rôles autorisés interrogent `hse_kpi_summary` depuis le panneau HSE du module.

Les politiques RLS limitent les lectures à la société active. La gestion des méthodes est réservée à l’administrateur et le recalcul d’exposition aux rôles administrateur, direction et armement.

## Import annuel XLSM

L’assistant d’import est visible uniquement par le rôle `admin`. Le même contrôle est appliqué dans les RPC et les politiques RLS : les rôles `armement`, `direction`, `capitaine` et `marin` ne peuvent ni déposer un fichier, ni lancer un import, ni consulter ses lots d’audit. L’assistant lit les parties OpenXML du classeur avec JSZip et ne charge jamais `xl/vbaProject.bin` : les macros sont détectées pour information mais ne sont ni interprétées ni exécutées.

Le parcours est volontairement séparé en dépôt privé, détection, aperçu, contrôle des totaux, recherche de doublons, correction ou exclusion, validation et traçabilité. La grille source est convertie en phases de 30 minutes ; plusieurs phases disjointes restent plusieurs intervalles. Une différence entre l’année du nom de fichier et celle des dates mises en cache dans Excel est affichée avant validation et conservée dans les métadonnées.

Pour les imports historiques BBTM, le total journalier déclaré dans le XLSM est la source de vérité métier. Dans le modèle annuel, les deux cellules d’en-tête `00h` sont les bornes de la frise : les 48 demi-heures sont lues de la cellule suivant le premier `00h` jusqu’à la cellule du second `00h` incluse. Ce repérage évite de décaler toutes les phases de 30 minutes et conserve correctement la dernière demi-heure se terminant à `24:00`. Tout écart résiduel avec le total déclaré reste `inconsistent` jusqu’à correction.

Le navigateur ne décide jamais si une ligne est importable. `preview_working_time_import` revalide les phases, les totaux, la personne, l’année, le fuseau, le navire et la bordée du Planning publié. Il classe chaque journée en `ready`, `corrected`, `excluded`, `duplicate`, `inconsistent`, `blocked_workflow` ou `blocked_validated`. `commit_working_time_import` reprend un verrou par personne, refait les contrôles et n’insère que les journées `ready` ou `corrected`. Une journée strictement identique est conservée sans nouvel intervalle. Le remplacement de données existantes par import exige l’autorisation **Modification des datas du registre**. Un événement `approved_import`, l’empreinte du fichier et les anciennes valeurs annulées assurent la traçabilité des remplacements autorisés.

La validation d’un lot annuel diffère les recalculs des fenêtres glissantes pendant l’insertion, puis reconstruit une seule fois les calculs autoritatifs de la personne avant de terminer la transaction. Le RPC de validation dispose d’un délai ciblé de 60 secondes, sans modifier les limites globales des autres requêtes. Si la transaction expire malgré tout, aucune journée partielle n’est conservée et l’interface propose de relancer la validation.

Le fichier source est conservé dans le bucket privé `working-time-imports` avec son SHA-256, sa taille, sa version de parseur et le lien de chaque intervalle vers le lot et la ligne source. Les migrations d’import sont `20260804224824_working_time_excel_import.sql`, `20260807002926_working_time_replace_validated_days_discard_drafts.sql`, `20260808113643_working_time_batch_import_timeout.sql` et `20260808153712_working_time_admin_import_override_validated.sql`.

Les écarts résiduels entre total déclaré et demi-heures détectées sont des avertissements avant contrôle : ils n’empêchent
pas de lancer l’analyse serveur. Ils deviennent des lignes `inconsistent` qui doivent être corrigées avant la validation finale. Le bucket accepte les deux casses équivalentes du type MIME XLSM produites par les
navigateurs et Windows. Les comptes historiques sont associés à leur fiche RH uniquement lorsqu’un e-mail unique
correspond dans la même société ; toute ambiguïté reste à traiter manuellement.

## Matrice de recette

| Exigence | Couverture automatisée |
| --- | --- |
| Minuit, chevauchements, doublons, repos total/consécutif | `working_time_server_calculations_test.sql` |
| Fenêtre entre deux mois et exactement 7 jours | `working_time_server_calculations_test.sql` |
| Changement de bordée publié pendant l’année | `working_time_excel_import_test.sql` |
| Vérité RH exacte `Capitaine`, rôle Planning opérationnel distinct, validation directe d’un brouillon de bordée et approbateur automatique | `working_time_daily_approval_test.sql`, `working_time_captain_assignment_role_test.sql` et `WorkingTimeWorkflowPanel.test.tsx` |
| Verrouillage limité au jour validé, justification atomique et deux instantanés de signature | `working_time_daily_approval_test.sql` et `WorkingTimeWorkflowPanel.test.tsx` |
| RLS/RPC, import réservé à l’admin, remplacement validé sans réouverture et import annuel de 104 journées sous 8 s | `working_time_excel_import_test.sql` |
| XLSM, macro neutralisée, phases disjointes, correction | `workingTimeExcelImport.test.ts` et `WorkingTimeImportWizard.test.tsx` |
| Grille 24 h responsive et sélection multi-périodes en une action | `WorkingTimeEntryBoard.test.tsx` et recette navigateur 1280 × 720 |
| Brouillon enregistré sans soumission ni validation pour chaque profil disposant d’un périmètre de saisie | `WorkingTimeEntryBoard.test.tsx`, `WorkingTimeWorkflowPanel.test.tsx`, `working_time_daily_approval_test.sql` et `working_time_workflow_permissions_test.sql` |
| Saisie du mois précédent ouverte jusqu’au 5 inclus, clôture le 6 et continuité des approbations | `workingTimeEntryWindow.test.ts`, `WorkingTimeWorkflowPanel.test.tsx` et `working_time_entry_window_test.sql` |
| Approbation sans limite d’ancienneté par le capitaine affecté, refus des dates futures | `working_time_daily_approval_test.sql` et `working_time_captain_assignment_role_test.sql` |
| PDF français d’une page avec les deux signatures figées en première page | `workingTimePdf.test.ts` |
| Consolidation de deux créneaux importés issus de registres historiques différents | `WorkingTimeWorkflowPanel.test.tsx` |
| Journée sans travail non signalée par une fenêtre glissante héritée | `WorkingTimeWorkflowPanel.test.tsx` et `working_time_daily_approval_test.sql` |
| Cycle conforme après 6 h de repos consécutif, même avec moins de 10 h cumulées sur 24 h | `working_time_work_cycle_capitaine_test.sql` |
| Personnel et projet DPR issus du Planning selon la date et le navire | `DprPage.test.tsx` et `dpr_planning_prefill_test.sql` |
