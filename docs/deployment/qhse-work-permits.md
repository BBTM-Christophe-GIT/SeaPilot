# QHSE · Evènements QHSE

Choisissez un navire ou un site, puis **Accident**, **Presque accident** ou **Situation dangereuse**. Saisissez l’intitulé, la date et l’heure de Paris, le lieu et les faits observés. Le repère est facultatif. Le registre affiche les déclarations du site par date décroissante et permet de les filtrer par type. Ces déclarations sont consultables sans étape de validation. Les droits de consultation et de saisie suivent les affectations du registre des permis et le périmètre de l’entreprise.

## Localiser un évènement

Les maquettes de Goury, Suroît et Landemer utilisent les géométries des fichiers de permis fournis. Le Rozel reprend le plan de sécurité 6103-1600 F, le plan général 6103-0000 F et le dossier de stabilité v4. L’Île de France reprend le plan d’ensemble 105 A du remorqueur de 22 m. Il s’agit de vues de repérage. Les formes des apparaux, les aménagements et certaines hauteurs sont schématiques. Les plans de sécurité en vigueur à bord restent la référence.

Sélectionnez un pont pour le voir en coupe. Faites pivoter la vue à la souris ou au toucher. Un clic sur la maquette ou un choix dans la liste des équipements place le repère dans la fiche. Pour un permis, choisissez le pont, tracez les sommets de la zone d’exclusion puis fermez le polygone. Les coordonnées restent indépendantes du zoom. Le mode 3D requiert WebGL. Sans WebGL, le lieu peut être saisi en texte.

Les catalogues dans `src/features/workPermits/models` sont réutilisables sans charger Three.js. Les fichiers `gourySafety.json` et `suroitSafety.json` reprennent respectivement 11 et 6 extincteurs des fichiers de statut. `landemerSafety.json` conserve les 7 du plan 3D fourni. `rozelSafety.ts` reprend les 7 du plan de sécurité avec une hauteur de pose estimée. Les champs indiquent nom, type, pont et coordonnées locales en mètres (x vers l’avant, y vertical, z vers tribord). Les repères ne renseignent pas la date de contrôle ni l’état opérationnel. Aucun inventaire n’est déduit du plan de l’Île de France.

## Permis de travaux

Choisissez **Nouveau permis** puis une des huit checklists. Les quatre plans du GOURY et la vue 3D épurée du Yard Le Havre sont disponibles. Sur un plan, vous pouvez placer, déplacer ou retirer le repère d’un permis et dessiner plusieurs zones d’exclusion, y compris sur des ponts différents.

À la création, la date correspond au jour courant à Paris. Renseignez l’heure de début et les contrôles d’ouverture. Le permis reste dans **En attente de signature** jusqu’à la validation par le capitaine effectivement affecté, depuis son compte et avec sa signature active enregistrée dans son dossier RH. Avant la première pause, toute modification du périmètre signé, y compris des zones d’exclusion, remet le permis en attente de signature. Dès la première pause, le périmètre est verrouillé pour conserver l’historique. Le repère peut toujours être déplacé sur son plan ou retiré, et la checklist de fermeture peut être complétée.

La **frise des permis ouverts** affiche les permis signés jusqu’à leur clôture, y compris ceux ouverts les jours précédents. Elle affiche les travaux en cours en vert et les travaux en pause en orange, avec un libellé pour chaque état. La durée de travail affichée déduit les pauses. À la clôture, le serveur enregistre l’heure de fin réelle et le permis rejoint les **Archives**, consultables en lecture seule.

Les profils opérationnels consultent et modifient les permis des navires et sites auxquels ils sont affectés. Administration et Direction disposent de la vue globale de leur entreprise. Le modèle **Stockage au chariot élévateur** reste signalé comme à valider, car le document fourni reprend des contrôles propres au levage à la grue.

## Déploiement et recette

Pour la version 3.155.0, appliquer `20261221083000_purchase_request_cancellation.sql` et `20261221084000_qhse_events_plans.sql` avant le client. Cette dernière ajoute le registre `qhse_events`, la hauteur des repères 3D et les ponts autorisés par navire. Les permis et les plans 2D existants sont conservés. Les données de démonstration sont en mémoire et disparaissent au rechargement complet.

La migration initiale `20261105052516_qhse_work_permits.sql` crée le registre et contrôle côté serveur le périmètre de lecture et de modification, l’identité du capitaine signataire, les transitions et la conservation des archives.

- Vérifier les droits avec des fixtures distinctes pour Marin, Capitaine affecté, Capitaine hors périmètre, Administration et Direction. Tester le refus de signature en l’absence d’une signature RH active et l’isolation entre entreprises.
- Vérifier le parcours complet sur les plans du GOURY et du Yard Le Havre, de la création à la clôture. Contrôler le déplacement et le retrait du repère, les zones d’exclusion sur plusieurs ponts, la remise à signature d’un permis modifié, le décompte du temps de pause et l’archivage.
- Exécuter les tests ciblés et la compilation de production, puis vérifier que Vercel a déployé le commit livré.


## Ruban, checklists et suppression

Le ruban du module regroupe les commandes du registre et celles du permis sélectionné. Le bandeau illustré sélectionne le navire ou site affiché sur le plan. Les navires sont classés du plus long au plus court.

Les checklists proposent les choix Oui, Non et Sans objet par question. Un clic sur le choix actif retire la réponse. Les catégories s’affichent sur une à trois colonnes selon l’espace disponible.

Seul le profil Administration de l’entreprise peut supprimer définitivement un permis après confirmation, y compris depuis les archives. Appliquer la migration `20261105072407_qhse_work_permit_admin_delete.sql` avant de déployer cette version. Elle contrôle les droits de suppression et expose la longueur des navires accessibles pour le classement.


Dans la fiche d’un permis modifiable, le repère, le contour complet et chaque sommet peuvent être déplacés par glisser-déposer. La zone se ferme au troisième sommet valide et porte le libellé « Zone d’exclusion » sur le plan. Vous pouvez agrandir le contour avec un sommet supplémentaire pendant le tracé ou depuis la liste des zones. Enregistrez le permis pour conserver les déplacements.
