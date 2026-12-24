# Politique QHSE

Version 3.67.9, build 2026-10-07.004. Le bloc **Politique QHSE** est le premier contenu de l’accueil. Le module est aussi accessible dans **QHSE → Politique QHSE** et à `/modules/qhsePolicy`.

## Politique et documents

Le lecteur reprend le chapitre **02 - Politique en Matière de Sécurité et de Protection de l'Environnement** des Procédures QHSE. Sans réglage spécifique, il choisit le PDF publié le plus récent du chapitre, avec un tri déterministe par identifiant en cas d’égalité. Les documents Word, les brouillons et les versions archivées sont exclus. Une version explicitement choisie devenue inaccessible ne peut pas être remplacée silencieusement par une autre.

Administration et Direction choisissent le document dans la liste recherchable de tous les **PDF publiés** des Procédures QHSE. La sélection se fait par identifiant ; aucune nouvelle URL libre n’est enregistrée. Le choix automatique conserve le dernier PDF du chapitre 02. Une première page miniature s’affiche dans le module et s’agrandit au clic. Les sources et leur publication restent gérées dans Procédures QHSE. Les PDF du stockage privé sont chargés par URL signée ; les publications gérées par le lanceur Drive utilisent sa lecture vérifiée existante. Le lecteur PDF intégré affiche les pages sur canvas, avec pagination, adaptation à la largeur et texte accessible. Aucun document privé n’est copié dans les fichiers publics du site. Une ancienne URL externe reste consultable ; pour l’export, il faut choisir un PDF publié dont les octets sont accessibles.

## Axes stratégiques, objectifs et suivi

Les catégories sont nommées **Axes stratégiques**. Leur nom, leur descriptif et leur icône sont modifiables. Un objectif comporte un intitulé, un descriptif facultatif, un responsable, une échéance facultative et un pourcentage initial entre 0 et 100 (deux décimales au maximum). Le responsable est une personne **En poste**, l’**équipage d’un navire** ou un **bureau** nommé, par exemple « Armement - Cherbourg ». Le critère RH En poste utilise la date d’entrée et une date de départ absente ou strictement postérieure à aujourd’hui à Paris ; la case `active` ne remplace pas ce critère. Les options de personnel sont réservées aux gestionnaires, sans exposer les fiches RH aux lecteurs. Le serveur vérifie la société et l’éligibilité du responsable choisi. Les anciennes affectations sont conservées.

**Détails et suivi → Ajouter un suivi** enregistre une date, un commentaire obligatoire et un pourcentage. Le pourcentage courant suit la dernière saisie enregistrée, y compris une correction ou une baisse. La date métier et l’heure d’enregistrement sont distinctes ; l’auteur est fourni par l’identité Auth. Les entrées initiales et les suivis restent immuables. L’archivage conserve les objectifs et leur historique ; le filtre des archives les rend consultables. Les axes stratégiques archivés et leurs objectifs sont exclus de la moyenne des objectifs actifs et du compteur d’objectifs réalisés.

Un suivi peut inclure jusqu’à **10 pièces jointes de 25 Mio chacune** : PDF, images, documents bureautiques et fichiers texte courants. Le responsable est également figé dans les nouveaux suivis ; les historiques antérieurs ne reçoivent pas de responsable inventé rétroactivement. Le transfert utilise des jetons temporaires propres à l’utilisateur, puis enregistre atomiquement progression, historique et références des fichiers. Un échec ne crée pas de suivi partiel. Les pièces finalisées ne peuvent être remplacées ni supprimées par les comptes de l’application.

## Lier des indicateurs à un objectif

Dans **Ajouter un objectif** ou **Modifier l’objectif**, le champ **Indicateur lié** propose le catalogue KPI classé par processus. **Ajouter un indicateur** propose une nouvelle ligne après la première sélection. Les choix déjà retenus sont grisés sur les autres lignes. Un indicateur peut être partagé par plusieurs objectifs. La croix retire une liaison, et **Aucun indicateur** retire le dernier lien. La liste reste visible dans **Détails et suivi** et dans le dossier PDF de la politique. Les valeurs mesurées restent dans le module KPI. L’avancement de l’objectif continue à être renseigné par les suivis et conserve son historique.

