# QHSE · Evènements QHSE

Choisissez un navire ou un site. Cliquez sur le lieu de l’évènement dans la vue 3D, puis choisissez **Accident**, **Presque accident** ou **Situation dangereuse**. Saisissez l’intitulé, la date et l’heure de Paris et les faits observés. Précisez le lieu si nécessaire. Le registre affiche les déclarations du site par date décroissante et permet de les filtrer par type. Ces déclarations sont consultables sans étape de validation. Les droits de consultation et de saisie suivent les affectations du registre des permis et le périmètre de l’entreprise.

## Suivi des déclarations · 3.170.0

Appliquer `20261225200004_qhse_event_followup.sql` après `20261221084000_qhse_events_plans.sql` et avant de publier le client. Les anciennes déclarations démarrent au statut **Non traité**. Le registre conserve les déclarations soldées et leur historique. Seules les déclarations non soldées apparaissent sur la carte de **SeaPilot - beta**. Un clic droit sur le navire ouvre le menu de saisie avec le lieu sélectionné.

Dans la fiche, choisir **Commentaire**, **Action corrective**, **Photo ou vidéo** ou **Preuve de traitement**. La date et l’auteur de chaque entrée sont enregistrés par le serveur. Seul un commentaire d’Administration, Direction ou Armement déclenche le statut **En cours**. Ces profils et le capitaine affecté au navire peuvent choisir **Solder**, puis confirmer. Les justificatifs restent facultatifs. Après clôture, la fiche et ses pièces restent disponibles en lecture seule.

Les contrôles de périmètre restent ceux du registre des permis. Les RPC `qhse_event_followup` et `append_qhse_event_update` s’appuient sur le navire, la société active et l’affectation en cours. Les commentaires, actions et preuves sont conservés dans `qhse_event_updates`. Le serveur verrouille la déclaration pendant chaque écriture. Les fichiers restent dans le compartiment privé `qhse-event-files` avec une limite de 50 Mo par fichier. Les photos et vidéos acceptées sont JPEG, PNG, WebP, HEIC, HEIF, MP4, MOV et WebM. Pour les preuves, PDF, DOCX, XLSX et TXT sont aussi acceptés. En cas d’échec de transfert à la création, la déclaration reste enregistrée et les fichiers manquants peuvent être ajoutés depuis le suivi.

Appliquer également `20261225200849_qhse_event_file_gateway.sql` pour la compatibilité avec la passerelle documentaire. Vérifier les droits et l’isolation avec `supabase/tests/qhse_work_permits_test.sql` et `supabase/tests/hr_document_captain_upload_test.sql`, puis le parcours de consultation, de commentaire, de preuve et de clôture avec `pnpm test src/features/home/vessels/incidents src/features/workPermits`.

## Localiser un évènement

Les maquettes de Goury, Suroît et Landemer utilisent les géométries des fichiers de permis fournis. Le Rozel reprend le plan de sécurité 6103-1600 F, le plan général 6103-0000 F et le dossier de stabilité v4. L’Île de France reprend le plan d’ensemble 105 A du remorqueur de 22 m. Le quai du Havre est reconstitué à partir du visuel en perspective, avec des dimensions estimées. Il s’agit de vues de repérage. Les formes des apparaux, les aménagements et certaines hauteurs sont schématiques. Les plans de sécurité en vigueur à bord restent la référence.

Sélectionnez un pont pour afficher sa coupe 3D. Faites pivoter la vue à la souris ou au toucher. Cliquez sur la maquette pour placer le repère avant d’ouvrir la fiche ou directement dans celle-ci. Pour déplacer le repère, cliquez sur le nouvel emplacement dans la fiche. Au clavier, placez le focus sur la maquette, déplacez la cible avec les flèches et validez avec Entrée. Maintenez Maj pour un déplacement plus fin. Les coordonnées restent indépendantes du zoom. Si le navire ne dispose pas de maquette ou que WebGL est indisponible, indiquez le lieu dans la fiche.

### Repères de sécurité des maquettes · 3.169.8

Les catalogues dans `src/features/workPermits/models` restent utilisables sans charger Three.js. Chaque extincteur a un nom, un type, un pont et des coordonnées locales en mètres (x vers l’avant, y vertical, z vers tribord). Les repères ne renseignent ni la date de contrôle ni l’état opérationnel. Le relevé des traits de renvoi permet de situer les appareils par pont, local et bord. La hauteur, l’écartement des équipements groupés et le recul par rapport aux parois sont schématiques.

