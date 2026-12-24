# Radar de pilotage des processus

L’accueil affiche par défaut le radar des processus accessibles au compte connecté. Ses titres, valeurs et points utilisent les mêmes seuils que les chips : rouge sous 40 %, ambre sous 75 %, vert à partir de 75 %, gris pour une valeur non notée. Le classement des priorités tient sur une seule colonne dont la hauteur suit le contenu, sans défilement interne. Un clic sur un processus affiche les composantes de son score sous forme de barres horizontales ; un second clic, ou « Vue globale », rétablit le radar. Les actions conservent l’échéance, le rendez-vous, le lieu et le lien vers le dossier correspondant. Les animations respectent la préférence de réduction des mouvements.

Le menu de périmètre sous le titre conserve « Périmètre compagnie » pour les comptes de bureau et propose les navires, bureaux et quais accessibles, avec leurs illustrations réduites de moitié. Les navires suivent l’ordre décroissant de longueur du référentiel partagé ; les quais et bureaux suivent. Le périmètre global inclut les éléments sans affectation ; les sous-périmètres RH utilisent les affectations courantes et ne dupliquent pas ces éléments dans toutes les unités.

L’option « Comparer les unités » affiche un axe par navire, bureau ou quai autorisé. Sa note globale est la moyenne à poids égaux de ses processus notés ; les processus non applicables sont exclus, tandis qu’une source indisponible suspend le total. La couverture est visible sur chaque chip. Un clic sur une unité ouvre son radar des processus, puis un clic sur un processus ouvre ses composantes en barres et ses actions. « Toutes les unités » remonte d’un niveau. Une valeur non applicable ou indisponible laisse une lacune : elle ne devient jamais une conformité nulle. La vue globale des comptes terrain reste limitée à leur périmètre autorisé.

Pour les comparaisons comportant au moins douze axes, les noms complets sont espacés dans deux colonnes latérales reliées à leurs axes. Le radar conserve son échelle et sa forme ; le canevas gagne en hauteur pour éviter les chevauchements, sans défilement horizontal.

## Chargement de l’accueil

Le chargement initial lit uniquement la synthèse globale et le catalogue des unités accessibles. Les affectations RH de compagnie et les calculs des unités sont différés jusqu’à leur sélection ou à la comparaison. Les projections RH ne chargent ni portraits, ni fichiers, ni données personnelles inutiles au score. Les lectures indépendantes démarrent en parallèle et les exercices utilisent un seul agrégat mensuel, plutôt qu’un rapport par personne et par navire.

Les sources sont réutilisées en mémoire pendant 30 secondes, avec huit contextes maximum par client. La clé distingue les rôles, la personne, les modules et la date ; une déconnexion ou un changement de compte invalide les données et rejette les lectures antérieures encore en cours. Actualiser, les changements d’actions RH et le renouvellement de session du même compte évincent les résultats sans interrompre les autres lecteurs de l’accueil. Aucun résultat métier n’est conservé en stockage persistant. Les changements de profil ou de droits masquent immédiatement l’ancien écran. La file des échéances déduplique aussi ses lectures d’entrée.

## Périmètre et accès

Les modules visibles du shell sont la source des autorisations de navigation. Sans cette liste, le composant recharge les permissions configurées et échoue sans afficher de données si elles sont indisponibles. Un module masqué ne déclenche aucune lecture métier pour le radar.

- Administration, Direction et Armement : données de compagnie que leurs RLS autorisent.
- Capitaine : collaborateurs de la bordée courante et processus des navires affectés, en plus des restrictions RH par fonction, section et type de document.
- Les entretiens d’un Capitaine sont limités aux participants des entretiens réellement accessibles par RLS. L’absence d’un entretien masqué ne crée pas une tâche ni une mauvaise note.
- Marin : dossier RH personnel et processus des navires affectés ; aucune lecture du module Entretiens par le radar.
- Sans affectation, les processus navires restent non notés. Un sous-ensemble RLS ne représente jamais la compagnie entière.
- Lors d’un changement de compte, de droits ou de client, les anciennes notes et identités sont masquées immédiatement, avant le prochain chargement.

Le registre médical est retiré des processus du radar et du calcul global. Le module et ses permissions restent disponibles dans leur navigation habituelle. Aucune consultation, identité de patient ou donnée clinique n’est lue pour le radar.

## Méthode de calcul

Les notes sont des indices de suivi de 0 à 100, pas des certifications réglementaires. Les poids et les nombres sont visibles dans le détail. Les critères sans obligation sont exclus et les poids restants sont normalisés. Une source indisponible suspend la note du processus ; une liste vide n’est pas assimilée à 100 %. Les axes non notés restent visibles dans la liste, sans être tracés à zéro.