La préversion de démonstration inclut des liens fictifs, dont un exemple RH sur la revalidation des brevets. Elle conserve les modifications en mémoire jusqu’au rechargement de la page.

## Classement des objectifs dans les KPI

Le [guide du pilotage des processus](kpi-processus.md) décrit le calcul pondéré et la matrice annuelle. La migration `20261224134150_kpi_maturity.sql` ajoute les RPC `kpi_maturity_snapshot` et `kpi_save_maturity`. Chaque campagne a sa révision par société et par année. Les modifications concurrentes exigent une relecture. Depuis la version 3.169.6, la migration `20261224172442_kpi_complete_maturity_goals.sql` synchronise les suivis à 100 % avec la campagne courante. Si l’utilisateur possède les droits d’édition des deux modules, les niveaux visés par la tâche liée sont cochés **Réalisé** dans la même transaction. Les cases validées ne sont pas effacées si le pourcentage baisse ensuite. Les campagnes antérieures et les objectifs archivés restent inchangés.

Depuis la version 3.169.7, `20261224181244_kpi_complete_policy_progress.sql` complète cette synchronisation. Lorsque la dernière case **Réalisé** visée est cochée, l’enregistrement de la matrice porte l’objectif actif à 100 % sous les mêmes conditions d’accès. La progression figure dans le suivi saisi avec la fiche, dans l’état initial à la création ou dans un suivi automatique daté du jour à Paris. Une nouvelle sauvegarde de la même réalisation ne crée aucun doublon. Une simple suppression de niveau ne clôture pas l’objectif.

L’affectation à un processus KPI classe l’objectif dans le tableau de bord et son rapport sans déplacer l’objectif dans la politique. Elle conserve l’axe stratégique, les indicateurs liés, les suivis et les preuves. Une affectation déjà enregistrée subsiste en cas d’archivage. Seuls les objectifs actifs d’un axe actif de la société peuvent recevoir une nouvelle affectation.

Après `20261224120000_qhse_policy_indicator.sql`, appliquer `20261224121000_kpi_organization.sql`. Les RPC `kpi_organization_snapshot` et `kpi_save_organization` lisent et enregistrent une configuration par société. Les accès directs à la table privée sont interdits. Le module KPI doit être visible pour la lecture et seuls Admin et Direction peuvent enregistrer des modifications. Si la politique est masquée, les affectations d’objectifs sont masquées à la lecture et préservées à l’enregistrement.

Les processus, catégories, affectations, cibles, poids et l’ordre des indicateurs sont enregistrés ensemble avec un numéro de révision. La première lecture renvoie une configuration nulle et la révision zéro. La première sauvegarde crée la version partagée. Une révision obsolète exige d’actualiser avant de réessayer. Les tests de `supabase/tests/kpi_organization_test.sql` couvrent ces règles avec cinq identités indépendantes et deux sociétés.

## Ordre, suppression et icônes

Les flèches **Monter / Descendre** de chaque axe enregistrent un ordre commun à tous les lecteurs et à l’export. Les axes archivés restent dans cet ordre ; cocher **Afficher les archives** permet aussi de les déplacer. Un filtre sur un seul axe ne change pas l’ordre global. Un changement concurrent demande une actualisation avant de recommencer.

**Supprimer l’axe stratégique** ouvre une confirmation. Un axe vide peut être supprimé directement. Si des objectifs y sont rattachés, même archivés, il faut choisir un autre axe actif vers lequel les transférer. Les identifiants, progressions, historiques, responsables et pièces jointes sont conservés. Sans autre axe actif, créer ou réactiver un axe avant la suppression. L’archivage reste disponible pour conserver une catégorie et la réactiver ensuite.