| Maquette | Documents recoupés | Périmètre et réserves |
| --- | --- | --- |
| GOURY | Plan COPREXMA 568-10-06 B, septembre 2018, copie non contrôlée. Manuel URG 02-C, p. 13 et 21. | 11 extincteurs dont 2 en timonerie, 4 sur le pont principal et 5 en machine. 2 bouées à lampe sur le pont supérieur et 4 sur le gaillard, dans la coupe de la passerelle. Vérifier à bord l’emplacement de la pharmacie, conservée en coursive principale selon la légende. |
| SUROIT | Plans Damen de la construction 518503, sécurité 518503-570-001 B et ensemble. Manuel URG 09-4-C, p. 12 et 18. Visite du 23/09/2026. | 6 extincteurs localisés, dont 2 en machine. Le certificat recense 8 appareils. Un poudre de 6 kg et un CO₂ de 2 kg supplémentaires en atelier restent sans position précise. La légende de la maquette signale cet écart. Les recharges sont distinctes des appareils. Les plans situent les 2 radeaux sur le pont principal et la bouée arrière au palier de timonerie. Le manuel indique d’autres ponts. Faire confirmer ces emplacements sur le plan à jour du bord. |
| LANDEMER | Plan Damen 6105-570-00-001 B du 20/05/2026 et plan général 6105-000-00-001 rév. 1. | 7 extincteurs dont 2 en timonerie. Le CO₂ tribord est dégagé du meuble. La bouée à ligne est à bâbord et celle à lampe à tribord. Les deux anneaux restent visibles en coupe. |
| LE ROZEL | Plan de sécurité 6103-1600 F du 30/05/2022, plan général 6103-0000 F, manuel de sécurité et visite du 10/12/2026. | 7 extincteurs. Les deux appareils de la timonerie et la couverture incendie partagent un renvoi tribord. Les deux bouées à ligne bâbord sont identifiables séparément de la bouée à lampe tribord. Les libellés des 9 l suivent le plan. Le certificat les désigne A3FA et ne précise pas les fixations. |
| ÎLE DE FRANCE et quai du Havre | Plan d’ensemble Socarenam 105 A et plan de sécurité annoté des expertises de 2016 et 2018. | Les neuf extincteurs du plan historique sont distincts des fiches du registre. Leur position actuelle reste à vérifier à bord. Le visuel du quai situe un extincteur sur le poteau près du bungalow, sans cote de pose. |

Une évolution des repères 3D ne déplace aucun point d’évènement, permis ou polygone déjà enregistré. Les signatures et les droits restent inchangés. Aucune migration ni configuration supplémentaire. Avant d’ajouter des positions, contrôler le plan en vigueur et les localisations à bord. Vérifier la sélection des équipements par pont avec `pnpm test src/features/workPermits`.

### Liaison avec le registre LSA · 3.169.9

Depuis le registre, choisir **Voir en 3D** sur la fiche ou **Repères 3D** dans l’inventaire. La vue ouvre la coupe concernée. La liste des emplacements permet de parcourir les différents rangements, ou les sept extincteurs couverts par la fiche collective du ROZEL. Le bouton **Voir la fiche** revient aux détails. Sans WebGL, le libellé et la portée du rapprochement restent consultables.

Depuis Évènements QHSE, sélectionner un objet de la maquette puis **Rechercher ce repère dans le registre LSA**. Le lien transporte le navire, la coupe, le libellé public de l’objet 3D et les coordonnées du clic sur le modèle. Il n’embarque ni note, ni identité, ni numéro de série. Il est proposé si le module LSA est visible. Le registre ne consulte que les navires et fiches retournés par les droits LSA existants. Sur une même surface, la sélection privilégie le point manuel le plus proche à moins de 35 cm dans la maquette, puis l’objet du plan. Ce rayon facilite la sélection. Il ne représente pas une précision de pose à bord.

Les rapprochements de `src/features/lsa/lsaLocations.ts` sont recalculés à chaque chargement de l’inventaire. Ils ne modifient ni fiches, ni numérotation, ni historiques. Une note inconnue ou en contradiction avec la désignation suspend le rapprochement. Les fiches sans preuve restent dans l’inventaire. Les repères ont trois niveaux de précision.

- **Équipement**. Une seule fiche concorde avec le matériel et le local. Les doublons sont écartés. Le point suit le volume de la maquette après le positionnement des supports.
- **Zone**. Seul le local est documenté. Le point indique une zone et ne crée aucun matériel dans la scène.
- **Groupe**. Un rangement commun, plusieurs emplacements possibles ou une fiche collective sont indiqués. Aucun numéro de série n’est attribué à une fixation sur la base de son ordre d’enregistrement.