| Processus | Calcul initial |
| --- | --- |
| RH | Conformité médicale 30 %, brevets/certificats 25 %, prise en charge des renouvellements et formations 20 %, entretiens de l’année 25 %. |
| Demandes d’achats | Demandes ouvertes et demandes clôturées créées dans l’année : clôturée/refusée 100, réception attendue 75, commandée 60, sans traitement ou livraison en retard 0. |
| Audits ISM internes | Campagnes annuelles par site 75 %, traitement des écarts 25 %. Une campagne absente vaut 0 ; un audit réservé vaut 50 ; réalisé vaut 100. Les profils équipage n’infèrent aucune campagne annuelle à partir de leurs seuls écarts accessibles. |
| Suivi des Certificats | Validité, échéances à 90 jours et planification des contrôles, détaillées dans l’interface. |
| SMS | Revues annuelles selon la date de diffusion et leur échéance. Armement et équipage utilisent la bibliothèque publiée. |
| Produits chimiques | Présence d’une FDS référencée 70 %, emplacement de stockage renseigné 30 %. La présence d’une pièce ne certifie pas son contenu. |
| LSA | Validité et présence des registres 80 %, traçabilité des dates 20 %, moyennes par navire. À jour 100, échéance à 30 jours 50, périmé ou registre absent 0. Un bureau ou quai sans obligation est non applicable. |
| Levage et remorques | Un axe pour **Accessoires de levage** et **Remorques**, à parts égales si les deux sont notés. Chaque contrôle vaut 100 à jour, 50 à 30 jours et 0 si échu ou non daté. Un registre de remorques absent vaut 0 sur un navire autorisé. Sans accessoire identifié, seule la note Remorques compte. |
| Pharmacie | Péremption 30 %, seuils de stock 30 %, données vérifiables (quantités et dates) 20 %, justificatifs de contrôle 20 %. Les formats de quantité inconnus restent à vérifier. |
| Exercices | Un incendie et un abandon par marin et par mois ; chaque autre exercice actif une fois par bimestre fixe (janvier–février, etc.), dès un jour de présence à bord. Population reconstituée quotidiennement depuis le Planning, bordées et remplacements inclus. La note compte les obligations closes remplies ; les périodes ouvertes restent à organiser. Le détail affiche les présents d’une date, les marins distincts du mois et les journées de présence. Les TBT sont un complément hors score. |

Pour les RH, le radar tient compte des rendez-vous à venir ou en cours dont la date de début tombe au plus tard le jour de l’échéance. Le lieu est facultatif pour les formations et les brevets ou certificats. Le dernier jour est inclus. Sans date de fin, le rendez-vous dure une journée. L’échéance du document reste indépendante et sa prolongation nécessite toujours un nouveau justificatif et une nouvelle validité dans RH.

## Rendez-vous de la fiche RH en 3.165.0

Déployer la migration `hr_appointment_date_range` avant le client. Elle ajoute `scheduled_end_on` à `hr_action_plans`, conserve les dates existantes et aligne le calcul SQL de `private.radar_hr_scores` sur celui du radar détaillé. La date de fin facultative exige une date de début antérieure ou égale. La réalisation reste distincte.

Les liens du radar avec `actions=1` ouvrent **Actions et rendez-vous** dans la fiche du marin. Cette section reprend la visibilité de **Documents**. Les nouveaux rendez-vous proposent Sophie HAMEL comme responsable modifiable. L’édition conserve le responsable enregistré. Chaque action peut recevoir une pièce jointe de 20 Mo maximum dans le compartiment privé `hr-action-attachments`. La lecture dépend des droits sur le rendez-vous et les pièces des entretiens annuels restent soumises à leurs restrictions propres.

Contrôler les droits et la prise en compte des périodes avec `supabase/tests/hr_action_planning_test.sql` et `supabase/tests/radar_hr_aggregates_test.sql`. En cas de retour à la version précédente, conserver les colonnes et les fichiers privés. L’ancien client ne présente que la date de début.

Un entretien est réalisé lorsqu’un compte rendu est validé par le manager ou archivé, ou lorsqu’une réalisation explicite est enregistrée. Une date d’échéance, un questionnaire remis et un créneau passé ne prouvent pas la réalisation. Un entretien planifié reçoit un crédit partiel de 50 %. Les rendez-vous existants restent gérés par le module Entretiens, sans duplication automatique.

## Livraison et vérification

Les migrations RH sont décrites dans [l’historique d’emploi](./hr-employment-periods-process-performance.md). Les tests du radar couvrent le cas 2026 d’un entretien réalisé et deux planifiés, les sources indisponibles, la pagination, les vrais profils de lecture et les permissions masquées. Les tests des registres couvrent les péremptions, seuils, brouillons de contrôle et l’absence de requête clinique.

Les vérifications visuelles utilisent uniquement une préversion administrateur pour le rendu ; les profils Marin/Capitaine sont validés par les fixtures de code et les tests RLS transactionnels, conformément aux instructions du projet.