Sept icônes sont proposées : **Sécurité** (bouclier avec coche), **Éthique, lutte contre la corruption** (balance), **Santé, bien-être au travail et lutte contre les discriminations** (cœur et mains), **Environnement** (feuille), **Écoute client** (poignée de main représentant la relation commerciale), **Technique** (clé plate), **Sécurité informatique** (cadenas). Une cible sert aux autres axes. L’icône est proposée à partir du nom lors de la création, puis reste librement sélectionnable. Les noms existants sont conservés. L’accueil, le module et le rapport utilisent la même géométrie vectorielle, sans image externe ni dépendance supplémentaire.

## Export PDF

**Exporter le PDF** compile le document original, tous les axes stratégiques et objectifs dans l’ordre enregistré et avec leurs icônes, leur historique et leurs pièces jointes, avec identification des archives. Les pages PDF sont reprises dans leur taille d’origine ; les images sont rendues en annexes sans découpage. Les fichiers originaux, y compris les formats bureautiques, sont aussi intégrés au PDF et repérés dans l’inventaire. Le dossier ne contient pas d’URL signée privée. Une pièce indisponible, incohérente ou illisible bloque l’export complet au lieu d’être omise. Les lecteurs autorisés peuvent également exporter ce qu’ils consultent.

## Accès et persistance

Tous les profils autorisés du même périmètre consultent le module. Seuls **Administration et Direction** de la société active peuvent modifier sa politique, ses axes stratégiques, ses objectifs et ajouter leurs suivis. Armement, Marin et Capitaine restent en consultation. Marin et Capitaine consultent **tous les objectifs et suivis de leur société**, y compris les pièces jointes, sans limitation au responsable affecté. Une configuration de navigation ne transforme pas un profil lecteur en gestionnaire.

La migration `20261002074444_qhse_policy_objectives.sql` ajoute quatre tables avec RLS, les permissions du nouveau module et des RPC publiques `SECURITY INVOKER`. Les seules écritures passent par des fonctions contrôlées du schéma privé `qhse_policy_private` : société active, appartenance active, rôle et module sont vérifiés. Les tables exposées sont en lecture seule pour `authenticated`, sans accès `anon`. Les identifiants du document et les liens sont vérifiés côté serveur.

La migration `20261002113902_qhse_policy_owners_and_attachments.sql` ajoute les responsables structurés, la capture du responsable au suivi, les références immuables de pièces jointes et le bucket privé `qhse-policy-attachments`. Des politiques Storage restrictives empêchent l’écrasement et la suppression des preuves finalisées, même si une autre politique générale existe. Les lecteurs de la société accèdent uniquement aux fichiers référencés par un suivi, par URL signée ou téléchargement privé ; les transferts non finalisés restent propres au gestionnaire qui les a préparés.

Les jetons de transfert expirent après 24 heures. Le client nettoie les échecs observés ; une fermeture du navigateur pendant un transfert peut laisser un objet privé non finalisé. Aucun purgeur périodique n’est installé : leur suppression doit être effectuée par l’API Storage, en conservant tous les jetons finalisés et leurs preuves.

La migration `20261002114529_qhse_policy_upload_company_index.sql` couvre la clé étrangère de société des transferts. Le schéma privé reste volontairement sans politiques de lecture directe : seuls les RPC contrôlés accèdent aux jetons.

La migration `20261002195040_qhse_policy_strategic_axes.sql` ajoute la clé d’icône, attribue les symboles aux axes existants et expose les opérations contrôlées de réordonnancement et de suppression avec transfert. Le réordonnancement vérifie la liste complète de la société, sans doublon ni révision périmée, puis normalise les positions atomiquement. Les écritures d’axes et d’objectifs prennent un verrou commun par société avant les verrous de lignes. Les suivis et pièces jointes immuables ne sont pas supprimés. Les noms techniques historiques `process` restent stables dans les tables et RPC ; les libellés affichés deviennent « Axe stratégique ».

