# SeaPilot Vercel Production Notes

La version **3.181.2**, build **2026-12-31.006**, corrige la création dans **RH / Brevets**. Seuls le prénom et le nom sont obligatoires. La fenêtre indique les champs manquants, les erreurs de dates et les conflits de matricule ou de numéro de marin. En cas d’homonymie, vérifier la fiche proposée avant d’en créer une autre.

Les gestionnaires retrouvent les fiches sans embauche dans **Filtres → Population → Tous**, y compris sous **Fonction non renseignée**. La date d’embauche reste nécessaire pour figurer dans « En poste ». La création d’une fiche RH ne crée aucun compte de connexion. L’annuaire utilise les correspondances vérifiées de la vue existante `planning_boarding_certificate_aliases` et conserve les identifiants historiques, les temps de travail et les documents à leur emplacement d’origine. Aucune migration supplémentaire.

La version **3.181.1**, build **2026-12-31.005**, porte la limite des [plans et documents techniques](../vessel-plan-catalog.md) à 80 Mo par fichier dans QHSE et SeaPilot - beta. Appliquer la migration `20261231141600_technical_document_80mb.sql` avant le client et installer le lanceur Windows 2.10 pour dépasser 25 Mo. Les autres modules gardent leurs limites.

La version **3.181.0**, build **2026-12-31.004**, active la [bibliothèque technique QHSE](../vessel-plan-catalog.md). Appliquer `20261231134821_technical_document_library.sql` et vérifier la reprise Drive avant de déployer le client. Distribuer le lanceur Windows 2.9 aux postes qui déposent des fichiers.

La version **3.170.0**, build **2026-12-26.001**, ajoute la [page SeaPilot - beta sous Accueil](./home-vessels.md) et le [suivi des événements QHSE](./qhse-work-permits.md). Appliquer les quatre migrations indiquées dans le guide avant de publier le client.

La version **3.146.2**, build **2026-12-17.007**, active les certificats flotte dès le dépôt. Appliquer `20261217110159_fleet_certificate_direct_activation.sql` avant le client web. Le radar regroupe les accessoires de levage et les remorques et affiche les axes **Suivi des Certificats** et **SMS**. [Certificats flotte](./fleet-certificate-pending-uploads.md) · [Radar](./home-process-performance.md)

La version **3.141.0**, build **2026-12-14.005**, affiche les statuts collectifs du Planning sous forme de bandes anthracite avec un texte libre. Appliquer `20261214141500_planning_collective_bands.sql` avant le déploiement. Les périodes travaillées, absences et compteurs restent indépendants de ces bandes. [Planning](../PLANNING_ARCHITECTURE.md)

La version **3.140.0**, build **2026-12-14.004**, simplifie la justification des journées non conformes et ouvre le réglage **Modification des datas du registre** dans **Administration → Planning**. Appliquer `20261214134332_working_time_simplify_non_compliance.sql` puis `20261214134333_working_time_recorded_data_permission.sql` avant le déploiement. Le compte habilité et l’état du réglage existants sont conservés. [Suivi du temps de travail](../WORKING_TIME.md)

La version **3.139.0**, build **2026-12-14.002**, ajoute la simulation graphique **Organiser aujourd’hui** et la lecture des cumuls glissants dans le suivi du temps de travail. La démonstration dispose de registres mensuels en mémoire. Aucune migration ni modification des seuils serveur. [Suivi du temps de travail](../WORKING_TIME.md)

La version **3.136.1**, build **2026-12-08.002**, corrige le démarrage du collecteur quotidien MARAD sur Vercel. [Guide MARAD](./marad.md)

La version **3.136.0**, build **2026-12-08.001**, collecte les relevés MARAD chaque jour et affiche l’évolution mensuelle du score global, de la ponctualité des tâches et de la conformité du stock. L’historique débute au premier relevé enregistré. Appliquer `20261208084617_marad_daily_snapshots.sql` avant le déploiement. [Guide MARAD](./marad.md)

La version **3.135.4**, build **2026-12-07.011**, rétablit l’enregistrement des ports et quais des missions Hors projet dans **Opérations en mer**. Elle récupère aussi les saisies des brouillons locaux associés à une ancienne référence de projet vide. Aucune migration n’est requise. [Ports du projet](./sea-operation-project-ports.md)

La version **3.135.3**, build **2026-12-07.010**, ajoute le format CSV à la crew list du Planning. Le pays de naissance est exporté en code ISO 3166-1 alpha-2, comme prévu par le modèle FAL 5. Le CSV reprend les colonnes d’équipage de la crew list en UTF-8. Aucune migration n’est requise.

La version **3.135.2**, build **2026-12-07.009**, reporte la date et l’heure de départ au premier waypoint. Les missions Hors projet du Planning retrouvent la météo à l’ETA, les cartes SHOM et les hauteurs d’eau aux ports. Quand l’UKC reste à vérifier, le Passage Plan affiche le seuil chiffré de profondeur requise. Déployer le client avant d’appliquer `20261207110127_sea_operation_ukc_required_depth.sql`. [Opérations en mer](./sea-operations.md) · [Calcul et seuil UKC](./sea-operation-copernicus-ukc.md)

La version **3.135.1**, build **2026-12-07.008**, présente les échéances et expirations MARAD sur une frise annuelle de janvier à décembre. Un export PNG dédié reprend la source, l’année et le périmètre choisis. Aucune migration n’est requise. [Guide MARAD](./marad.md)

La version **3.135.0**, build **2026-12-07.007**, affiche automatiquement le score **Maintenance** dans l’accueil, répartit les libellés autour du radar et ajoute les graphiques d’échéances, d’expirations et de stock à la synthèse Marad. Aucune migration n’est requise. [Guide MARAD](./marad.md)

La version **3.134.1**, build **2026-12-07.006**, fiabilise le test de fermeture au clavier des fiches MARAD et documente les lectures vérifiées pour les quatre navires BBTM. Aucune migration supplémentaire n’est requise.

La version **3.134.0**, build **2026-12-07.005**, réunit les tâches et le stock MARAD dans **Maintenance → Marad**, ajoute l’export PNG des indicateurs et le processus **Maintenance** dans le diagramme d’accueil. Le score repose à 75 % sur les tâches et à 25 % sur le stock. Appliquer `20261207090314_marad_vessel_settings.sql` si la sélection **Navires suivis** n’est pas encore déployée. [Guide MARAD](./marad.md)

La version **3.133.0**, build **2026-12-07.004**, ajoute **Navires suivis** dans **Maintenance → Marad**. Un administrateur gère la sélection de la société. BBTM commence avec GOURY, LANDEMER, LE ROZEL et SUROIT. Appliquer `20261207090314_marad_vessel_settings.sql` avant le frontend. [Guide MARAD](./marad.md) · [Inventaire des données API](./marad-api-inventory.md)

La version **3.132.2**, build **2026-12-07.003**, lit les champs de statut et de criticité des tâches MARAD indépendamment de la casse de leurs noms. Les relevés concernés étaient affichés comme indisponibles. Aucune migration requise.

La version **3.132.1**, build **2026-12-07.002**, indique dans les journaux Vercel la cause technique des relevés MARAD indisponibles. Le diagnostic utilise des codes de réponse et de validation, sans données de maintenance ni identifiants. Aucune migration requise.

La version **3.132.0**, build **2026-12-07.001**, étend **Maintenance → Marad** à la flotte accessible. Le module affiche par navire les tâches en retard et les tâches critiques tirées de `GET /api/JobOperations`. La configuration utilise une clé MARAD par société. Aucune migration requise. Voir le [guide Marad](./marad.md).

La version **3.131.0**, build **2026-12-03.008**, ouvre Marad Online dans un nouvel onglet depuis **Maintenance → Marad**. Après configuration de son accès API, le module affiche à la demande les indicateurs de maintenance et de certificats du navire pilote. Consulter le [guide Marad](./marad.md) pour configurer le pilote dans Vercel.

La version **3.130.15**, build **2026-12-03.007**, ajoute **Quantité de déchets** à la collecte des déchets dans **Demande d’escale**. La valeur saisie est reprise dans l’aperçu, le mail copié et le brouillon Gmail. Aucune migration n’est requise. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.14**, build **2026-12-03.006**, rétablit le fond neutre des cartes de cuves dans **Soutes**. La carte survolée reçoit une teinte de fond très légère. Aucune migration n’est requise.