Les sources comprennent les plans cités plus haut, les manuels de sécurité (GOURY p. 23–24, LANDEMER p. 22–23, SUROIT p. 20–21 et LE ROZEL, chapitres sur les équipements de secours) et les indications explicites des fiches accessibles. Les différences de dotation et de localisation nécessitent une vérification à bord. Les manuels situent notamment des feux à main et fumigènes dans les radeaux, tandis que certains plans signalent aussi un rangement en passerelle.

Sur LANDEMER, le plan est conservé à sept extincteurs. Pour les deux poudres de 6 kg dont les mentions cuisine et machine ne correspondent pas aux fixations du plan, le registre n’indique que le local déclaré. Sur LE ROZEL, le transpondeur SART, les radios et la boîte de fusées de la passerelle suivent les renvois du plan 6103-1600 F. Sur GOURY, les cabines non identifiables sans ambiguïté restent à préciser. Les repères LSA n’attestent jamais de l’état opérationnel.

Vérifier avec `pnpm test src/features/lsa src/features/workPermits`. Le test de géométrie reconstruit les volumes réels, textures simulées. Les comptes de test Marin et Capitaine utilisent des contextes séparés. Aucune migration LSA ni nouvelle permission.

### Positionnement manuel LSA · 3.169.10

Appliquer la migration `20261225083955_lsa_plan_positions.sql` avec cette version. Le champ `plan_positions` de la fiche LSA est vide par défaut. Les anciens repères déduits des plans restent disponibles. La consultation passe par les règles de lecture existantes du registre.

1. Avec le profil **Administrateur**, choisir le navire dans le registre LSA. Utiliser **Placer en 3D** pour une fiche sans position, ou **Voir en 3D** puis **Déplacer le repère**. Pour la fiche collective des extincteurs du ROZEL, choisir d’abord l’appareil à déplacer.
2. Choisir la coupe, puis toucher la surface. Les flèches déplacent la cible au clavier et Entrée sélectionne le point. Un glissement fait pivoter la vue. Contrôler le nouveau point et choisir **Enregistrer la position** ou **Annuler**.
3. Pour rétablir les indications du plan, choisir **Retirer la position manuelle** et confirmer. Une fiche sans correspondance revient alors dans les emplacements à préciser.

Le déplacement concerne le repère de la fiche, indépendamment des autres numéros de série. Les emplacements possibles d’un groupe restent disponibles après retrait de la position manuelle. Les sept appareils du ROZEL conservent des positions distinctes sur leur fiche collective. Le plan d’ensemble de l’Île de France permet le placement manuel sans déduction de dotation. Sans maquette ou sans WebGL, le registre reste consultable et la saisie graphique est indisponible.

La RPC `save_lsa_plan_position` vérifie le rôle admin dans la société active, le droit d’accès au navire, la version de la fiche, le pont et les bornes du point. En cas de conflit, recharger le registre pour relire la modification. Les géométries d’origine, les évènements, les permis, les zones signées, les échéances et les documents restent intacts. La position déclarée par l’administrateur ne vaut pas validation du plan de sécurité. En démonstration, les modifications sont temporaires.

La maquette GOURY utilise les limites des volumes et des portions de coque pour restreindre les calculs des supports et des intersections. Le test `gouryRaycast.test.ts` compare les faces et distances touchées à celles du moteur 3D sur la coque complète. Exécuter `pnpm test src/features/lsa src/features/workPermits` et la suite de profils sur une base isolée pour vérifier aussi le refus des autres profils.

### Maquettes et objets LSA · 3.169.11

Consulter le [dossier des neuf maquettes et des modèles LSA](./maquettes-lsa.md) pour les sources et les réserves. Les nouveaux modèles remplacent les symboles correspondants sur la maquette. La prévisualisation est accessible dans **Registre LSA → Modèles 3D**. Le mode administrateur permet de voir le volume à son futur emplacement avant l’enregistrement.

La migration `20261225100025_fleet_single_deck_plans.sql` complète les ponts autorisés par les deux fonctions privées et ajoute le stockage distinct des positions des coffrets G2 du LANDEMER. L’appliquer avant l’ouverture des quatre nouvelles maquettes en production. Les contrôles de profil et de version restent en vigueur.

## Permis de travaux

Cliquez sur le lieu des travaux sur la maquette du navire ou la vue 3D du Yard Le Havre. Choisissez **Nouveau permis** puis l’une des huit checklists. Pour délimiter une zone à bord, choisissez le pont, cliquez sur **Tracer une zone d’exclusion**, placez au moins trois sommets puis choisissez **Fermer la zone**. Un même permis peut concerner plusieurs zones sur des ponts différents. Enregistrez le permis pour conserver ces modifications.