La migration `20261007102949_qhse_policy_technical_icon.sql` autorise l’icône `technical` dans la contrainte et le RPC existants. Les axes nommés **Technique** qui avaient la cible générique reçoivent la clé plate ; leurs révisions sont incrémentées pour prévenir une écriture depuis un ancien formulaire. Les autres choix explicites, identifiants, objectifs et permissions sont conservés. L’icône `customer` garde sa clé et utilise désormais la poignée de main sans changement de données.

Depuis la version 3.169.4, `20261224162834_kpi_objective_indicators.sql` étend `qhse_policy_snapshot` avec `indicator_ids` et ajoute `qhse_policy_save_objective_indicators`. La première clé reste dans `indicator_id` et les suivantes dans `additional_indicator_ids`. Les deux chemins d’écriture (politique et matrice) refusent toute clé inconnue ou dupliquée. Une liste vide supprime tous les liens. Une mise à jour sans champ indicateur conserve tous les liens. Un choix unique explicite via l’ancienne RPC remplace la liste.

La migration `20261224120000_qhse_policy_indicator.sql` ajoute la clé facultative `indicator_id` aux objectifs et à la réponse de `qhse_policy_snapshot`. Les objectifs existants restent sans lien. La RPC `qhse_policy_save_objective_indicator` enregistre en une transaction l’objectif et la clé choisie, ou la valeur nulle pour retirer le lien. Elle conserve les permissions et la vérification de révision de la RPC existante. Les anciens clients préservent les liens. Avant migration, consulter et modifier les autres champs reste possible et une tentative de liaison affiche une erreur sans enregistrement partiel.

Les clés persistées sont indépendantes des libellés de `src/features/kpi/kpiIndicatorCatalog.ts`. Un ajout au catalogue doit étendre la liste `qhse_policy_private.kpi_indicator_ids()` par une migration et actualiser le test de concordance. Une modification de libellé conserve la clé existante.

Créer un objectif et son état initial est atomique ; ajouter un suivi et modifier son pourcentage est également atomique. Une révision attendue et un verrou empêchent une ancienne saisie d’écraser une modification plus récente. Les conflits demandent une actualisation. Une erreur de lecture après une écriture acquittée ne renvoie pas l’écriture.

Appliquer la migration avant le frontend. Aucune variable d’environnement supplémentaire, aucune politique inventée et aucun objectif initial fictif en production.

## Vérification

`supabase/tests/qhse_policy_indicator_test.sql` couvre les cinq profils, le refus des écritures directes, les limites de société et de module, le rattachement, le remplacement et le retrait de plusieurs indicateurs, les doublons, les anciens clients, les conflits de révision et le rejet d’une clé inconnue sans modification partielle.

`supabase/tests/qhse_policy_access_test.sql` est une fixture transactionnelle à annuler : identités Auth réelles indépendantes pour les cinq profils, société étrangère, accès directs et RPC, immutabilité de l’historique, conflits de révision, dates/pourcentages invalides et archives. Les vues simulées Marin et Capitaine d’une session Admin ne servent pas de preuve de permissions.

`supabase/tests/qhse_policy_owners_attachments_test.sql` vérifie ces mêmes profils avec les responsables En poste, les affectations étrangères, la sélection de PDF publiés et les droits Storage. Les objets de cette fixture sont des métadonnées synthétiques annulées avec la transaction ; les tests de lecture et d’export vérifient séparément les octets PDF, images et fichiers bureautiques.

`supabase/tests/qhse_policy_strategic_axes_test.sql` vérifie les icônes, le réordonnancement complet, les conflits, la suppression d’axes vides et le transfert intégral d’objectifs avec historique et pièces jointes. Des identités Auth indépendantes vérifient les profils Administration, Direction, Armement, Marin et Capitaine, l’isolement des sociétés et les accès directs aux tables. La transaction est annulée après vérification.

Les tests frontend couvrent les rôles en lecture, la gestion, la progression et l’historique, les réponses tardives et les échecs d’actualisation. Les tests de préversion utilisent uniquement un état en mémoire, réinitialisé au rechargement. Le PDF public `demo/politique-qhse-demo.pdf` est explicitement marqué **Document de démonstration** et ne reproduit pas la politique réelle de la compagnie.