La version **3.130.13**, build **2026-12-03.005**, ouvre l’extrait de stabilité au clic sur la carte de la cuve. La carte réagit au survol et indique en mètres la hauteur maximale publiée ou le dernier repère du barème. Aucune migration n’est requise. Voir [Opérations en mer](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version **3.130.12**, build **2026-12-03.004**, ajoute le choix d’affichage **m³**, **L** ou **m** dans **Opérations en mer → Soutes**. Les cuves associées à une page vérifiée chargent uniquement l’extrait du dossier de stabilité sous les droits existants de **Certificats flotte**. Les extraits sont stockés en Vercel Blob privé. Aucune migration n’est requise. Voir [Opérations en mer](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version **3.130.11**, build **2026-12-03.003**, rétablit **Modifier** dans **Notes de service → Rappelées** pour les profils Administrateur et Direction. L’éditeur enregistre l’objet, la date, l’émetteur affiché et le contenu de la note rappelée. **Diffuser à nouveau** lance la rediffusion depuis la fiche. Appliquer `20261203090726_update_recalled_service_note_information.sql` avant le frontend. Cette migration vérifie le statut et la version de la note avant d’enregistrer la correction.

La version **3.130.10**, build **2026-12-03.002**, corrige le doublon dans l’organigramme des navigants rattachés à **Direction & Administration**. Leur carte de direction garde son rang et les affectations en bordée sont conservées. Voir [Organigramme RH](./organigramme.md).

La version **3.130.9**, build **2026-12-03.001**, ajoute **Collecte des déchets** et **Courant de terre** aux services portuaires des demandes d’escale. Le mail reprend les services cochés. Les détails d’escale regroupent le port, le quai et l’adresse de la capitainerie. L’adresse est mémorisée par port et par société, puis reprise comme destinataire du brouillon Gmail. Appliquer `20261203074700_port_call_harbour_emails.sql` avant le frontend. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.7**, build **2026-12-02.009**, regroupe le navire principal et le navire secondaire dans l’étape **Identification** des projets de type **Offre Commerciale**. Le bloc **Remorqué**, sous le navire principal, permet de choisir une fiche du catalogue, d’en créer une ou de laisser le projet sans remorqué. Le lien utilise le champ existant du contrat dans Supabase.

La version **3.130.6**, build **2026-12-02.008**, ouvre le texte de la demande d’escale par le nom du navire. Le nom apparaît sans guillemets dans le mail. Dans le titre du bloc technique, il suit directement **Caractéristiques**. La signature reprend le capitaine de la bordée choisie et le nom du navire, ou affiche le nom du navire seul si le capitaine est inconnu. Cette version ne requiert aucune migration. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.5**, build **2026-12-02.007**, signale en rouge les éléments à compléter ou à corriger avant la génération de l’aperçu du mail d’escale. Les caractéristiques du remorqué se limitent aux valeurs renseignées parmi le nom, le type d’engin, de navire ou de colis, la longueur hors tout, la largeur hors tout et le tirant d’eau max. Le titre du bloc de signature BBTM reprend le format **Prénom NOM - Capitaine NAVIRE** à partir de l’émetteur et du navire sélectionné. Cette version ne requiert aucune migration. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.4**, build **2026-12-02.006**, ouvre le mail par le texte de la demande, suivi de **1 Documentation** puis de **2 Navire** ou **2 Convoi** selon le projet. Le titre du bloc des caractéristiques reprend le nom du navire. Le numéro IMO apparaît s’il est renseigné. Sous les salutations, le nom du capitaine de la bordée est suivi de **- Capitaine** s’il est disponible. Cette version ne requiert aucune migration. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.3**, build **2026-12-02.005**, structure le mail en trois rubriques numérotées, **Demande d’escale**, **Documentation** et **Navire** ou **Convoi** selon le projet. Le nom du capitaine de la bordée apparaît sous les salutations s’il est disponible. L’aperçu, le mail copié et le brouillon Gmail suivent cette structure. Cette version ne requiert aucune migration. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.2**, build **2026-12-02.004**, ajuste le mail de demande d’escale. Le titre des caractéristiques reprend le nom du navire, la longueur du convoi figure sur une ligne séparée et le corps du mail utilise les mêmes libellés de pièces jointes pour tous les projets. **Ouvrir dans Gmail** joint les fichiers au brouillon et ouvre la rédaction lorsque Google fournit le lien direct. Le dossier Brouillons prend le relais quand ce lien est indisponible. Cette version ne requiert aucune migration. Voir [Demande d’escale](./port-call-requests.md).

La version **3.130.1** télécharge les pièces d’une demande d’escale en fichiers séparés, assemble les mêmes pièces pour le brouillon Gmail, présélectionne la bordée lorsqu’une seule est disponible et permet de laisser le départ à confirmer. La signature utilise les coordonnées du capitaine de la bordée si les deux champs du navire sont vides. Le mail indique les caractéristiques du navire, celles du remorqué si elles existent dans Projets et la longueur du convoi si elle est renseignée. La note de mise à jour est publiée dans SeaPilot. Appliquer `20261202124500_port_call_captain_contact.sql` et `20261202125500_port_call_towed_characteristics.sql` avant le frontend.

La version **3.130.0** ajoute **Opérations → Demande d’escale** et les coordonnées de contact des navires. Appliquer `20261202095430_fleet_vessel_contacts.sql`, `20261202111000_port_call_navigation.sql` et `20261202111500_port_call_planning_projects.sql` avant le frontend. Voir [Demande d’escale](./port-call-requests.md).

La version **3.129.0** ajoute **Imprimer mon planning**. Le PDF couvre 1 à 12 mois sur une page A4 paysage à partir du premier jour du mois en cours. Les bandes colorées regroupent les jours consécutifs portant le même navire, statut ou commentaire. Aucune migration requise.

La version **3.128.2** affiche **Collaborateurs en poste** dans les filtres du rapport RH. Elle retire la mention « Périmètre RH » de la carte **Turnover CDI** et l’indicateur **Sorties tous contrats** de la sélection du rapport. Aucune migration requise.

La version **3.128.1** intitule le rapport KPI **Ressources Humaines**. Le pied de page affiche la pagination. Aucune migration requise.

La version **3.128.0** ajoute la commande **Rapport KPI** dans **RH / Brevets**. Le PDF tient sur une page A4 en paysage avec le logo BBTM. Il reprend les indicateurs sélectionnés, les filtres de la liste RH et la période du graphe d’évolution applicable. Les fonctions restantes sont regroupées en **Autres fonctions** si la liste dépasse l’espace disponible. Aucune migration requise.

La version **3.127.0** ajoute le téléchargement PNG sur chaque carte KPI de **RH / Brevets**. La pyramide des âges reprend l’effectif en poste avec les filtres de l’écran et indique la répartition femmes-hommes ainsi que les données manquantes. Aucune migration requise.

La version **3.126.2** rétablit l’enregistrement de la photo dans la fiche RH. La vérification consulte directement la miniature du collaborateur. Appliquer `20261123091407_fix_hr_portrait_blob_original.sql` puis `20261130110312_fix_hr_portrait_thumbnail_lookup.sql` avant le frontend.

La version **3.126.1** fiabilise le téléchargement dans **Certificats flotte**. La notification permet de relancer l’enregistrement et les anciens fichiers dont le nom est numérique reprennent le navire, le titre du certificat et l’année d’émission lorsqu’elle est connue. Aucune migration requise.

La version **3.126.0** centralise les catégories, les codes et leurs libellés bilingues dans la **Matrice d’inspection** du registre des apparaux. Appliquer `20261130101441_lifting_inspection_matrix.sql` avant le frontend. Voir [Module Levage](../lifting-register.md#matrice-dinspection).

La version **3.125.3** permet de définir les points de contrôle manquants d’une catégorie dans le registre de levage. Appliquer `20261130094934_lifting_category_checklists.sql` avant le frontend. Voir [Module Levage](../lifting-register.md#renseigner-une-catégorie-sans-grille).

La version **3.125.1** étend la carte de l’inventaire Pharmacie à la hauteur de son contenu et resserre les lignes, avec une disposition adaptée aux écrans étroits. Voir [Inventaire Pharmacie](./pharmacy-inventory.md).

La version **3.125.0** ajoute les réponses communes à plusieurs références et la colonne **Photo** de la grille d’audit interne. Les photos de la grille apparaissent aussi dans les écarts liés et dans les exports. Appliquer `20261127133547_internal_audit_shared_responses_observation_photos.sql` avant le frontend. Voir [Audit ISM Interne](./internal-audits.md#réponses-communes-et-photos-de-la-grille).

La version **3.124.1** ajoute la saisie de quantité dans la colonne **À bord** de l’inventaire Pharmacie. Le bon calcule les manques à partir des stocks renseignés. Appliquer `20261127140000_pharmacy_first_stock_count.sql` avant le frontend. Voir [Inventaire Pharmacie](./pharmacy-inventory.md).

La version **3.124.0** ajoute les cinq dotations médicales et le Sac Médical d’Urgence dans Navires. L’inventaire affiche la référence Division 217 correspondante et le bon de commande PDF reprend la trame de la page 47. Appliquer les deux migrations décrites dans le [guide Inventaire Pharmacie](./pharmacy-inventory.md#dotations-division-217) avant le frontend.

La version **3.123.0** (build `2026-11-27.001`) actualise l’export PDF
des audits ISM internes. La couverture reprend la photo du navire, la date,
le score global, le décompte des écarts par type et les chapitres répartis
autour du radar. Les pages intérieures affichent le logo BBTM noir et
l’année. La grille affiche le score et les écarts émis, suivis des barres
de score par chapitre. La synthèse distingue la liste des écarts de leur
suivi. Aucune migration requise.

La version **3.122.1** affiche **ILE DE FRANCE** dans les listes
**Ajouter un document** et **Programmer une visite**. Depuis le sélecteur
de visite, un navire sans document propose l’ajout de sa première ligne
avec le navire présélectionné, puis reprend la programmation. Le ruban
utilise la disposition commune sur une rangée, avec les noms des groupes
visibles sous les commandes.

La version **3.122.0** propose **Gérer les catégories** dans le ruban de
**Certificats flotte**. Les gestionnaires peuvent ajouter, renommer, archiver
et réactiver les catégories des navires maritimes ou fluviaux. Une catégorie
archivée reste visible sur les documents déjà classés. **Ajouter un document**
propose les navires actifs dès leur première saisie, dont L’Île de France, et
filtre les catégories actives selon leur type.

Appliquer la migration `20261125142023_fleet_certificate_vessel_categories.sql` avant le déploiement
du frontend. Elle reprend les catégories maritimes actuelles et initialise
six catégories fluviales modifiables. La recette SQL
`supabase/tests/fleet_certificate_vessel_categories_test.sql` vérifie les droits
de gestion, les profils Capitaine et Marin et le parcours de publication des
rapports de levage.

La version **3.121.1** affiche les opérations **Hors Projet** en fuchsia
dans les vues Flotte et Projet du Planning. Aucune migration requise.

La version **3.121.0** ajoute les brochures BBTM françaises et anglaises, en A4
multipage ou sur une feuille A4 pliée. La trame des catégories et des champs est
partagée par société. Appliquer les deux migrations du
[guide Navires](fleet-assets-v3-22-0.md) avant la mise en production.

La version **3.120.1** exclut les opérations **HP** et les DPR hors projet des
taux, des compteurs et des répartitions du bloc **Activité de la flotte**.
Voir [KPI du portefeuille Projet](./project-kpis-personal-favorites.md#utilisation-et-types-dopérations).

La version **3.120.0** ajoute **Hors Projet** dans le Planning. Les opérations
prennent le nom saisi, le code **HP** et la couleur gris anthracite. Appliquer
`20261124082944_planning_hors_projet.sql` avant le frontend.
Voir [Hors Projet](./planning-quick-project.md#hors-projet).

La version **3.118.1** ajoute **Devis** au ruban **Projets** pour Administration
et Direction. Le début et la durée d’affrètement précèdent la description de
la prestation. Le PDF exclut le récapitulatif du parcours par défaut.
Voir [Devis et offres commerciales](./project-quotes.md).

La version **3.118.0** ajoute **Opérations → Devis** pour créer une offre à partir
du formulaire Projets. Le PDF calcule le total HT à partir de la durée, du loyer
journalier et des frais, et peut intégrer la carte et les brochures des navires.
Voir [Devis et offres commerciales](./project-quotes.md).

La version `3.117.1` affiche une seule option par nom de navire dans le filtre
et le formulaire du DPR. Le filtre inclut les rapports liés aux fiches de même
nom, et chaque rapport conserve son identifiant de navire. Aucune migration
requise.

La version `3.117.0` permet de choisir les projets où chaque prestation BBTM
est proposée par défaut. La sélection d’une plage de jours actualise les
services refacturables, les totaux et les exports. Appliquer
`20261123095303_project_service_catalog_project_defaults.sql` avant le frontend.
Voir [Prestations BBTM](./billing-service-quantities.md) et
[Services refacturables](./projects-expense-rebilling-month.md).

La version `3.116.0` ajoute l’affichage des fins de contrat dans l’organigramme
et le Planning pour Administration et Direction. Dans le Planning, l’interrupteur
est visible à côté des onglets de vue et activé à l’ouverture. Appliquer
`20261123075201_organigramme_contract_details.sql` avant le frontend.
Voir [Organigramme](./organigramme.md) et
[Départs dans le Planning](./planning-reference-month-employment-v3-22-12.md#départs-dans-le-calendrier).

La version `3.115.0` active le mode Auto sur les waypoints modifiables
sans choix d’UKC. Le Passage Plan affiche le seuil à vérifier quand le modèle
est indisponible. La fiche conserve les hauteurs d’eau prévues aux ports.
La colonne Météo à l’ETA présente les prévisions. Appliquer
`20261120154056_sea_operation_ukc_threshold.sql` puis
`20261120154521_sea_operation_port_water_levels.sql` avant le frontend.
Voir [UKC et niveaux d’eau aux ports](./sea-operation-copernicus-ukc.md).

La version `3.111.0` ajoute **Remettre sans affectation** au menu contextuel
des cartes de l’organigramme. Appliquer
`20261118152222_organigramme_remove_watch_member.sql` avant le frontend.
Voir [Organigrammes nommés](./organigramme.md#organigrammes-nommés).

La version `3.110.0` permet d’affecter les collaborateurs depuis leurs cartes
**Sans affectation** et représente les liaisons de l’Armement et du DPA dans
l’organigramme. Le fond du diagramme se déplace au clic gauche et les cartes
restent lisibles au survol. Le clic droit personnalise la teinte et le libellé
temporaire dans l’organigramme sélectionné. Appliquer
`20261118144702_organigramme_unassigned_transfers.sql` puis
`20261118145615_organigramme_card_settings.sql` avant le frontend.
Voir [Organigrammes nommés](./organigramme.md#organigrammes-nommés).

La version `3.109.0` permet de dupliquer un organigramme sous un nouveau nom
et de déplacer un équipier directement depuis sa carte dans le diagramme.
Appliquer `20261118141755_organigramme_duplicate_chart.sql` avant le frontend.
Voir [Organigrammes nommés](./organigramme.md#organigrammes-nommés).

La version `3.108.0` utilise les fiches collaborateurs de référence dans
Administration et Organigramme. Elle ajoute des organigrammes nommés et le
déplacement par glisser-déposer entre bordées, y compris entre navires.
Appliquer les migrations suivantes avant le frontend, dans cet ordre.

- `20261118074520_canonical_people_directories.sql`
- `20261118074600_organigramme_named_charts.sql`
- `20261118074634_organigramme_watch_transfers.sql`

Voir [les organigrammes et la composition des bordées](./organigramme.md#organigrammes-nommés).

La version `3.107.0` actualise les prévisions et le calcul UKC du Passage Plan.
Appliquer `20261116150758_sea_operation_waypoint_provenance.sql` avant le
frontend. Voir [le calcul UKC avec Copernicus](./sea-operation-copernicus-ukc.md)
et [l’historique météo](./sea-operation-weather-history.md).

La version `3.106.0` ajoute le compteur de congés payés en jours ouvrables du
personnel sédentaire. Appliquer `20261117134324_planning_sedentary_leave.sql`
avant le frontend. Le nouveau décompte commence après saisie des soldes
d’ouverture validés par la paie. Voir [la procédure de reprise](./planning-rtt-counters.md#congés-payés-du-personnel-sédentaire).

La version `3.105.0` organise **Audit Client** par navire, année et client.
Chaque dossier conserve ses documents, écarts et rapports. Appliquer
`20261117144215_documentary_audit_multiple_clients.sql` avant le déploiement du
frontend. Voir [Audits documentaires](./documentary-audits.md#déploiement-et-recette).

La version `3.102.2` affiche les réponses partagées du collaborateur et celles
du management dans un même questionnaire, avec une couleur par auteur.
Voir [Entretien Professionnel et d’Evaluation](../annual-professional-evaluation.md#workflow).

La version `3.102.1` permet d’écarter une fiche de la **Liste du personnel** et
de ses exports tout en préservant ses références opérationnelles.
Appliquer `20261113110101_organigramme_personnel_exclusions.sql` avant le frontend.
Voir [la liste du personnel](./organigramme.md#liste-du-personnel-et-numéros-durgence).

La version `3.102.0` ajoute l’export Excel dans **Organigramme → Liste du personnel**.
Le classeur reprend les personnes sélectionnées et les champs cochés.
Voir [la liste du personnel](./organigramme.md#liste-du-personnel-et-numéros-durgence).

La version `3.101.3` convertit dans **Soutes** la hauteur de référence en
mètres des cuves diesel du GOURY en volume. Appliquer
`20261113091335_sea_operation_goury_fuel_sounding.sql` avant le frontend.
Voir [les relevés Soutes](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.101.2` renomme le détail **Stock** en **Soutes** et y affiche
les valeurs de la jauge **Sludges** du SUROIT.

La version `3.101.1` place la jauge **Sludges** à côté de la jauge de
carburant sur la carte du SUROIT.

La version `3.101.0` saisit directement le fuel consommé dans **Conso** et
ajoute la jauge **Sludges** du SUROIT à partir des relevés **Soutes**.
Appliquer `20261113082137_sea_operation_direct_fuel_consumption.sql` et
`20261113082245_sea_operation_suroit_sludges.sql` avant le frontend.
Voir [Consommation après une opération en mer](./sea-operation-consumption.md).

La version `3.100.0` ajoute la section **Capacités** aux fiches Navires. Elle
regroupe le carburant existant, les sous-sections propres à chaque navire et les
plans PDF ou image stockés dans le bucket privé `fleet-capacity-plans`.
La case **Afficher dans Soutes** sélectionne les cuves à relever.
Appliquer `20261112093611_fleet_vessel_capacities.sql` avant le frontend.
Voir [les relevés Soutes](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.99.0` refond le bilan Conso des opérations en mer avec six
indicateurs, une cuve dynamique et un profil GPS interactif en heure de Paris.
Le niveau est indicatif si la capacité des soutes est inconnue. Voir
[Relevés de consommation](./sea-operation-consumption.md).

La version `3.98.1` simplifie le bon de commande Pharmacie. Le tableau affiche le
dosage requis sous la désignation et l’unité de commande avec la quantité. Voir
[Inventaire Pharmacie](./pharmacy-inventory.md).

La version `3.98.0` ajoute le bon de commande PDF dans le ruban de l’inventaire
pharmacie. Appliquer `20261110080026_pharmacy_purchase_order_context.sql` avant le
frontend. Voir [Inventaire Pharmacie](./pharmacy-inventory.md).

La version `3.97.0` sépare le stock embarqué et la dotation commune dans
l’inventaire pharmacie. Le registre médical regroupe par catégorie les articles
à déduire du navire. Appliquer
`20261109112356_pharmacy_shared_dotation_requirements.sql` avant le frontend.
Voir [Inventaire Pharmacie](./pharmacy-inventory.md) et
[Registre médical](./medical-logbook.md).

La version `3.96.0` arrête les courbes annuelles de carburant à la date de la
dernière donnée du navire et réorganise les cartes Moyennes. Elle enregistre une
[profondeur de repli](./sea-operation-copernicus-ukc.md#droits-et-conservation)
si l’UKC automatique est indisponible. Appliquer
`20261109083555_sea_operation_fleet_fuel_latest_entry.sql` et
`20261109083735_sea_operation_ukc_fallback.sql` avant le frontend.

La version `3.95.1` affiche les vitesses moyennes des cadrans d’autonomie à une
décimale. Les calculs utilisent la valeur avant arrondi.

La version `3.95.0` calcule les vitesses par régime à partir des archives et
des traces GPX Conso. Elle les utilise pour les ETA et les deux cadrans
d’autonomie. Appliquer `20261108194113_sea_operation_navigation_profiles.sql`
avant le frontend. Voir [les vitesses de référence](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.94.0` permet plusieurs relevés Soutes par jour et affiche la date
et l’heure du dernier relevé. Appliquer `20261108062909_sea_operation_timed_fuel_tank_readings.sql`
avant le frontend. Voir [le calcul du stock](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.93.0` affiche le dernier relevé Soutes dans la carte Stock et
présélectionne le navire d’affectation du jour à l’ouverture de Soutes. Appliquer
`20261108060600_sea_operation_fleet_latest_tank_reading.sql` avant le frontend.

La version `3.92.0` ajoute le groupe Fuel au ruban Opération en mer, la saisie
datée par cuve et le nom de la caisse journalière dans Navires. Appliquer
`20261108050458_sea_operation_fuel_tank_readings.sql` avant le frontend.
Voir [les indicateurs carburant](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.91.1` affiche un cadran de vitesse et une consommation en L/NM
dans l’autonomie estimée. La jauge de stock repère le niveau courant et la
capacité totale. La pastille critique passe en haut à droite de la carte du navire.
Voir [les indicateurs carburant](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.91.0` calcule la consommation du LANDEMER à partir des jauges
Bâbord et Tribord saisies dans Conso. Appliquer
`20261107210224_sea_operation_landemer_tank_calibration.sql` avant le frontend.

La version `3.90.1` affiche les cumuls sur les courbes et met en valeur
le stock, l’autonomie et les moyennes du navire dans le bandeau Carburant.
Les volumes passent en m³ à partir d’une capacité de 3 000 L. Appliquer
`20261107205125_sea_operation_goury_annual_fuel_invoices.sql` avant le frontend
pour le coût du GOURY issu de la facturation.

La version `3.90.0` ajoute les courbes annuelles de carburant et de coût HT
dans les indicateurs du navire, avec choix de l’année et export PNG. Les
jauges du bandeau signalent les stocks bas et critiques. Appliquer
`20261107201926_sea_operation_fleet_fuel_history.sql` avant le frontend.
Voir [le cumul annuel](./sea-operation-consumption.md#cumul-annuel-par-navire).

La version `3.89.0` regroupe les indicateurs de carburant dans une rangée de
cartes par navire et décompte les DPR validés depuis une référence datée ou un
avitaillement Conso. Appliquer `20261107122032_sea_operation_fleet_fuel_dpr_deductions.sql`
avant le frontend. Voir [les règles du stock](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version `3.88.0` ajoute le niveau de carburant et l’autonomie estimée par
navire dans le registre des opérations en mer. Appliquer
`20261107114236_sea_operation_fleet_fuel_stock.sql` avant le frontend.
Voir [le suivi du stock de carburant](./sea-operation-consumption.md#carburant-et-autonomie-de-la-flotte).

La version 3.87.1 affiche en rouge la pastille « Conso non renseignée »
sur les opérations en mer éligibles à la saisie et permet d’enregistrer un
relevé valide directement depuis le formulaire Conso.

La version `3.87.0` organise le registre des opérations en mer par navire,
année et mois, affiche la consommation et le coût HT par mille selon le régime,
compare les deux derniers mois et ajoute une pastille de suivi Conso. L’onglet Fiche permet un téléchargement par section,
et l’export Excel regroupe les relevés dans un onglet par navire. Appliquer
`20261107063257_sea_operation_register_consumption.sql` et
`20261107064910_sea_operation_live_fleet_consumption.sql`, puis
`20261107065640_sea_operation_fleet_consumption_prices.sql` et
`20261107070210_sea_operation_monthly_consumption_trends.sql` avant le frontend.
Voir [le registre et les relevés Conso](./sea-operation-consumption.md).

La version `3.86.0` réorganise le relevé Conso, préremplit les paramètres de
navigation à partir d’une trace GPX horodatée et affiche le bilan graphique de
la mission. L’export Excel ajoute les archives Suroît et Rozel. Appliquer les
deux migrations Conso de cette version et charger l’archive privée avant la
mise en ligne. Voir [les relevés Conso](./sea-operation-consumption.md).

La version `3.84.4` actualise les indicateurs de la carte dès la confirmation
d’un relevé Conso. Le bouton **Consos Excel** exporte les relevés enregistrés
des opérations affichées dans le registre. Appliquer
`20261106124800_sea_operation_consumption_export.sql` avant le frontend.

La version `3.84.3` reprend automatiquement le dernier prix HT applicable
saisi dans la flotte pour les navires sans tarif propre. Appliquer
`20261106115307_fleet_fuel_price_fallback.sql` avant le frontend.

La version `3.84.2` utilise le dernier tarif de fuel HT de chaque navire
dans les estimations Projet et Opération en mer. Le tarif de la flotte
sert de référence en l’absence d’un prix propre au navire. Appliquer
`20261106112744_vessel_fuel_prices.sql` avant le frontend.

La version `3.84.1` recadre les cartes Opération en mer sur les coordonnées
du parcours, des points isolés et des zones, dès l’ouverture et après chaque
enregistrement. Les ports éloignés du parcours restent renseignés dans la
fiche. Les coordonnées affichées au clic sur les cartes Projet et Opération
en mer utilisent quatre décimales de minute.

La version `3.84.0` ajoute les relevés Conso après navigation, les indicateurs
carburant sur la carte Opération en mer et l’usage du dernier prix saisi sur
la carte Projet. Appliquer `20261106092442_sea_operation_consumption.sql`
avant le frontend. Voir [les relevés Conso](./sea-operation-consumption.md).

La version `3.83.0` ajoute l’estimation de consommation, de coût HT et de
CO₂ sur la carte Projet et un choix de récapitulatif pour l’annexe PDF.
Appliquer les deux migrations avant le frontend.
Voir [les estimations de trajet Projet](./project-voyage-fuel.md).

La version `3.82.3` allège les cartes de Projet et d’Opération en Mer. Elle
affiche les coordonnées et la description au clic et reprend les icônes
du projet lié dans les cartes d’opération. Appliquer
`20261106080141_sea_operation_project_point_icons.sql` avant le frontend.
Voir [les cartes des fiches et du registre](./record-location-maps.md).

Le correctif salarial utilise désormais la colonne « Annuel brut », majorée du taux
d’ancienneté calculé sur toutes les périodes travaillées. Le mensuel est cet annuel
divisé par douze, arrondi à l’euro supérieur. Le détail figure dans
[hr-employment-contracts.md](./hr-employment-contracts.md). La section de fiche RH
s’intitule « Données contractuelles » ; aucun changement de schéma n’est requis.

Version `3.81.0`, build `2026-11-04.001`, ajoute le bouton « Générer le contrat »
dans « Contrat et dates » des fiches RH. Le modèle PDF CDI ou CDD BBTM utilise
les informations enregistrées dans la fiche, puis le contrat est classé dans
Documents. La rémunération, le numéro de sécurité sociale et les autres données
contractuelles complémentaires sont conservés dans la fiche avec un accès privé.
La génération, les données confidentielles et les documents sont réservés à
Administrateur et Direction, avec contrôle RLS sur les tables et le bucket privé.
Le document porte la signature privée de Benjamin BON et la date du jour. La grille
de salaires est modifiable ; le montant mensuel vient du total annuel de la dernière
colonne divisé par douze. Appliquer les quatre migrations `20261104081439`,
`20261104083615`, `20261104084334` et `20261104085011` avant le client. Voir
[hr-employment-contracts.md](./hr-employment-contracts.md).

Version `3.80.28`, build `2026-11-01.002`, corrige le double cadre de recherche
dans les catalogues Projets, notamment la Liste des prestations ouverte depuis
Facturation. Le cadre et le focus appartiennent au conteneur ; l'input interne
ne reprend plus les bordures et espacements des champs de facturation. La loupe,
la recherche, l'effacement et les hauteurs 40/44 px sont conservés. Le style partagé
couvre également les catalogues Clients et Remorqués. Aucune migration requise.

Version `3.80.27`, build `2026-11-01.001`, compacte la fiche de droite du
catalogue des prestations et regroupe chaque prestation BBTM sur une seule
ligne dans Facturation, avec défilement horizontal local sur petit écran.
La référence client suit la catégorie ; le bouton Calcul quantité suit le
nombre d'unités et ouvre le menu des modes et types d'opération. Le texte
explicatif P144 et le bouton + de catégorie sont retirés. Les calculs historiques,
la sélection multiple, les sauvegardes et les références restent conservés.
Le menu reprend AppContextMenu, la navigation au clavier et les tokens partagés.
Aucune migration ni dépendance nouvelle.

Version `3.80.26`, build `2026-10-31.005`, compacte les puces de la Liste des
prestations sur deux lignes : désignation, puis navire et tarif. La liste reste
alignée en haut et ses lignes ne s'étirent plus avec la hauteur du dialogue.
Les textes longs restent accessibles en entier au survol et par leur nom
accessible. Le correctif cible ce catalogue ; sélection, recherche, édition et
réglages de facturation conservent leur fonctionnement. Aucune migration requise.

Version `3.80.25`, build `2026-10-31.004`, rend le nombre d'unités des
prestations configurable : saisie manuelle, jours de la période, jours du mois
ou journées de DPR correspondant à plusieurs types d'opération. Le catalogue
enregistre les valeurs par défaut ; chaque ligne de facturation conserve son
propre paramétrage, modifiable après enregistrement. Une référence client peut
être renseignée pour chaque prestation et apparaît dans le PDF. La migration
ajoute les champs sans remplacer les données ni les règles d'accès existantes.
Voir [billing-service-quantities.md](./billing-service-quantities.md).

Version `3.80.24`, build `2026-10-31.003`, retire le bouton Revérifier : le
contrôle des pièces reste automatique. La loupe du fournisseur est masquée
quand une valeur est sélectionnée, avec les gouttières de recherche et du
chevron conservées. Le dialogue des frais permet de remplacer ou retirer
chaque pièce jointe, y compris deux fichiers homonymes, lors de l'enregistrement.
Annuler abandonne les changements en attente. Le remplacement conserve le même
identifiant et son ancien lien jusqu'au succès du nouveau stockage ; les
échecs conservent les opérations restantes pour reprise sans doublons.
Les règles Admin/Direction et société existantes sont conservées, sans
migration ni nouvelle dépendance. Voir
[billing-pdf-attachment-status.md](./billing-pdf-attachment-status.md).

Version `3.80.23`, build `2026-10-31.002`, vérifie automatiquement les
justificatifs à l'ouverture de Facturation, y compris les anciennes copies
Drive locales. La tentative de connexion est partagée pour tout le contrôle ;
une connexion échouée n'est pas relancée à chaque lot. Les lectures devenues
obsolètes sont annulées sans interrompre les autres usages du lanceur.
Les textes visibles Disponible et Fichier Google Drive inaccessible sont
retirés ; les badges d'erreur et les diagnostics accessibles sont conservés.
Le contrôle ne bloque pas les exports. Aucune migration, dépendance ou mise à
jour du lanceur requise. Voir
[billing-pdf-attachment-status.md](./billing-pdf-attachment-status.md).

Version `3.80.22`, build `2026-10-31.001`, compacte le tableau Services
refacturables : chaque puce fichier reste sur une ligne. Une pièce en erreur a
une puce rouge légère, une pastille rouge avec triangle blanc et une seule
ligne de diagnostic sous le fichier. Les détails et noms complets restent
accessibles au survol et aux lecteurs d'écran. Ajouter garde sa hauteur normale.
Le ZIP se télécharge désormais avec les pièces disponibles ; le message après
export PDF ou ZIP liste uniquement les fichiers non intégrés. Les montants et
sélections sont conservés. Aucune migration ni dépendance nouvelle. Voir
[billing-pdf-attachment-status.md](./billing-pdf-attachment-status.md).

Version `3.80.21`, build `2026-10-30.003`, permet de générer le PDF de
facturation avec les annexes PDF disponibles même si d'autres justificatifs
sont absents ou invalides. Les pièces non jointes sont signalées dans le tableau
Services refacturables et dans le résultat de l'export. Le PDF standard reste
indépendant des justificatifs ; le ZIP conserve son exigence de complétude.
Les contrôles passifs n'ouvrent pas le lanceur Windows. Aucune migration ni
nouvelle dépendance n'est requise. Voir
[billing-pdf-attachment-status.md](./billing-pdf-attachment-status.md).

Version `3.80.20`, build `2026-10-30.002`, identifie les justificatifs
indisponibles qui empêchent un export de facturation complet, au lieu d'afficher
uniquement une erreur générale de synchronisation. Le PDF fusionné ne lit que
les annexes PDF ; le ZIP conserve toutes les pièces sélectionnées. Un fichier
manquant ne produit jamais un export partiel. Aucune migration, mise à jour du
lanceur Windows ni nouvelle dépendance n'est nécessaire. Voir
[project-billing-missing-attachments.md](./project-billing-missing-attachments.md).

Version `3.80.19`, build `2026-10-30.001`, corrige les heures d'accostage et
d'appareillage des éléments de facturation pour tous les projets et toutes les
périodes. Les heures saisies dans les DPR sont conservées en heure de Paris ;
les anciens horodatages UTC importés sont convertis avec `Europe/Paris`, selon
l'heure d'été ou d'hiver. Aucune migration ni nouvelle dépendance n'est requise.
Voir [projects-billing-paris-time.md](./projects-billing-paris-time.md).

Version `3.78.0`, build `2026-10-26.005`, ajoute « À refacturer sur le mois »
dans l'ajout et la modification d'un frais imputable du module Projet. Le mois
de facturation devient sélectionnable indépendamment de la date de facture ;
les totaux et justificatifs suivent le frais dans le mois choisi. Aucune
migration ni nouvelle dépendance n'est requise. Voir
[projects-expense-rebilling-month.md](./projects-expense-rebilling-month.md).

Version `3.77.24`, build `2026-10-26.004`, classe les saisies brutes du module
Projet selon leur date de prestation, y compris les lignes déjà enregistrées
depuis un autre mois. Les catégories s'ouvrent systématiquement et affichent une
pastille verte avec leur nombre d'enregistrements. Les tableaux, totaux et PDF
utilisent la même période. Aucune migration ni nouvelle dépendance n'est requise.
Voir [projects-billing-month-counts.md](./projects-billing-month-counts.md).

Version `3.77.23`, build `2026-10-26.003`, place l’UKC sur une barre large :
modes horizontaux, valeur automatique unique et détails repliés. Les champs
Waypoint et coordonnées sont moins larges ; le calendrier et la météo gardent
leur présentation. Les nouvelles minutes ETA se choisissent par pas de cinq,
avec conservation des anciennes minutes hors pas jusqu’à un choix explicite.
Aucun changement de calcul, capture, droit ou export, aucune migration ni
nouvelle dépendance.

Version `3.77.22`, build `2026-10-26.002`, ajoute au chapitre Passage Plan une
carte par waypoint de la dernière version enregistrée : prévisions du brouillon
ou données conservées à la signature, face aux mesures officielles proches de
l’ETA. Les composantes, horaires, distances et sources restent identifiés.
Les modifications en cours ne changent pas ces cartes avant sauvegarde.
Le calendrier reste visible pendant la saisie, dans une largeur compacte ;
l’heure se choisit en heures/minutes. La consultation remplace le calendrier
désactivé par l’ETA sur une ligne. Aucun changement de schéma, de collecte, de
droits ou de mise en page PDF ; aucune nouvelle dépendance ni note intégrée.

Version `3.77.21`, build `2026-10-26.001`, raccorde l’UKC indicative à NWS et
IBI de Copernicus Marine, avec fond et niveau d’eau du même modèle/géoïde,
interpolation à l’ETA et tirant d’eau canonique du navire. Le mode manuel et
les fiches signées sont conservés ; une capture incompatible est invalidée.
Le PDF conserve l’en-tête/pied Word et ajoute la provenance dans une annexe UKC.
L’incertitude totale reste explicitement non quantifiée ; les petits fonds
≤ 10 m et les cellules masquées ne donnent pas de calcul automatique.
Appliquer `20261026084110_sea_operation_copernicus_ukc.sql` avant le frontend.
Nouvelle fonction Python 3.12 / SDK officiel, dépendances fixées, identifiants
Copernicus secrets Production et Preview. Voir
[configuration et limites Copernicus](./sea-operation-copernicus-ukc.md).
Aucune nouvelle dépendance Node ni note de mise à jour intégrée.

Version `3.77.20`, build `2026-10-24.002`, affiche les coordonnées du Passage
Plan en degrés et minutes décimales, avec hémisphères, dans la saisie, la carte,
les résultats météo/cartes SHOM, l’aperçu et le PDF. La précision stockée et les
captures existantes sont conservées ; un simple focus / flou ne modifie pas
la fiche. Le PDF utilise une apostrophe pour les minutes, compatible avec sa
police existante. Le moteur pur de calcul UKC à l’ETA est préparé et testé,
mais **n’est pas branché ni activé** : le raccord vertical TOLOSA / LAT et
l’accès serveur CRV restent à qualifier. Voir la
[procédure SHOM CRV](./sea-operation-shom-crv.md).
Aucune migration, dépendance ou nouvelle clé consommée par cette version.
Aucune note de mise à jour intégrée.

Version `3.77.19`, build `2026-10-24.001`, ajoute les pilules UKC dans la saisie,
l’aperçu, l’impression et le PDF : rouge ≤ tirant d’eau, orange au-dessus du
tirant d’eau jusqu’à +2 m inclus, vert au-delà ; triangle d’alerte rouge/orange.
Le tirant d’eau de Navires est conservé dans la version de la fiche et canonisé
à la sauvegarde. Appliquer `20261024052953_sea_operation_ukc_draft_snapshot.sql`
avant le frontend. Aucune fiche signée historique n’est réécrite ; sans référence
enregistrée, l’affichage reste neutre. Les sources bathymétriques et de niveaux
d’eau publics vérifiées sont documentées dans
[UKC et bathymétrie](./sea-operation-ukc-bathymetry.md).
Aucune dépendance, clé ou note de mise à jour requise.

Version `3.77.18`, build `2026-10-23.016`, fiabilise les prévisions du Passage
Plan : le chargement continue lors d’un changement de section, son état est
visible dans chaque waypoint et l’enregistrement du brouillon attend les
prévisions manquantes. Sans donnée marine à la maille sélectionnée, le serveur
recherche la maille marine disponible la plus proche dans un rayon de 10 km,
au même réseau et à la même échéance. Ses coordonnées et sa distance sont
affichées dans la fiche et le PDF. Les dates hors horizon restent explicitement
indisponibles. Aucune migration, dépendance, clé ou note de mise à jour requise.

Version `3.77.13`, build `2026-10-23.011`, ajoute **Transférer** aux fiches actives
des registres Apparaux de levage et Remorques pour Administration, Direction et
Armement. La fenêtre présente les icônes des navires autorisés ; une confirmation
déplace la fiche existante vers le navire choisi, sans changer de registre ni
copier le matériel. Identité, dates et certificats suivent le matériel ; les
rapports existants gardent leurs instantanés. Une référence déjà utilisée à
destination ou une confirmation périmée bloque le transfert sans écriture.
Appliquer `20261023084001_lifting_equipment_vessel_transfer.sql` avant le frontend.
Aucune dépendance, configuration ni nouvelle note de mise à jour.

Version `3.77.12`, build `2026-10-23.010`, compacte les fiches de waypoint du
Passage Plan : champs regroupés, contacts VHF sur une ligne par contact et carte
météo plus dense sans indicateur répété. Un clic sur l’ETA ouvre le calendrier
du mois courant si elle est vide, ou celui de la date existante, avec sélection
de l’heure de Paris. **Appliquer** valide la date et l’heure ensemble ; Annuler
ou Échap conserve la valeur enregistrée. Les heures ambiguës ou inexistantes
du changement d’heure sont refusées. Les historiques, droits, prévisions
enregistrées et mises en page du PDF sont conservés. Aucune migration,
dépendance, clé ou nouvelle note de mise à jour.

Version `3.77.11`, build `2026-10-23.009`, ajoute **Plein écran** à la carte de
sélection des waypoints. La carte agrandie conserve le placement, le cadrage,
le zoom et les points saisis ; **Quitter le plein écran** ou Échap revient à
la fiche. Le tableau continue de recevoir les coordonnées des points ajoutés.
Les commandes restent accessibles au clavier et sur mobile. Le PDF et l’aperçu
imprimable conservent leur carte de consultation. Aucune migration, dépendance,
clé ou nouvelle note de mise à jour.

Version `3.77.10`, build `2026-10-23.008`, regroupe l’indicateur des conditions
de vie à bord dans la carte **Météo à l’ETA** du Passage Plan, dans le PDF et
l’aperçu imprimable. La colonne séparée est supprimée ; le tableau paysage
comporte neuf colonnes et donne plus de largeur à la météo. Sans matrice du
navire définie, aucun indicateur n’est ajouté. Les prévisions enregistrées,
les sources et horaires, les fiches signées et les fragments Word sont conservés.
Aucune migration, dépendance, clé ou nouvelle note de mise à jour.

Version `3.77.9`, build `2026-10-23.007`, permet de placer les waypoints par clic
ou toucher sur la carte du Passage Plan. Les coordonnées et un numéro disponible
sont reportés dans une nouvelle ligne du tableau, conservée à la sauvegarde.
Le mode placement garde sa vue pendant les ajouts, propose zoom/déplacement et
ajout au centre au clavier ; un glissement déplace la carte sans ajouter de point.
Les commandes sont réservées aux brouillons modifiables et bloquées pendant
sauvegarde/export. Aucun héritage d’ETA/UKC/prévisions d’un autre point. Le PDF,
l’impression, les droits serveur et le fond Natural Earth restent préservés.
Aucune migration, dépendance applicative, clé ou nouvelle note de mise à jour.

Version `3.77.8`, build `2026-10-23.006`, ajoute une **Carte du parcours** au-dessus
du tableau Passage Plan dans la fiche, l’aperçu et le PDF. Les waypoints sont
reliés dans l’ordre du tableau, avec cadrage automatique, repères numérotés,
nord et échelle indicative. Une coordonnée invalide interrompt la liaison.
Le fond Natural Earth est embarqué et le PDF reste vectoriel, sans appel à un
service de tuiles, clé ni envoi des positions à un tiers. Le chapitre 3 paysage,
ses dix colonnes et l’en-tête/pied Word sont conservés. Aucun changement de droits,
RPC, migration, dépendance applicative ou note de mise à jour supplémentaire.

Version `3.77.7`, build `2026-10-23.005`, ajoute **Conditions météo limites** dans
chaque fiche Navire : matrice Hs × période configurable, avec la référence GOURY
fournie par l’utilisateur et aucune limite présumée pour les autres navires.
Les cartes météo des waypoints rendent explicite la période moyenne de houle
en secondes et affichent l’indicateur issu de la matrice du navire, sans seuil
de vent ni validation automatique GO / NO GO. Sans limites définies, aucun
indicateur n’est affiché ; le niveau le plus élevé porte le libellé **Rude**.
La configuration est copiée côté
serveur lors de la sauvegarde et conservée après signature. Appliquer
`20261023051322_vessel_weather_limits.sql` avant le frontend. Le PDF conserve
son chapitre 3 paysage, les éléments du Word et place l’indicateur dans une
colonne dédiée **Conditions de vie à bord**, sans le répéter dans Waypoint.
Aucune dépendance, clé ou note
de mise à jour supplémentaire.

Version `3.77.6`, build `2026-10-23.004`, enrichit le tableau Passage Plan avec
les contacts VHF et les prévisions de vent / Hs par **Waypoint**. Les copies
enregistrées conservent leurs sources et horaires ; les fiches signées ne sont
pas actualisées par une consultation ultérieure. Le chapitre 3 du PDF passe en
A4 paysage, avec les autres chapitres en portrait et les fragments Word à leurs
dimensions d’origine. Le modèle v1 accepte les nouvelles copies facultatives
et conserve la lecture des historiques sans copie. Appliquer
`20261023042059_sea_operation_waypoint_captures.sql` avant le frontend : ce guard
vérifie les copies facultatives sans modifier les droits, les fonctions de
sauvegarde / signature ni les fiches déjà enregistrées. Aucune nouvelle note de
mise à jour n’est créée pour cette modification.

Version `3.77.5`, build `2026-10-23.003`, ajoute automatiquement au Passage Plan
tous les numéros de cartes SHOM identifiés aux points de passage, après la fin
des recherches, sans clic et sans doublon. Le séparateur est **« - »** : les
références manuelles sont conservées et les anciens séparateurs sont harmonisés
lors de l’ajout. Les fiches signées ou en lecture seule ne sont pas modifiées.
Le champ des cartes conserve son enregistrement et son export PDF habituels.
Aucune migration, configuration ni nouvelle note de mise à jour n’est ajoutée.
Voir [le fonctionnement des cartes](./sea-operations.md#cartes-shom-retrouvées-par-coordonnées-et-ajout-automatique--v3775).

Version `3.77.4`, build `2026-10-23.002`, publie **Opérations → Opération en Mer**
avec sa note de mise à jour pour les cinq profils. Les nouvelles préparations
initialisent Remorquage, Chargement de marchandise, Navire de support de plongeur
et Approvisionnement / Avitaillement à **Non** ; activer une rubrique sur Oui
affiche ses contrôles. Les fiches enregistrées conservent leurs réponses.
La note annonce le planning, la décision signée, le PDF, le Passage Plan,
les cartes Shom et les prévisions de vent / Hs disponibles à l’ETA.
Voir [le module et ses limites](./sea-operations.md).

Cette publication conserve le commit de production `476cdc1c` et ses évolutions
RH, NDF et Pharmacie 3.76.4 à 3.76.9. Les migrations Opération en Mer
`20261016123005`, `20261016144108`, `20261022190525` et `20261022204736`
sont déjà appliquées au projet lié ; aucune nouvelle migration n’est requise
pour les valeurs par défaut ou la note. Le serveur utilise Node 24 et les données
publiques Météo-France, sans nouvelle clé météo. Les API métier restent
authentifiées en production, même avec le paramètre de démonstration `preview=1`.

Version `3.76.9`, build `2026-10-22.003`, partage les catégories Pharmacie
par société, type de dotation médicale et branche. Les deux branches sont
**Médicaments** et **Matériel médical et objets de pansement** ; les stocks et
documents restent propres au navire. Appliquer les migrations
`20261022083717_pharmacy_shared_category_catalog.sql` et
`20261022083917_pharmacy_catalog_private_policy.sql` avant le frontend.
La vue de lecture et les RPC conservent les
contrats des anciens clients ; les révisions périmées imposent une relecture.
Voir [le fonctionnement pharmacie](./pharmacy-inventory.md).

Version `3.76.8`, build `2026-10-22.002`, ajoute la hiérarchie Pharmacie
**Type de dotation médicale → Catégorie → Articles** et les filtres en cascade.
Appliquer `20261022055745_pharmacy_dotation_hierarchy.sql` avant le frontend :
elle expose l’affectation Flotte et ajoute un parent conservé aux articles et
catégories. Les anciens clients gardent leurs signatures compatibles et les
changements d’affectation ne déplacent pas les données historiques. Voir
[le fonctionnement pharmacie](./pharmacy-inventory.md).

Version `3.76.7`, build `2026-10-22.001`, ajoute **Gérer les catégories** dans
l’inventaire pharmacie : création, renommage et suppression pour le navire
sélectionné, selon ses droits existants. Les catégories vides sont persistées.
Supprimer une catégorie conserve ses articles sous **Sans catégorie**. Appliquer
la migration `20261022050835_pharmacy_category_management.sql` avant le frontend.
Elle initialise le catalogue et les RPC avec contrôle de révision, sans supprimer
ni réinitialiser les données existantes. Voir [le fonctionnement pharmacie](./pharmacy-inventory.md).

Version `3.76.6`, build `2026-10-21.005`, ajoute une corbeille **Supprimer** sur
chaque ligne de l’inventaire pharmacie pour les profils qui gèrent le navire.
La confirmation retire l’article de l’inventaire actif et de ses alertes via la
RPC existante, avec contrôle de révision. Les données restent consultables dans
les articles retirés. Aucun changement de base ni de droits n’est requis. Voir
[le fonctionnement pharmacie](./pharmacy-inventory.md).

Version `3.76.5`, build `2026-10-21.004`, retire la dépendance au site NDF Netlify
supprimé. L'Edge Function `expense-note-send` transmet directement par Gmail TLS,
toujours depuis `christophe@bbtm.fr`, vers le destinataire Inexweb historique.
Déployer la fonction avec `mailer.ts` et son `deno.json`, puis renseigner le nouveau
secret Supabase `NDF_EMAIL_APP_PASSWORD`. L'expéditeur `NDF_EMAIL_USER` et le
destinataire `NDF_EMAIL_TO` sont configurés sur le projet lié. Sans mot de passe
d'application, l'envoi est refusé avant toute modification d'état. Aucune note
n'est retransmise automatiquement. Voir [la configuration NDF](./expense-notes.md).

Version `3.76.4`, build `2026-10-21.003`, autorise les Capitaines à ajouter
des documents RH à leur profil et aux membres de leur bordée. Appliquer
`20261021101557_hr_document_self_service_upload.sql` (appliquée au projet lié)
avant le client.
Les transmissions NDF réactualisent leur état après chaque tentative et une
confirmation d'envoi reste acquise si l'actualisation échoue. Le relais externe
`bbtm-ndfv2.netlify.app` doit être réactivé dans le compte Netlify propriétaire
pour rétablir les envois ; les neuf notes en échec sont conservées et aucune
n'est retransmise automatiquement. Voir [les droits RH](./hr-captain-document-uploads.md)
et [le parcours NDF](./expense-notes.md).

Version `3.76.1`, build `2026-10-20.002`, sépare l’inventaire pharmacie par
catégorie et remplace le sélecteur de navire par les illustrations de la flotte,
avec pastilles orange (articles à échéance sous 30 jours) et rouge (périmés).
Les compteurs couvrent tous les navires autorisés, sans nouvelle migration.
Voir [la recette pharmacie](./pharmacy-inventory.md).

Version `3.76.0`, build `2026-10-20.001`, ajoute **Registres → Inventaire Pharmacie** :
220 articles importés pour GOURY, SUROIT et HIRONDELLE DE LA MANCHE, contrôles
documentaires privés par navire et alertes à J−30 dans le registre, la cloche et
l’accueil. Appliquer `20261020172625_pharmacy_inventory.sql` avant le client.
Voir [les données importées, les droits et la recette](./pharmacy-inventory.md).

Version `3.75.12`, build `2026-10-16.004`, accélère le Planning sur les volumes
réels de production : calculs de dates/documents partagés, cellules vides allégées,
relectures limitées aux marins modifiés et historique indépendant de la sauvegarde.
La migration `20261016101417_optimize_planning_company_permission_initplans.sql`
réduit les contrôles de droits répétés sans modifier leurs résultats. Voir
[la mesure sur données réelles et le déploiement](./planning-production-performance.md).

Version `3.75.11`, build `2026-10-16.003`, réduit la fenêtre du Planning à deux
mois avant et après la date de référence, centrée sur aujourd'hui à l'ouverture.
Les lignes des vues Flotte, Projet et Équipages sont compactées de 10 %, avec
leurs barres et empilements. Voir [la fenêtre compacte et sa recette](./planning-two-month-window-compact-rows.md).

Version `3.75.10`, build `2026-10-16.002`, affiche le Planning de quatre mois
avant à quatre mois après la date de référence. Le calendrier se centre sur cette
date à l'ouverture, au zoom et avec « Aujourd’hui », y compris après un déplacement
manuel. Armement est replacé en tête de la frise et les actions des navires passent
sous leur nom sans modifier les hauteurs de lignes. Les calendriers ICS exportent
tous les statuts sauf Repos. Appliquer la migration du flux personnel avant le client.
Voir [la fenêtre et sa recette de performance](./planning-centered-four-month-window.md).
Voir aussi [les corrections d'affichage et de calendrier](./planning-armement-icons-calendar.md).

Version `3.75.9`, build `2026-10-16.001`, active la configuration OAuth du
compteur Gmail sur Vercel. Le client Web est réservé à l'organisation BBTM.
Les lectures restent dans le navigateur, avec un maximum d'une lecture par
minute et par autorisation, y compris après un clic ou un retour au premier plan.
Aucun serveur, abonnement, stockage de jeton ni migration n'est ajouté.
Voir [la configuration et les limites gratuites](./header-gmail-shortcut.md).

Version `3.75.8`, build `2026-10-15.013`, retire le ruban de commandes et le bloc
de diffusion de la vue Équipages. La carte Planning suit directement le titre,
sur toute la largeur disponible, avec ses onglets et commandes locales.
Les commandes de module et de diffusion restent accessibles en vue Flotte.
Voir [la présentation du Planning Équipages](./planning-crew-full-width.md).

Version `3.75.7`, build `2026-10-15.012`, étend la carte Planning sur toute la
largeur disponible en vue Équipages lorsque le volet opérationnel est fermé.
Le volet retrouve sa colonne à son ouverture. Les vues Flotte, Projet, le plein
écran et les dimensions des jours sont conservés. Aucun changement serveur.
Voir [la largeur du Planning Équipages](./planning-crew-full-width.md).

Version `3.75.6`, build `2026-10-15.011`, ajoute le statut Planning
« Congés Paternité » aux journées, périodes, postes fictifs et filtres. Dans la
vue Équipages, sa contribution quotidienne est de `0,00`, comme « Arrêt Maladie »
et « Accident du Travail » : le solde cumulé est conservé. Les congés ordinaires
restent à `−1,00`. Les validations serveur sont étendues avant le frontend,
sans changement de droits. Voir [le statut et sa validation](./planning-paternity-status.md).

Version `3.75.5`, build `2026-10-15.010`, rétablit le plein écran du Planning
avec les API standard et WebKit, et un repli dans la fenêtre pour les navigateurs
qui refusent ou ne proposent pas ces API. Le ruban de commandes et le panneau
de diffusion sont masqués en plein écran. Le calendrier garde ses filtres,
sa navigation et sa commande de sortie. Aucun changement de droits ni migration.
Voir [le plein écran du Planning sur iPad](./planning-ipad-fullscreen.md).

Version `3.75.4`, build `2026-10-15.009`, ajoute l'enveloppe Gmail à droite de
la cloche, pour ouvrir la boîte correspondant à l'adresse de connexion dans
une nouvelle fenêtre. Le compteur de non-lus est préparé, avec activation
optionnelle par `VITE_GMAIL_CLIENT_ID` et autorisation Google de l'utilisateur.
Sans cette configuration, le raccourci reste disponible et aucune pastille
n'est affichée. Aucune migration ni modification de la connexion SeaPilot.
Voir [le raccourci et l'activation du compteur](./header-gmail-shortcut.md).

Version `3.75.3`, build `2026-10-15.008`, remplace automatiquement les PDF
publiés de version strictement inférieure pour une même référence de procédure.
Le remplacement est transactionnel et suit la validation de la nouvelle
publication. Les titres de la bibliothèque, de l'aperçu et de la liste PDF
n'affichent plus l'extension `.pdf`. Appliquer les migrations de remplacement
avant le client. Voir [la gestion des versions](./procedures-latest-published-revision.md).

Version `3.75.2`, build `2026-10-15.007`, corrige l'ouverture des sources
Office historiques du module Procédures, notamment les modèles Word `.dotx`.
Le clic télécharge le fichier autorisé avec son nom d'origine et indique de
l'ouvrir depuis les téléchargements, sans transmettre de lien temporaire à
Office. Les sources du dossier Drive synchronisé et les PDF conservent leurs
parcours. Aucune migration ni configuration nouvelle. Voir
[l'ouverture des sources](./procedures-google-drive.md#ouverture-des-sources-historiques).

Version `3.75.1`, build `2026-10-15.006`, ajoute sous le titre de l'offre
commerciale les quatre lignes d'identification de BENJAMIN BON TRAVAUX MARITIMES :
siège social et téléphone, Siren et site web. Le même contenu est utilisé dans
l'aperçu du module Projets et le PDF émis. La référence, la date et les autres
sections sont conservées. Aucune migration ni configuration nouvelle.

Version `3.75.0`, build `2026-10-15.005`, rétablit les graphiques horaires jour
et mois du temps de travail et recherche une couverture continue de chaque
affectation par des fenêtres compatibles de 24 h. Seuls les trous sans
couverture déclenchent une alerte. Les seuils restent modifiables uniquement
par l'administrateur. Les deux migrations de couverture doivent précéder le
client. Voir [la logique et la recette](./working-time-assignment-coverage-v3-75-0.md).

Version `3.74.9` rétablit l'émission des notes de frais dont le PDF est déjà dans
le stockage privé Blob et réduit les calculs répétés qui interrompaient les DPR
et le temps de travail. Les quatre migrations du 15 octobre doivent précéder le
client. Voir [les corrections et la recette](./submission-recovery-v3-74-9.md).

Version `3.71.14`, build `2026-10-10.007`, présente Brevets et visites médicales
en arborescence dans l'aperçu et le PDF : catégorie au rang 1, documents en
retrait au rang 2, classés par catégorie puis nom complet affiché. Les champs
Catégorie, Document, Échéance et Statut restent sélectionnables séparément :
sans Catégorie, le tableau est plat ; avec Catégorie seule, il présente
uniquement les lignes parents. Les en-têtes Document, Échéance et Statut ont un fond blanc ;
les lignes catégories conservent un fond clair distinct. Le libellé historique
HSE Induction correspond à LEMS — HSE Induction lorsqu'une correspondance unique
existe dans la même catégorie, sans renommage de fichier ni écriture en base.
Les intitulés complets viennent du catalogue
documentaire déjà chargé lorsque les alias du document et sa catégorie donnent
une correspondance unique. Les titres inconnus ou ambigus restent nettoyés,
sans intitulé inventé. L'ancien sigle erroné CQUALI correspond à CQALI pour
afficher le Certificat de Qualification Avancée à la Lutte contre l'Incendie
du catalogue, sans renommage de fichier ni écriture en base.
La case Inclure la photo et les droits existants sont
conservés pour la fiche individuelle, le ZIP et le PDF regroupé, sans lecture
supplémentaire ni modification des données. Le pied de page du PDF regroupé
conserve la date et Page x / y, sans décompte Fiche x / n.
Aucune migration, dépendance ou
configuration nouvelle. Voir [les fiches collaborateurs](./human-resources-collaborator-form.md).

Version `3.71.13`, build `2026-10-10.006`, renomme la liste PDF Documents en
Brevets et visites médicales : quatre colonnes, classement par catégorie et
exclusion des fichiers administratifs. Les entretiens annuels et la section
Santé conservent leurs informations. La case Inclure la photo permet d'afficher
ou d'omettre la photo disponible à gauche du titre et du nom, dans les fiches
individuelles et les exports en lot. Les données et droits existants sont
conservés, sans lecture supplémentaire. Aucune migration, dépendance ou
configuration nouvelle. Voir [les fiches collaborateurs](./human-resources-collaborator-form.md).

Version `3.71.12`, build `2026-10-10.005`, ajoute Exporter les fiches dans la liste
RH : sélection de plusieurs collaborateurs et choix entre une archive contenant
un PDF par personne et un PDF regroupé. Les champs sélectionnés et les droits de
lecture existants s'appliquent à chaque fiche. L'export individuel est conservé.
Aucune migration, dépendance ou configuration nouvelle. Voir
[les fiches collaborateurs](./human-resources-collaborator-form.md).

Version `3.71.11`, build `2026-10-10.004`, place Nouvelle opération sous le tableau
de l'onglet Opérations et retire Nouvelle opération et Navires du ruban Projets.
Le formulaire et les règles d'accès existants sont conservés. Cette livraison
intègre également la fiche collaborateur PDF de la PR 379, avec sélection des
sections et colonnes autorisées au profil connecté. Aucune migration, dépendance
ou configuration nouvelle. Voir [les actions des opérations](../design/projects-workspace-preview.md)
et [la fiche collaborateur PDF](./human-resources-collaborator-form.md).

Version `3.71.10`, build `2026-10-10.003`, ouvre directement le menu de statut
depuis les pastilles du portefeuille et du dossier Projets. La confirmation de
clôture et les contrôles serveur existants sont conservés. Le bandeau ajoute
uniquement le loyer contractuel ; l'onglet Identité est retiré et Opérations
devient l'onglet initial. Les données et l'assistant Nouveau projet restent
inchangés. Aucune migration, dépendance ou configuration nouvelle.
Voir [le bandeau et le statut](../design/projects-workspace-preview.md).

Version `3.71.9`, build `2026-10-10.002`, intègre la nouvelle interface Projets
dans la route réelle `/modules/projects` : ruban Planning, portefeuille et dossier
côte à côte, calendriers permanents et commandes locales de facturation. La
préversion autonome `/preview/projects/` reste disponible comme démonstration.
Les formulaires Nouveau projet, les calculs, les exports et les droits existants
sont conservés. Les services acceptent plusieurs justificatifs avec reprise des
seules pièces échouées. Aucune migration, dépendance ou configuration nouvelle.
Voir [l'interface intégrée](../design/projects-workspace-preview.md).

Version `3.71.8`, build `2026-10-10.001`, ajoute à la demande de l'utilisateur une
note de mise à jour Projets pour Administrateur et Direction : Modifier sur les
cartes, favoris, statut, clôture réversible et conservation du parcours Nouveau
projet. Les notes antérieures et leurs accusés de lecture restent disponibles.
Aucune migration, dépendance ou configuration nouvelle. Voir [les notes de mise
à jour](./release-notes-and-lifting-sections.md).

## Portefeuille Projets — contrôle avant publication du 10 octobre 2026

La clôture réversible et les actions des cartes Projets conservent le parcours
**Nouveau projet** actuellement publié. `ProjectEditors.tsx`, ses étapes,
champs, valeurs par défaut, validations, contrats, première opération et pièces
jointes sont inchangés. `saveProject`, la RPC `projects_save`, l'attribution
atomique du numéro P et la création rapide Planning restent identiques. Le
statut **Clôturé** est un état d'archivage ; il n'entre pas dans les cinq statuts
autorisés à la création. Après création, le nouveau dossier est sélectionné et
ouvert comme auparavant.

Le contrôle compare ces fichiers avec le commit de production `247a5696`,
repris dans la branche de livraison pour conserver les évolutions LSA et levage
déjà publiées. Le formulaire rendu depuis ce déploiement et celui de la
préversion ont les mêmes champs, étapes, valeurs initiales et commandes. Ce
contrôle visuel utilise les données de démonstration ; les droits réels et les
écritures sont vérifiés séparément par les fixtures authentifiées.

`supabase/tests/project_creation_preservation_test.sql` vérifie 50 assertions
sur sept vrais profils authentifiés et deux sociétés : création minimale et
complète, numéro P, contrat unique, tarifs, première opération, création rapide
Planning, validation et refus des écritures non autorisées. Un échec du contrat
ne laisse ni projet partiel ni numéro consommé. Le test s'exécute dans une
transaction intégralement annulée ; aucun projet de test n'est créé en production.

La migration `20261010071337_project_closure_reactivation.sql` est appliquée
avant le client. Elle ne change aucune RPC de création ni la numérotation.
La fixture DPR de `App.test.tsx` fournit désormais le catalogue des projets
actifs attendu par le lecteur DPR. Les résultats de CI et l'identité exacte du
déploiement de production sont consignés dans la pull request de livraison.

Version `3.71.7` ajoute **Mettre à jour**, **Modifier** et **Supprimer** sur chaque fiche LSA pour les cinq profils, dans leur périmètre autorisé. La mise à jour porte uniquement sur l’échéance, proposée à aujourd’hui + un an et modifiable. La suppression logique conserve les documents et l’historique. Le nouveau contrôle annuel des apparaux applique sa date d’émission à la date de mise en service de tous les apparaux actifs du navire avant création des snapshots. Appliquer `20261009073454_lifting_annual_commissioned_date.sql` et `20261009073455_lsa_item_update_and_delete_actions.sql` avant le client. Voir [les actions LSA](./lsa-profile-actions.md) et [le registre de levage](../lifting-register.md).

Version `3.71.6` applique le bleu **`#156082`** aux rectangles et titres colorés du PDF Éléments de facturation. Les fonds clairs, les informations, les sous-totaux et la page A4 paysage sont conservés. Aucune migration, dépendance ou configuration nouvelle. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.5` présente les frais imputables du PDF en groupes de spécialité, chacun avec un tableau à quatre colonnes : **Société**, **Date facture**, **N° facture** et **Montant HT** sur la même ligne de facture. Les sociétés ayant plusieurs factures sont reprises sur chaque ligne. Les libellés complets, les montants par devise, le tri, les sous-totaux en fin de section et leur masquage lorsqu’une seule section est incluse sont conservés. Une page A4 paysage ; aucune migration ni nouvelle configuration. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.4` place chaque sous-total à la fin de sa section dans le PDF Éléments de facturation : loyers d'affrètement, frais imputables, prestations BBTM et détail des opérations. Le bandeau inférieur contient uniquement le total général. Lorsqu'une seule section de montants est incluse, son sous-total est masqué. Les montants par devise, les sélections, l'arborescence des frais et la page A4 paysage sont conservés. Les hauteurs des sous-totaux affichés sont mesurées avec les autres contenus. Aucune migration ni nouvelle configuration. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.3` masque entièrement le tableau **Loyers d'Affrètement** du PDF lorsque **Inclure les loyers** et **Inclure les prestations BBTM** sont toutes deux décochées. Le titre, les en-têtes et la ligne vide disparaissent également ; les autres sections sélectionnées et leurs totaux restent présents sur une page A4 paysage. Aucune migration ni nouvelle configuration. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.2` présente les **Frais imputables** du PDF en arborescence : valeur de la spécialité, puis sociétés en retrait, puis leurs factures avec date, numéro et montant HT. Les valeurs des deux premiers niveaux apparaissent sans les libellés « Spécialité » ou « Société ». Les groupes suivent l’ordre alphabétique français et conservent les données, sélections et totaux de la page A4 du design choisi. Aucune migration ni nouvelle configuration. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.1` applique le design **Tableau synthétique** au PDF Éléments de facturation : une page A4 paysage, **Loyers d'Affrètement** à gauche, **Frais imputables** et **Prestations BBTM** dans la colonne de droite, puis **Détail des Opérations** sur toute la largeur. Toutes les lignes et les textes sont conservés avec une densité ajustée au volume. Le bloc Justificatifs, les mentions de démonstration et le nom du design sont retirés. Aucune migration ni nouvelle configuration. Voir [billing-pdf-synthetic.md](./billing-pdf-synthetic.md).

Version `3.71.0` ajoute **Nouvelle prestation** dans le sélecteur de Saisie brute et **Navire** dans le catalogue, la création rapide et chaque ligne brute. Le navire est choisi dans la flotte SeaPilot et son nom est conservé dans la ligne. Le PDF ajoute la colonne Navire et masque le bloc Navire en haut à droite lorsque des lignes brutes sont incluses. Appliquer la migration additive `20261008131113_project_billing_vessel_snapshots.sql` avant le client. Les entrées et lignes existantes gardent un navire vide ; droits et configuration inchangés. Voir [project-raw-billing.md](./project-raw-billing.md).

Version `3.70.1` remplace le sélecteur « Saisie manuelle » de la Saisie brute par un bouton **+** devant le champ **Désignation libre**. Il ouvre le catalogue avec recherche et copie la désignation et le prix dans la ligne choisie. **Ajouter une ligne** est placé sous le tableau et **Enregistrer** reste sur chaque ligne. La case du volet de droite contrôle seule l’inclusion de toutes les lignes brutes dans les totaux/PDF. Aucune migration supplémentaire ni configuration. Voir [project-raw-billing.md](./project-raw-billing.md).

Version `3.70.0` ajoute **Saisie brute** dans Projets → Facturation : lignes libres datées, catalogue explicite, quantité initiale de 1, total automatique et inclusion globale ou individuelle dans les totaux et les PDF paginés. Appliquer la migration additive de [project-raw-billing.md](./project-raw-billing.md) avant le client. Aucune nouvelle dépendance ni configuration.

Version `3.69.1` crée automatiquement la fiche mensuelle de facturation lors de la première action et enregistre les références client par contenu à la sortie du champ. Les fiches existantes ne sont pas réécrites lors d’un aperçu ; les créations concurrentes, les brouillons et les réponses tardives sont contrôlés. Aucune migration ni nouvelle configuration n’est nécessaire. Voir [project-billing-autosave.md](./project-billing-autosave.md).

Version `3.69.0` ajoute le suivi des demandes d'achat avec des commentaires
horodatés, leur auteur et les étapes métier dans un historique persistant.
Administrateur, Direction, Armement, Capitaine et Marin peuvent commenter les
demandes auxquelles leur compte a réellement accès. Appliquer
`20261008083542_purchase_request_followup_comments.sql` avant le client.
Voir [purchase-request-followup.md](./purchase-request-followup.md).

Version `3.68.2` place les tags des documents de Procédures QHSE juste après
le navire, avec des badges de même hauteur sur une seule ligne. Le défilement
horizontal garde tous les tags et projets accessibles sur les petits écrans
sans augmenter la hauteur des documents. Aucune migration supplémentaire.
Voir [procedure-document-tags.md](./procedure-document-tags.md).

Version `3.68.1` propose une liste de tags pré-enregistrés dans Procédures QHSE,
commune à Administration et Direction. La liste initiale comprend Rôle, MARPOL,
Pollution, Incendie et THOMSEA, et s'enrichit avec les nouveaux tags enregistrés.
**Gérer les tags** permet d'ajouter ou de supprimer des choix ; les tags des
documents existants sont conservés et restent recherchables. Appliquer
`20261007141605_procedure_tag_catalogue.sql` puis
`20261007142542_procedure_tag_catalogue_archive.sql` avant le client.
Voir [procedure-document-tags.md](./procedure-document-tags.md).

Version `3.68.0` ajoute les tags aux documents de Procédures QHSE et à leur
recherche. Appliquer `20261007135737_procedure_document_tags.sql` avant le client.
Les tags sont conservés à la publication et synchronisés sur les PDF liés.
Voir [procedure-document-tags.md](./procedure-document-tags.md).

Version `3.67.9`, build `2026-10-07.004`, remplace l’oreille de **Écoute client** par une poignée de main et ajoute une **clé plate** pour **Technique**, dans Politique QHSE, sur l’accueil et dans les exports PDF. Appliquer la migration additive des icônes décrite dans [qhse-policy.md](./qhse-policy.md) avant le client. Les choix d’icônes personnalisés sont conservés ; aucune dépendance ou variable d’environnement supplémentaire.

Version `3.67.8`, build `2026-10-07.003`, ajoute la vue **Refusées** dans le ruban et les onglets du module Achats. Son compteur suit la recherche et les filtres navire, catégorie et urgence. Les demandes dont la décision d’approbation est refusée sont regroupées dans cette vue et exclues des quatre autres vues, sans modifier leur statut enregistré. Le motif du refus reste consultable. Aucune migration, dépendance ou variable d’environnement supplémentaire ; droits et workflow RPC/RLS inchangés.

Version `3.67.7`, build `2026-10-07.002`, conserve les axes actifs de la politique sur l’accueil même sans objectif renseigné, avec un état explicite sans progression inventée. Le panneau dispose de styles autonomes. Les tâches sont présentées en catégories côte à côte selon la largeur disponible, avec listes repliables et chips d’échéance compacts. Aucune migration, dépendance ou variable d’environnement supplémentaire. Voir [home-reference-fixes.md](./home-reference-fixes.md).

Version `3.67.6`, build `2026-10-07.001`, modernise l’accueil : synthèse, filtres par navire, tâches par catégorie et calendrier disposent de zones distinctes. Trois prochaines dates clés et un retour à **Aujourd’hui** facilitent la navigation. Le suivi de la politique QHSE conserve ses données et affiche la progression des objectifs par axe stratégique actif. Aucune migration, dépendance ou variable d’environnement supplémentaire. Voir [home-redesign.md](./home-redesign.md).

Version `3.67.5`, build `2026-10-02.009`, réduit les cartes de soldes et réorganise la demande de congés autour d'un calendrier de sélection de journée ou de période, avec motif en bas et actions toujours visibles. Christophe et Sophie conservent les compteurs annuels Congés/RTT ; les autres personnes affichent uniquement **Solde de Congés/Repos**, calculé par la vue Équipages à la date de saisie. Le calcul Équipages reste inchangé et aucune saisie annuelle n'est autorisée pour les marins. Cette livraison reprend aussi les axes stratégiques de Politique QHSE de `3.67.4`. Appliquer la migration du mode de solde décrite dans [planning-rtt-counters.md](./planning-rtt-counters.md) avant le client. Aucune nouvelle dépendance ni variable d'environnement. Voir [planning-leave-request.md](./planning-leave-request.md).

Version `3.67.4` renomme les Processus de Politique QHSE en **Axes stratégiques**, avec ordre modifiable, suppression avec transfert conservant les objectifs et leurs preuves, et six icônes communes au module et à l'export PDF. Appliquer `20261002195040_qhse_policy_strategic_axes.sql` avant le client. Voir [qhse-policy.md](./qhse-policy.md).

Version `3.67.2` déplace la gestion des droits du Planning dans la fenêtre **Périodes de Droits Congés** : totaux Congés et RTT ajustables du 1er juin au 31 mai, avec choix d'un collaborateur supplémentaire. Les cartes de la demande reprennent le design fourni avec des jauges de solde et les projections distinctes. La livraison conserve le module Politique QHSE de `3.67.1`. Appliquer `20261002062949_planning_annual_leave_rights_management.sql` avant le client. Aucune nouvelle variable d'environnement. Voir [planning-rtt-counters.md](./planning-rtt-counters.md).

Version `3.67.1` ajoute **Politique QHSE** en premier sur l’accueil et dans QHSE : aperçu agrandissable et sélection dans les PDF publiés, objectifs par **Processus**, responsables Personnel En poste / Équipages d’un navire / Bureau, progression et historique immuable avec pièces jointes privées, archives et export PDF complet. Seuls Administration et Direction modifient et ajoutent des suivis ; Marin et Capitaine consultent tous les objectifs et suivis de leur société. Appliquer les migrations additives décrites dans [qhse-policy.md](./qhse-policy.md) avant le client. Aucun document privé ni objectif fictif n’est publié dans les fichiers statiques. Aucune nouvelle variable d’environnement.

Version `3.66.0` complète Audit ISM Interne : suppression des modèles de grille avec conservation des audits, fonction RH par ligne, PDF de modèle vierge ou d’audit incomplet, tri par fonction RH et choix des sections Grille d’audit / Synthèse / Graphique. Les rapports reprennent les noms, prénoms et signatures de profil disponibles des participants désignés et des vrais contributeurs. Appliquer la migration additive des [grilles et participants](./internal-audit-grid-roles-participants.md) avant le client. Aucune nouvelle variable d’environnement.

Version `3.65.0` ajoute dans Administration → Planning un ordre des fonctions partagé par société pour classer les marins dans chaque bordée de la vue Flotte. La fonction temporaire en vigueur à la date sélectionnée prend la priorité pour le tri. Le « filtre actif » et son masquage automatique sont retirés du Planning et de l’administration ; les filtres explicites restent disponibles. La migration `20261002045601_planning_fleet_function_order.sql` est appliquée avant le client. Cette livraison inclut les demandes RTT et les compteurs par période de `3.64.7`. Voir [planning-fleet-function-order.md](./planning-fleet-function-order.md).

Version `3.64.7` ajoute RTT aux demandes du Planning et affiche le solde de la personne sélectionnée dans les deux formulaires. Christophe MINASSIAN et Sophie HAMEL disposent de compteurs Congés et RTT par période : droits saisis moins tous les jours ouvrés validés de la période, hors jours fériés nationaux. Les demandes en attente et la projection après validation restent distinctes. Administration, Direction et Armement peuvent saisir les droits ; Marin et Capitaine consultent leur propre solde. La migration `20261001140235_planning_rtt_and_leave_counter_periods.sql` est appliquée avant le frontend, sans initialisation fictive. Voir [planning-rtt-counters.md](./planning-rtt-counters.md).

Version `3.64.6` préserve le focus d'un champ déjà utilisé lorsque l'animation de focus initial d'un dialogue arrive en retard. Elle ne peut plus déplacer la saisie vers Fermer et laisser un espace fermer involontairement la fenêtre. Le démontage annule l'animation en attente. Les dialogues conservent leur design, leur autofocus habituel, leurs contrôles de fichiers et leur navigation clavier. Les corrections Planning de `3.64.5` restent incluses. Aucune migration ni modification de données.

Version `3.64.5` corrige les affectations de septembre masquées par le filtre actif lorsque la grille déborde sur octobre. Le mois de référence révolu conserve toutes ses affectations, tandis que le filtre courant/futur et les filtres explicites restent appliqués. Les soldes sont calculés uniquement pour les personnes affichées dans Équipages et conservés entre les changements de vue ; Flotte et Projet évitent ces calculs. Les anciennes réponses d’actualisation des absences, visites/prestataires et audits ne peuvent plus écraser les données récentes. Aucun changement de design, retrait de fonctionnalité, modification de données ou migration. Voir [planning-reference-month-audit.md](./planning-reference-month-audit.md).

Version `3.64.4` termine la correction de l’audit mobile : dans l’arbre Certificats flotte, les compteurs ne peuvent plus masquer le nom du navire sur les petits écrans. Le nom et les indicateurs disposent de lignes distinctes, avec conservation des actions et des compteurs. La connexion mobile corrigée en `3.64.3` reste incluse. Aucun changement de données ni migration.

Version `3.64.3` corrige la demande répétée de choix de mot de passe lorsqu’une icône mobile ou un onglet conserve l’ancienne route d’activation. Une session ordinaire ouvre l’accueil ; les vrais liens d’invitation et de récupération restent traités avec le SDK Supabase. L’intention temporaire est effacée après succès, les réponses Auth tardives et les changements de compte sont protégés. Le retour de récupération ne masque plus la connexion, les formulaires sont adaptés aux petits écrans et les erreurs de déconnexion sont affichées avec possibilité de réessayer. Aucune migration, nouvelle variable ou modification de compte. Voir [mobile-authentication.md](./mobile-authentication.md).

Version `3.64.2` corrige l’ajout d’un marin dans une bordée lorsque le filtre actif masque ses anciennes affectations. La ligne ajoutée reste disponible pour la saisie et après Actualiser, sans modifier les filtres personnels. Certificats flotte affiche les fichiers reçus en attente de validation, leurs versions et leur aperçu ; les profils Administration, Direction et Armement peuvent valider une version pour la rendre courante. Le lanceur Windows `2.7.0` résout les raccourcis Google Drive vers le dossier partagé SeaPilot, y compris les chemins Mon Drive / My Drive, puis enregistre le dossier réel sur chaque PC. Chaque utilisateur doit d’abord ajouter le raccourci SeaPilot dans Mon Drive et mettre à jour le lanceur depuis Administration → Documents et Google Drive. Aucune migration ni nouvelle variable d’environnement. Voir [planning-empty-board-rows.md](./planning-empty-board-rows.md), [fleet-certificate-pending-uploads.md](./fleet-certificate-pending-uploads.md) et [shared-windows-drive-launcher.md](./shared-windows-drive-launcher.md).

Version `3.64.1` affiche les audits planifiés OVID, eCMID, ISM externe, ISM interne et Client au **Planning**, au jour prévu et sur la ligne du navire, avec le même rendu que les visites et un empilement commun. Un navire sans équipage affecté reste visible lorsqu’un audit est prévu ; les audits internes à terre disposent de leur ligne. Les dossiers documentaires ont une date prévue facultative et modifiable, indépendante de leur date réelle. Le clic donne le rendez-vous et un lien direct vers le dossier autorisé. La migration additive `20261001071713_audits_global_planning.sql` est appliquée au projet SeaPilot avant le client ; elle conserve les anciens dossiers sans inventer de date et expose seulement les métadonnées autorisées par les règles Planning existantes.

Version `3.64.0` ajoute **OVID** et les dossiers annuels communs à OVID, eCMID, Audit ISM Externe et Audit Client : plusieurs documents par navire, quatre catégories d’écarts, suivi et preuves privés, rapports PDF complets ou individuels avec photos visibles, PDF annexés et originaux attachés. Audit ISM Interne dispose d’un planning annuel illustré, d’un radar N/N−1 et de l’impression de la grille seule. Appliquer la migration `20261001060641_documentary_audits.sql` après les migrations internes avant de déployer le client. Voir [documentary-audits.md](./documentary-audits.md) et [internal-audits.md](./internal-audits.md).

Version `3.63.0` complète Audit ISM Interne : photos privées du constat, du traitement et de la clôture, délais proposés d’une semaine pour les majeures et d’un mois pour les mineures, remarques sans échéance ni clôture obligatoire, grille compacte avec consignes toujours visibles, date de réalisation automatique, sélection annuelle, graphique annuel revu et rapports PDF / Excel à trois onglets avec preuves intégrées. La migration additive `internal_audit_photos_deadlines` doit être appliquée après la migration initiale et avant le client. Voir [internal-audits.md](./internal-audits.md).

Version `3.62.0` ajoute **Audits → Audit ISM Interne** : planning annuel pour huit sites avec fenêtre de ± 3 mois calendaires, grille BBTM de 61 questions personnalisable par navire, notation avec exclusion des N/A, écarts affectés et suivi historisé, puis synthèse et comparaison des scores avec N-1. Les entrées eCMID, Audit ISM Externe et Audit Client sont présentes dans le nouveau menu. La migration `20260930214840_internal_audits.sql` a été appliquée au projet SeaPilot avant le client. Voir [internal-audits.md](./internal-audits.md) pour les dates initiales, les permissions et la recette.

Version **3.59.1** : à chaque clic sur **RH / Brevets**, même depuis le module
déjà ouvert sur un autre collaborateur, la fiche liée au compte
connecté est sélectionnée en priorité parmi les collaborateurs autorisés et
visibles. Une identité chargée après le personnel est également prise en compte.
La sélection manuelle d’un autre collaborateur et la fermeture de la fiche restent
respectées. En l’absence de fiche liée visible, la sélection initiale habituelle
est conservée. Aucun changement de permissions ni migration n’est nécessaire.

Version **3.59.0** : cartes et portraits homogènes dans l’organigramme, six choix
de contenu dans les trois documents, liste du personnel sur une page A4, liste
d’urgence par défaut partagée, et distinction entre fonction à bord et intitulé
de bureau. Le PDF du diagramme rejoint les exports d’images. Une note de mise à
jour présente ces nouveautés aux profils Administrateur et Direction.
Les migrations `20260926220402_organigramme_emergency_defaults.sql` et
`20260926221451_organigramme_emergency_default_grants.sql` ont été appliquées au
projet lié avant le client. Voir [Organigramme RH](./organigramme.md).

RH / Brevets ajoute **Attestation de droits** et **Carte Vitale**, et utilise le
lanceur Windows **2.4.0** pour les pièces dans Google Drive, classées par
collaborateur. Appliquer `hr_documents_google_drive` puis
`hr_legacy_document_metadata` avant le frontend, vérifier
les copies cloud avant d'activer les références migrées et mettre à jour le
lanceur sur chaque poste. Voir [la migration et les contrôles](./hr-documents-google-drive.md).

Le temps de travail rattache désormais le blocage de validation à la même journée
que l'alerte affichée, et charge tous les calculs du mois par pagination.
Appliquer `20260925100533_align_working_time_daily_compliance.sql` avant le client
(déjà appliquée au projet lié). Voir [la correction et les tests](./working-time-daily-validation-attribution.md).

Le Planning propose **Projet rapide** depuis **Nouvelle opération** dans les vues
Flotte et Projet : titre seul, numéro Pxxx, statut Brouillon et ajout immédiat sur
la case choisie, sans quitter le planning. La migration
`20260925090628_planning_quick_draft_project.sql` est appliquée avant le frontend.
Voir [le parcours et les vérifications](./planning-quick-project.md).

La fenêtre **Générer une liste des documents** affiche désormais une arborescence
de chapitres ISM repliables, avec documents indentés, tri par référence et compteur
par chapitre. Replier un chapitre conserve la sélection et l'export PDF. Aucune
migration ni configuration supplémentaire. Voir [les listes](./procedures-vessel-list.md).

Le module Procédures propose le modèle Word fourni, les boutons **Importer un fichier
existant / Nouvelle Procédure**, le chapitre ISM avant la référence et une liste de
projets. La liste des documents se filtre aussi par chapitre ISM et affiche une ligne
compacte par document. Le lanceur Windows **2.3.0** crée les dossiers de modules et
convertit les sources Office en PDF lors de la publication. Les migrations
`20260925072400_procedures_drive_workflow.sql` et
`20260925073813_procedures_drive_receipt_validation.sql` précèdent le frontend et sont
déjà appliquées. Voir [le modèle et le formulaire](./procedures-template-ism.md),
[les listes](./procedures-vessel-list.md) et [Google Drive](./procedures-google-drive.md).

Le build `2026-09-24.001` de la version `3.55.0` ajoute, à la demande de
l’utilisateur, une note annonçant le module **Notes de Frais**, le suivi des notes
émises et l’arrêt de l’ancienne application à la fin de septembre 2026. Son nouvel
identifiant `3.55.0-expense-notes-launch` déclenche la fenêtre à la prochaine
ouverture de SeaPilot après connexion, même si les notes précédentes ont déjà été
lues. **Ok** enregistre la lecture par compte ; **Lire plus tard** conserve la note
accessible depuis la version avec une pastille. Les notes précédentes sont
conservées. Aucune migration ni modification de configuration n’est requise.

Version `3.55.0` ajoute les préférences personnelles d’affichage et de tri des
Équipages dans Administration. Appliquer
`20260923201855_planning_crew_display_preferences.sql` avant le client.
Voir [les réglages et la recette](./crew-display-preferences-v3-55-0.md).

Version `3.54.0` simplifie la fiche LSA : catalogue de désignations administrable,
numérotation automatique par navire, marque/modèle/numéro de série et alarmes à J−90.
Appliquer la migration `lsa_designation_catalog` avant le client. Voir [la recette](./lsa-designations-v3-54-0.md).

Version `3.53.0` ajoute **Registres → Registre LSA** et transfère les catégories
Life Jacket, GMDSS, Pyrotechnie et Bouée/Feux à retournement/MOB depuis Certificats
flotte. Appliquer `20260923095002_lsa_register.sql` avant le client : copie et
vérification intégrale des fiches, versions et historiques avant retrait de la
source, sans suppression des PDF. Voir [le protocole et la recette](./lsa-register-v3-53-0.md).

Version `3.51.2` inclut les TBT à thème libre dans le registre des exercices, ses totaux et le PDF individuel. La migration `20260923060419_emergency_exercises_tbt.sql` est appliquée et vérifiée. Les cinq profils authentifiés utilisent le même périmètre que les exercices prédéfinis. Aucune note de mise à jour ajoutée. Voir [le registre et les vérifications](./emergency-exercises.md).

Version `3.51.1` harmonise les filtres navires du plus long au plus court. Le registre des exercices propose uniquement les navires actifs, une seule fois par nom, et conserve les exercices historiques dans la vue flotte. La migration `20260923053355_emergency_exercises_active_vessels.sql` est appliquée et vérifiée avec les cinq profils authentifiés. Aucune nouvelle note de mise à jour, conformément à la demande. Voir [la correction des filtres](./vessel-filter-order.md).

Version `3.51.0` réunit les trois rubriques de levage dans **Registres**, supprime le menu **Levage** et ajoute les notes de mise à jour à lecture différée, avec compteur par compte. La migration `20260923043157_user_release_note_states.sql` est déjà appliquée. Voir [le fonctionnement et la recette](./release-notes-and-lifting-sections.md).

Version `3.50.0` ajoute **Registres → Registre des Exercices** : vue flotte ou navire,
graphique et tableau mensuels, carnet PDF individuel avec le pied de page et le nommage
historiques. Les migrations du registre et des illustrations sont déjà appliquées.
Voir [droits, calcul et déploiement](./emergency-exercises.md).

Les vues Capitaine et Marin s'adaptent à la largeur disponible : navigation,
Demandes d'achat, registre des heures, DPR, Planning et fiche RH. Le bouton
**Suivant** de la création d'une demande d'achat est débloqué à l'étape Demandeur.
Aucune migration ni nouvelle configuration n'est requise. Voir
[Affichage Capitaine et Marin](./crew-responsive-layout.md).

Le menu **Registres → Produits Chimiques** regroupe désormais le registre existant.
Les procédures QHSE proposent une liste PDF sélectionnable par navire, incluant les
procédures communes sans navire, et une liste déroulante de la flotte pour le champ Navire.
Aucune migration ni nouvelle configuration n’est requise. Voir [procedures-vessel-list.md](./procedures-vessel-list.md).

Version `3.49.0` ajoute QHSE → Produits Chimiques pour les cinq profils, les inventaires
GOURY/LANDEMER, les pictogrammes et le PDF BBTM avec annexes facultatives.
Les fichiers sont stockés dans Google Drive via le lanceur Windows **2.2.0**.
Appliquer `20260922093349_qhse_chemical_inventory.sql`, puis
`20260922095332_chemical_documents_google_drive.sql` avant le client (déjà appliquées).
Voir [Produits Chimiques](./chemical-inventory.md).

Version `3.48.0` ajoute le répertoire partagé « Liens utiles », ses catégories, les favicons et les 15 liens initiaux.
Appliquer `20260921194845_useful_links.sql` avant le client. Les cinq profils sont contrôlés par la matrice
Administration ; seuls Administration et Direction gèrent les liens. Voir [la recette et les droits](./useful-links.md).

Version `3.46.0` corrige les libellés des projets DPR pour les profils terrain et leur permet de consulter toute la flotte publiée, avec le navire affecté sélectionné par défaut. Appliquer la migration `20260921121717_dpr_project_labels_and_planning_fleet_read.sql` avant le client. Voir [DPR et Planning terrain](./dpr-project-labels-planning-fleet.md).

Version `3.45.0` applique la proposition 2 aux notes de frais : sections repliables, contrôles tactiles et total/action d'émission fixes sur mobile. Le bouton **Mes véhicules** ouvre le carnet personnel et permet de choisir un véhicule par défaut, repris dans les nouvelles notes kilométriques. La migration `20260921084003_expense_default_vehicle.sql` a été appliquée avant le frontend ; la préférence reste isolée par compte et société et les notes émises sont inchangées. Voir [expense-notes.md](./expense-notes.md).

Version `3.44.1` limite les listes d'émetteurs NDF aux personnes en poste selon les dates RH du jour à Paris. Appliquer `20260921081145_expense_current_issuers.sql` avant le frontend. Les anciennes notes restent consultables et recherchables. Voir [expense-notes.md](./expense-notes.md).

Version `3.44.0` compacte les fenêtres Dépense et Indemnités kilométriques et ajoute le carnet personnel de véhicules. La migration `20260917134330_expense_personal_vehicles.sql` a été appliquée avant le frontend. Le carnet est isolé par compte et société ; les notes émises gardent leurs informations historiques. Voir [expense-notes.md](./expense-notes.md).

Version `3.42.1` permet de choisir directement l’émetteur dans le pied du courrier parmi les profils Administration et Direction autorisés. Les brouillons sont enregistrés avant transfert, les corrections des relecteurs restent des propositions et la signature précédente est retirée. L’archive du lanceur corrige CS0016 en compilant un nouvel exécutable avant de mettre à jour le protocole, sans interrompre la version en cours. Aucune migration ni modification des droits n’est nécessaire.

Version `3.42.0` ajoute la relecture collaborative des courriers disciplinaires, les notifications privées, le changement d’émetteur, la validation et les courriers successifs d’un même dossier. La liste des collaborateurs contient uniquement ceux ayant un dossier. Le logo fourni remplace l’identité applicative. Les migrations `20260915125415_disciplinary_collaboration.sql` et `20260915130254_disciplinary_validated_letters.sql` précèdent le client et sont appliquées au projet lié. Voir [le fonctionnement détaillé](./disciplinary-sanctions.md). Le lanceur Windows 2.0.0 reste commun à tous les modules.

Version `3.41.0` centralise le lanceur Windows et la racine Google Drive dans Administration. Procédures et Sanctions Disciplinaires utilisent le même protocole ; les dossiers des collaborateurs sont créés automatiquement. Appliquer `20260915115648_desktop_drive_scope.sql` (déjà appliquée au projet lié), puis mettre à jour une fois le lanceur Windows avec l’archive fournie. Voir [la configuration commune](./shared-windows-drive-launcher.md).

Version `3.40.0` ajoute **Ressources Humaines → Sanctions Disciplinaires** pour Administration et Direction :
modèles Word BBTM modifiables, rappels juridiques et classement dans un dossier Google Drive confidentiel.
La migration `20260915085025_disciplinary_sanctions.sql` a été appliquée avant le client.
Voir [disciplinary-sanctions.md](./disciplinary-sanctions.md) pour les réglages de poste et les contrôles d’accès.

Les acceptations et refus de congés sont notifiés à l'émetteur dans la cloche.
La migration `20260910182329_planning_leave_decision_notifications.sql` précède le
client et est appliquée à SeaPilot. Voir
[planning-leave-decision-notifications.md](./planning-leave-decision-notifications.md).

« Demander des congés » ouvre un formulaire dédié avec le profil connecté présélectionné.
Indisponibilité est remplacée par Congés dans les demandes, et les libellés Vacance(s)
du Planning deviennent Congés. Appliquer la migration
`20260910132240_normalize_planning_unavailability_to_leave.sql` avant le client
(déjà appliquée à SeaPilot le 10 septembre). Voir
[planning-leave-request.md](./planning-leave-request.md).

Le centre « Absences et conflits » s'ouvre dans une modale centrée avec des boutons
contrastés et adaptés au mobile. Aucune migration n'est requise. Voir
[planning-absence-modal.md](./planning-absence-modal.md).

Version `3.39.6` permet à un Marin de saisir et signer ses heures sans capitaine pour la journée,
y compris sans affectation Planning. L'approbation revient alors à un Administrateur, à la Direction
ou à l'Armement de la même société. Appliquer
`supabase/migrations/20260908211213_working_time_management_approval_fallback.sql` avant le client.
Voir [working-time-management-fallback-v3-39-6.md](./working-time-management-fallback-v3-39-6.md).

Version `3.39.5` limite les échéances de l'accueil aux 90 prochains jours inclus, même si le statut importé
du document est « manquant », « à valider » ou périmé. Les alertes échues ou sans date restent visibles.
Les lignes rouges et orange sont davantage contrastées, y compris au survol. Aucune migration n'est requise.
Voir [home-deadline-horizon-v3-39-5.md](./home-deadline-horizon-v3-39-5.md).

Version `3.39.4` accélère le Planning : historique non bloquant, périodes complètes revalidées par le serveur,
enregistrement groupé des jours et rendu des lignes isolé. Les workflows et les périmètres Marin/Capitaine sont
conservés. La migration `supabase/migrations/20260908103600_optimize_planning_reads_and_batch_days.sql` doit
précéder le déploiement du client. Voir [planning-performance-v3-39-4.md](./planning-performance-v3-39-4.md).

Version `3.39.3` sécurise la génération des offres commerciales enrichies sur les postes qui ne disposent pas de
la police Microsoft Aptos. Aptos reste privilégiée lorsqu'elle est disponible ; sinon le PDF utilise une pile de
polices système sans interrompre l'émission. Aucune migration Supabase n'est requise. Voir
[project-offer-font-fallback-v3-39-3.md](./project-offer-font-fallback-v3-39-3.md).

Version `3.39.1` rétablit le chargement de l’historique Planning en ajoutant un index chronologique global sur
`planning_change_log`. La migration ne modifie ni les données ni les politiques RLS. Appliquer
`supabase/migrations/20260907200347_optimize_planning_history_read.sql` avant la recette du module. Voir
[planning-history-performance-v3-39-1.md](./planning-history-performance-v3-39-1.md).

Version `3.39.0` enrichit l’offre commerciale du module Projet : trois descriptions Aptos, choix entre conditions
détaillées et description libre avec annexes, et modèle anglais des libellés PDF. Appliquer
`supabase/migrations/20260907062022_project_offer_rich_conditions.sql` avant le client. Voir
[project-commercial-offer-v3-39-0.md](./project-commercial-offer-v3-39-0.md).

Version `3.22.1` distingue la limite d'envoi Supabase des autres erreurs d'invitation. Lorsque le quota du SMTP
intégré est atteint, l'administrateur peut copier un lien personnel à usage unique au lieu de perdre la saisie.
Voir [user-invitations-v3-22-1.md](./user-invitations-v3-22-1.md).

Version `3.22.0` transforme `Navires` en référentiel d’actifs structuré : import idempotent des 14 lignes de la
source `BBTM - Flotte`, catégories Navires/Bureaux/Quais, fiche détaillée, photo privée, décision d’effectif propre
à chaque navire et brochure PDF BBTM générée à la demande. Le contrôle des décisions d’effectif dans le Planning
est désactivé par un commutateur serveur. Appliquer
`supabase/migrations/20260820070225_restructure_fleet_assets_and_decouple_planning.sql` avant le client. Voir
[fleet-assets-v3-22-0.md](./fleet-assets-v3-22-0.md).

Version `3.12.10` affiche toute la frise journalière sur les panneaux étroits et permet d’ajouter plusieurs périodes
par clic-glissé avant un enregistrement atomique unique. Aucune migration Supabase n’est requise. Voir
[working-time-v3-12-10-multi-period-entry.md](./working-time-v3-12-10-multi-period-entry.md).

Version `3.12.9` répare l’association des comptes aux fiches RH par correspondance d’e-mail unique, accepte les
deux casses du type MIME XLSM émises par Windows et permet de lancer le contrôle serveur malgré des écarts de
totaux. La validation reste interdite tant que ces écarts ne sont pas corrigés ou exclus. Appliquer
`supabase/migrations/20260806222704_link_profiles_and_unlock_working_time_import.sql` avant le client. Voir
[working-time-v3-12-9-import-fixes.md](./working-time-v3-12-9-import-fixes.md).

Version `3.12.8` ajoute l'assistant d'import annuel XLSM du module Temps de Travail et complète la recette des
fenêtres glissantes, des autorisations, des signatures et du PDF. Appliquer
`supabase/migrations/20260804224824_working_time_excel_import.sql` avant le client. Voir
[working-time-v3-12-8-excel-import-tests.md](./working-time-v3-12-8-excel-import-tests.md).

Version `3.11.0` ajoute les états quotidiens « Arrêt Maladie » et « Accident du Travail » dans l’éditeur de cases
du Planning. Les deux états sont persistés par les RPC unitaires et groupés et disposent de couleurs dédiées dans
la grille. Appliquer `supabase/migrations/20260801185157_planning_health_statuses.sql` avant le client. Voir
[planning-health-statuses-v3-11-0.md](./planning-health-statuses-v3-11-0.md).

Version `3.10.0` applique le périmètre du profil Capitaine : RH limitée à sa bordée en lecture seule, Planning limité
aux demandes de congés et à la génération de crew lists, et DPR limités aux navires auxquels il est affecté avec
saisie, modification, validation et téléchargement. Le diagnostic DPR reste réservé aux administrateurs. Appliquer
`supabase/migrations/20260801175252_captain_profile_permissions.sql` avant le client. Voir
[captain-profile-v3-10-0.md](./captain-profile-v3-10-0.md).

Version `3.9.0` ajoute le périmètre personnel du profil Marin : fiche RH individuelle, Planning en lecture seule avec demandes personnelles, et DPR réservés aux seconds capitaines auteurs sans téléchargement. Voir [marin-profile-v3-9-0.md](./marin-profile-v3-9-0.md).

Version `3.8.0` ajoute un sélecteur global de profil réservé aux administrateurs. Il permet de simuler les vues
Admin, Direction, Armement, Capitaine et Marin sans modifier les rôles enregistrés ni les autorisations réelles du
compte. La recette est décrite dans `docs/deployment/admin-profile-views-v3-8-0.md`.

Version `3.7.9` assiste la saisie des DPR à partir du Planning daté, limite les personnes proposées aux effectifs en
poste, ajoute `Off-Hire` et simplifie le PDF en retirant « Contact Radio ». Appliquer
`supabase/migrations/20260801142931_dpr_planning_prefill_off_hire.sql` avant le client. La recette et le retour
arrière sont décrits dans `docs/deployment/dpr-planning-prefill-v3-7-9.md`.

Version `3.7.8` aligne le menu DPR sur le ruban du Planning, y intègre `Saisir un DPR` et reproduit le gabarit
Power BI de la pièce `GOURY - DPR - Janvier 2026.pdf`. Les PDF restent générés strictement à la demande et ne sont
jamais persistés. La recette est décrite dans `docs/deployment/dpr-report-template-v3-7-8.md`.

Version `3.7.7` remplace la persistance des PDF DPR par une génération strictement à la demande. Avant de
déployer le client, supprimer les objets du bucket `dpr-pdfs` avec l'API Storage, puis appliquer
`supabase/migrations/20260801121733_dpr_on_demand_pdfs.sql`. La migration supprime les anciennes métadonnées,
puis installe un garde-fou SQL qui rejette toute nouvelle persistance de PDF DPR. Le protocole complet
est décrit dans `docs/deployment/dpr-on-demand-pdf-v3-7-7.md`.

## Application shell and navigation permissions

SeaPilot displays its semantic application version in the sidebar. The source version is kept in
`src/config/appVersion.ts` and follows the dashboard convention: major for incompatible or structural changes,
minor for compatible features, and patch for fixes, performance, stability, or security work.

Apply `supabase/migrations/202607100001_role_module_permissions.sql` before deploying this shell version. The
`role_module_permissions` table is the source of truth for menu visibility and direct-route access. Authenticated
users can read the matrix; only administrators can change it from the Administration module.

Apply `supabase/migrations/202607100002_navigation_structure.sql` for version `1.1.0`. It adds the role defaults
required by the approved navigation structure: QHSE, Operations, Purchasing, Planning, Human Resources,
Maintenance, and Lifting. The hierarchy and labels live in `src/features/permissions/moduleAccess.ts`; the
administrator matrix continues to decide which of those items each role can see.

Apply `supabase/migrations/202607130003_planning_publication_workflow.sql` before deploying version `1.6.0`.
The Planning client requires `planning_publications` during its initial parallel load. The migration adds the
publication/version tables, the authenticated transition RPC, server-side period locks and transactional audit
triggers. Deploying the client first would make the Planning route fail to load until the migration is applied.

Apply `supabase/migrations/202607130004_planning_p01_foundations.sql` before deploying version `1.6.1`.
The migration repairs the existing inconsistent Planning day with a transactional audit entry, validates the
day/date invariant, adds the missing foreign-key indexes, and optimizes Planning RLS evaluation without changing
its role scopes. It is data-preserving and idempotent; its rollback procedure is documented in the migration and
in `docs/PLANNING_ARCHITECTURE.md`.

Apply `supabase/migrations/202607130005_planning_p02_event_views.sql` before deploying version `1.7.0`.
The Planning P0.2 client selects typed fleet events and assignment confirmation states during its initial load. The
migration extends the existing project and assignment tables without creating a competing event table, preserves
historical rows with safe defaults, adds filter indexes, and recreates the authenticated assignment overview RPC.

Apply `supabase/migrations/202607130006_planning_p03_assignments_handovers.sql` before deploying version `1.8.0`.
The P0.3 client requires UTC assignment timestamps, handover/position tables, derogations, the transactional
handover RPC and the extended assignment overview. The migration backfills existing dates without deleting rows,
adds indexed foreign keys and RLS, and documents the rollback sequence. It was applied and linted before the client
deployment.

Apply `supabase/migrations/202607130007_planning_p04_governance_v1.sql` before deploying version `1.9.0`.
The P0.4 client loads workflow authors, immutable version metadata and semantic history. The migration backfills all
existing data into BBTM before enforcing company scope, adds action/vessel permissions, fixes the P0.3 publication
audit constraint, and recreates publication/handover RPCs with company-aware authorization. The full procedure and
rollback strategy are in `docs/deployment/planning-p0-v1.md`.
Apply `supabase/migrations/202607130008_planning_p04_audit_backfill_cleanup.sql` immediately afterwards. It removes
only anonymous audit entries whose snapshots differ solely by the technical `company_id` backfill.

Apply `supabase/migrations/202607130009_planning_p11_rotations_templates_manning.sql`, then
`202607130010_planning_p11_rotation_lint_cleanup.sql`, before deploying version `2.0.0`. The P1.1 panel reads five
new company-scoped tables and calls transactional RPCs for rotations, templates
and manning matrices. The migration preserves P0 rows, generates operational rotation periods in the existing
`planning_assignments` table, is safe to replay, and documents its export-first rollback. The detailed sequence is
in `docs/deployment/planning-p1-1.md`.

Apply `supabase/migrations/202607140001_planning_p12_absences_conflict_center.sql` before deploying version `2.1.0`.
P1.2 adds company-scoped absence requests, persistent conflict treatment and its audit trail without changing P0
assignments or P1.1 matrices. All writes use authorized RPCs; authenticated clients retain select-only table access.
The replacement search remains advisory and prepares the existing provisional assignment form only after a manual
choice. The detailed migration, RLS checks, smoke recipe and export-first rollback are in
`docs/deployment/planning-p1-2.md`.

Apply `supabase/migrations/202607140002_planning_p13_work_rest_notifications_exports.sql` before deploying
version `2.2.0`. P1.3 adds nullable detailed rest metrics, administrator-owned work/rest policies, recipient-specific
notifications and audited operational dependencies. It does not seed regulatory thresholds or rewrite existing
Planning rows. The client also adds the dashboard and lazy Excel/PDF/ICS exports. The complete V2 sequence,
permission checks, smoke tests and export-first rollback are in `docs/deployment/planning-p1-3-v2.md`.

Apply `supabase/migrations/202607140003_planning_p21_maritime_assistant.sql` before deploying version `2.3.0`.
P2.1 adds the administrator/office pilot allowlist and an immutable human decision journal. The assistant is
advisory only and the client bundle keeps it disabled unless `VITE_PLANNING_ASSISTANT_ENABLED=true`. Enable the
flag only after the migration and pilot assignments are verified. The complete rollout and rollback sequence is in
`docs/deployment/planning-p2-1.md`.

Version `3.0.0` adds the P2.2 descriptive projections and local what-if scenarios without a database migration.
Deploy it only after the same 36 migrations are aligned. Keep `VITE_PLANNING_PREDICTIONS_ENABLED=false` until the
P2.1 pilot access, data-quality gates and V3 browser recipe are approved. P2.2 performs no Supabase mutation and
does not enable statistical forecasts or external integrations when their data prerequisites are missing. The full
rollout and rollback sequence is in `docs/deployment/planning-p2-2-v3.md`.

Version `3.0.1` corrects rotation-save feedback without a database migration. A successful transactional save is
now distinguished from a later display refresh failure, preventing duplicate retries. Rotation overlaps, invalid
inputs and essential assignment controls also receive actionable messages. Deploy it over `3.0.0` with the same
36 aligned migrations and environment variables.

Apply `supabase/migrations/202607140004_planning_fleet_daily_locations.sql` before deploying version `3.1.0`.
The simplified Fleet cockpit reuses `planning_days` for one company-scoped daily vessel location, protected by the
existing `edit_event` action, RLS and publication locks. The client then enables direct provisional assignment by
dragging an unassigned sailor onto a vessel/day, removes the redundant Navire/Marin perspectives and keeps a
horizontal scrollbar on every time scale. The rollout and export-first rollback are documented in
`docs/deployment/planning-v3-1-ui.md`.

Version `3.1.1` adds no migration. It keeps only vessels with visible crew in Fleet, restores the expandable
vessel → watch group → sailor hierarchy, renames the primary project action, and exposes the content of the
publication `Actions` menu. Deploy it after `3.1.0` with the same 37 aligned migrations.

Version `3.4.0` redesigns the role-aware application sidebar without a database migration. It keeps the existing
BBTM logo and permission matrix, adds color-coded section cards, a dark submenu surface, a blue active state and a
pinned version/collapse footer. The responsive and rollback checks are documented in
`docs/deployment/sidebar-v3-4-ui.md`.

Apply `supabase/migrations/202607150004_user_invitation_workflow.sql`, then
`supabase/migrations/202607150005_user_invitation_lint_cleanup.sql`, and deploy the
`admin-invite-user` Edge Function before version `3.5.0`. Administrators can then invite an account, assign its
company roles and optionally link it to an existing sailor. Public signup remains disabled. Activation and password
recovery return to `/auth/update-password`; the full rollout, SMTP warning, permission checks and rollback procedure
are documented in `docs/deployment/user-invitations-v3-5.md`.

## Current Production Target

The active public URL is:

```text
https://sea-pilot-ten.vercel.app
```

The previous custom domain `app.bbtm.fr` is no longer the deployment target. It was removed from the Vercel project on 2026-07-02.

`www.bbtm.fr` remains the existing public website and is not changed by the SeaPilot deployment.

## Vercel Project

- Repository: `BBTM-Christophe-GIT/SeaPilot`
- Vercel team: `BBTM` / `bbtm-app`
- Vercel project: `sea-pilot`
- Project id: `prj_2t0n3Kr8g3cclLWi5TawCAmDHnjj`
- Production alias: `https://sea-pilot-ten.vercel.app`
- Install command: automatic pnpm detection from `pnpm-lock.yaml`
- Build command: `pnpm build`
- Output directory: `dist`

The repository includes `vercel.json` so direct links like `/login` and `/modules/planning` are rewritten to `index.html`.

## Current Environment State

As of 2026-07-15:

- `VITE_APP_BASE_URL=https://sea-pilot-ten.vercel.app` is configured in Vercel for Production and Preview.
- `VITE_SUPABASE_URL` is configured in Vercel for Production.
- `VITE_SUPABASE_ANON_KEY` is configured in Vercel for Production.
- `VITE_SUPABASE_URL` is configured in Vercel for Preview.
- `VITE_SUPABASE_ANON_KEY` is configured in Vercel for Preview.
- `VITE_PLANNING_ASSISTANT_ENABLED` defaults to `false`; set it to `true` only for an approved pilot environment.
- `VITE_PLANNING_PREDICTIONS_ENABLED` defaults to `false`; set it to `true` only after the V3 data-quality and access review.
- Production opens the SeaPilot login page at `https://sea-pilot-ten.vercel.app/login`.
- The Supabase CLI version used for this deployment was `2.109.1`; future invocations must use the pnpm toolchain.
- The Supabase CLI is logged in to Supabase Cloud.
- The local project is linked to Supabase project `szlvyrrmvdvhzixilymh` (`SeaPilot`, `eu-west-3`).
- The v3.5 target contains 44 local migrations through `202607150005_user_invitation_lint_cleanup.sql`. Verify local/remote alignment with `supabase migration list --linked` before each deployment.
- `supabase db push --dry-run` reports the remote database is up to date.
- `supabase db lint --linked` reports no schema errors.
- Supabase Auth `site_url` is set to `https://sea-pilot-ten.vercel.app`.
- Supabase Auth redirect allow-list includes the production URL, current Vercel aliases, branch preview alias, and local dev URLs.
- Supabase public signup is disabled; users must be created or invited administratively.
- New accounts are invited from Administration through the `admin-invite-user` Edge Function; the browser never receives `service_role`.
- The first production admin user `christophe@bbtm.fr` exists in Supabase Auth, has a matching `public.profiles` row, and has the `admin` role in `public.user_roles`.
- Production login was validated with this admin user, including access to the private navigation and `/modules/planning`.

## Preview authentication policy

Vercel preview hosts matching `sea-pilot-*-bbtm-app.vercel.app` open SeaPilot directly without the production login form. They use a local, deterministic Planning dataset and a non-persistent Supabase client:

- project-level Vercel Authentication is disabled so anonymous preview links reach SeaPilot directly; production remains protected by the SeaPilot application login;
- no production session or authentication token is copied to preview code;
- no production table is read or written;
- supported demonstration interactions, including annual leave/RTT rights and Politique QHSE, update only the in-memory preview dataset and reset on page reload; unsupported save attempts return an explicit preview-only error;
- a `Préversion · données de démonstration` badge identifies this state;
- production and every unrelated hostname keep the normal Supabase authentication flow.

This mode is intended for visual review and safe interaction checks. It must not be used to validate production data, RLS results, or real persistence.

## Required Supabase Values

Create or open the production Supabase project, then copy these two public browser values from the Supabase project API settings when a new environment needs to be configured:

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Do not use the local Docker Supabase URL (`http://127.0.0.1:54321`) for Vercel production.

## Configure Vercel Environment Variables

Use Vercel Dashboard or the CLI. With the CLI:

```powershell
$env:SEAPILOT_SUPABASE_URL = "https://your-project-ref.supabase.co"
$env:SEAPILOT_SUPABASE_ANON_KEY = "your-supabase-anon-key"

$env:SEAPILOT_SUPABASE_URL | npx vercel env add VITE_SUPABASE_URL production --scope bbtm-app
$env:SEAPILOT_SUPABASE_ANON_KEY | npx vercel env add VITE_SUPABASE_ANON_KEY production --scope bbtm-app

$env:SEAPILOT_SUPABASE_URL | npx vercel env add VITE_SUPABASE_URL preview --scope bbtm-app
$env:SEAPILOT_SUPABASE_ANON_KEY | npx vercel env add VITE_SUPABASE_ANON_KEY preview --scope bbtm-app

npx vercel deploy --prod --yes --scope bbtm-app
```

After each env var change, redeploy because Vite reads `VITE_*` variables at build time.

Production and Preview already have these three Vite variables configured. The commands above are kept for reconfiguration.

## Supabase Auth URL Settings

Supabase Auth URL settings are currently configured as:

- Site URL: `https://sea-pilot-ten.vercel.app`
- Redirect URLs:
  - `https://sea-pilot-ten.vercel.app`
  - `https://sea-pilot-ten.vercel.app/**`
  - `https://sea-pilot-bbtm-app.vercel.app`
  - `https://sea-pilot-bbtm-app.vercel.app/**`
  - `https://sea-pilot-christophe-5647-bbtm-app.vercel.app`
  - `https://sea-pilot-christophe-5647-bbtm-app.vercel.app/**`
  - `https://sea-pilot-git-codex-seapilot-foundation-bbtm-app.vercel.app`
  - `https://sea-pilot-git-codex-seapilot-foundation-bbtm-app.vercel.app/**`
  - `http://localhost:5173`
  - `http://localhost:5173/**`
  - `http://127.0.0.1:5173`
  - `http://127.0.0.1:5173/**`
- Public signup: disabled.

## Supabase Production Migrations

The current production project is already linked and migrated. For a fresh workstation or a future project, authenticate the CLI and link the project:

```powershell
supabase login --token "<supabase-access-token>"
supabase link --project-ref <production-project-ref>
supabase db push
```

In a non-interactive terminal, `supabase login` requires `--token` or the `SUPABASE_ACCESS_TOKEN` environment variable:

```powershell
$env:SUPABASE_ACCESS_TOKEN = "<supabase-access-token>"
supabase projects list
supabase link --project-ref <production-project-ref>
supabase db push
```

Alternative, if the production Postgres connection string is available:

```powershell
supabase db push --db-url "<production-postgres-connection-string>"
```

Then create the first admin user in Supabase Auth and assign roles in `public.user_roles`.

The current first admin user has already been created for `christophe@bbtm.fr`. Do not store passwords in this repository or in deployment notes.

## First Production Smoke Check

After creating the first admin user:

1. Open `https://sea-pilot-ten.vercel.app`.
2. Confirm unauthenticated users are redirected to `/login`.
3. Sign in with a Supabase test user that has at least one role in `public.user_roles`.
4. Confirm the private SeaPilot navigation appears.
5. Open a protected module route, for example `/modules/planning`, and confirm it renders after authentication.
6. Confirm `www.bbtm.fr` still serves the public website independently.