À la création, la date correspond au jour courant à Paris. Renseignez l’heure de début et les contrôles d’ouverture. Le permis reste dans **En attente de signature** jusqu’à la validation par le capitaine effectivement affecté, depuis son compte et avec sa signature active enregistrée dans son dossier RH. Avant la première pause, toute modification du périmètre signé, y compris des zones d’exclusion, remet le permis en attente de signature. Dès la première pause, le périmètre est verrouillé pour conserver l’historique. Vous pouvez encore déplacer le repère 3D sur le pont signé et compléter la checklist de fermeture.

La **frise des permis ouverts** affiche les permis signés jusqu’à leur clôture, y compris ceux ouverts les jours précédents. Elle affiche les travaux en cours en vert et les travaux en pause en orange, avec un libellé pour chaque état. La durée de travail affichée déduit les pauses. À la clôture, le serveur enregistre l’heure de fin réelle et le permis rejoint les **Archives**, consultables en lecture seule.

Les profils opérationnels consultent et modifient les permis des navires et sites auxquels ils sont affectés. Administration et Direction disposent de la vue globale de leur entreprise. Le modèle **Stockage au chariot élévateur** reste signalé comme à valider, car le document fourni reprend des contrôles propres au levage à la grue.

## Déploiement et recette

Pour la version 3.155.0, appliquer `20261221083000_purchase_request_cancellation.sql` et `20261221084000_qhse_events_plans.sql` avant le client. Cette dernière ajoute le registre `qhse_events`, la hauteur des repères 3D et les ponts autorisés par navire. Les permis existants conservent leurs données historiques. Les anciens repères en plan du Goury sont projetés à titre indicatif sur leur pont, sans réécriture des coordonnées ni des signatures. Une vue de profil ne permet pas de retrouver la position transversale. L’interface affiche uniquement les vues 3D. Les données de démonstration sont en mémoire et disparaissent au rechargement complet.

La note **Évènements en mer** du 21 décembre 2026 (`3.155.0-qhse-events-at-sea`) présente la déclaration et le repérage sur la maquette à tous les profils. Les notes précédentes et leurs états de lecture sont conservés.

La migration initiale `20261105052516_qhse_work_permits.sql` crée le registre et contrôle côté serveur le périmètre de lecture et de modification, l’identité du capitaine signataire, les transitions et la conservation des archives.

- Vérifier les droits avec des fixtures distinctes pour Marin, Capitaine affecté, Capitaine hors périmètre, Administration et Direction. Tester le refus de signature en l’absence d’une signature RH active et l’isolation entre entreprises.
- Vérifier les coupes des cinq navires détaillés et le pont principal des quatre vues extérieures. Cliquer sur la maquette, ouvrir une déclaration puis déplacer le repère dans la fiche. Vérifier sa position après enregistrement et rechargement. Vérifier aussi la saisie textuelle sur les quatre nouvelles vues.
- Vérifier le parcours complet sur les vues 3D du GOURY et du Yard Le Havre, de la création à la clôture. Contrôler le déplacement du repère, les zones d’exclusion sur plusieurs ponts, la remise à signature d’un permis modifié, le décompte du temps de pause et l’archivage.
- Exécuter les tests ciblés et la compilation de production, puis vérifier que Vercel a déployé le commit livré.

## Ruban, checklists et suppression

Le ruban du module regroupe les commandes du registre et celles du permis sélectionné. Le bandeau illustré propose les unités actives accessibles pour la déclaration et les nouveaux permis. Les navires sont classés du plus long au plus court, puis viennent les quais. BBTM 2710, BR71, Écréhouel et Tamaris sont exclus du sélecteur même si leur fiche est active.

Le registre vérifie le statut dans `vessels` pour les seuls identifiants autorisés par `list_work_permit_locations_with_lengths`. Une unité comme Hirondelle de la Manche dispose d’une seule vignette. Les déclarations des fiches de même type et de même nom restent regroupées sur le plan. Les permis et leurs droits de signature restent associés à leur identifiant d’origine, y compris dans les archives.

Les checklists proposent les choix Oui, Non et Sans objet par question. Un clic sur le choix actif retire la réponse. Les catégories s’affichent sur une à trois colonnes selon l’espace disponible.

Seul le profil Administration de l’entreprise peut supprimer définitivement un permis après confirmation, y compris depuis les archives. Appliquer la migration `20261105072407_qhse_work_permit_admin_delete.sql` avant de déployer cette version. Elle contrôle les droits de suppression et expose la longueur des navires accessibles pour le classement.
