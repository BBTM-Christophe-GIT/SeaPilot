# QHSE · Evènements QHSE

Choisissez un navire ou un site. Cliquez sur le lieu de l’évènement dans la vue 3D, puis choisissez **Accident**, **Presque accident** ou **Situation dangereuse**. Saisissez l’intitulé, la date et l’heure de Paris et les faits observés. Précisez le lieu si nécessaire. Le registre affiche les déclarations du site par date décroissante et permet de les filtrer par type. Ces déclarations sont consultables sans étape de validation. Les droits de consultation et de saisie suivent les affectations du registre des permis et le périmètre de l’entreprise.

## Localiser un évènement

Les maquettes de Goury, Suroît et Landemer utilisent les géométries des fichiers de permis fournis. Le Rozel reprend le plan de sécurité 6103-1600 F, le plan général 6103-0000 F et le dossier de stabilité v4. L’Île de France reprend le plan d’ensemble 105 A du remorqueur de 22 m. Le quai du Havre est reconstitué à partir du visuel en perspective, avec des dimensions estimées. Il s’agit de vues de repérage. Les formes des apparaux, les aménagements et certaines hauteurs sont schématiques. Les plans de sécurité en vigueur à bord restent la référence.

Sélectionnez un pont pour afficher sa coupe 3D. Faites pivoter la vue à la souris ou au toucher. Cliquez sur la maquette pour placer le repère avant d’ouvrir la fiche ou directement dans celle-ci. Pour déplacer le repère, cliquez sur le nouvel emplacement dans la fiche. Au clavier, placez le focus sur la maquette, déplacez la cible avec les flèches et validez avec Entrée. Maintenez Maj pour un déplacement plus fin. Les coordonnées restent indépendantes du zoom. Si le navire ne dispose pas de maquette ou que WebGL est indisponible, indiquez le lieu dans la fiche.

Les catalogues dans `src/features/workPermits/models` sont réutilisables sans charger Three.js. Les fichiers `gourySafety.json` et `suroitSafety.json` reprennent respectivement 11 et 6 extincteurs des fichiers de statut. `landemerSafety.json` conserve les 7 du plan 3D fourni. `rozelSafety.ts` reprend les 7 du plan de sécurité avec une hauteur de pose estimée. Les champs indiquent nom, type, pont et coordonnées locales en mètres (x vers l’avant, y vertical, z vers tribord). Les repères ne renseignent pas la date de contrôle ni l’état opérationnel. Aucun inventaire n’est déduit du plan de l’Île de France.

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
- Vérifier la coupe de chaque pont sur les cinq navires. Cliquer sur la maquette, ouvrir une déclaration puis déplacer le repère dans la fiche. Vérifier sa position après enregistrement et rechargement.
- Vérifier le parcours complet sur les vues 3D du GOURY et du Yard Le Havre, de la création à la clôture. Contrôler le déplacement du repère, les zones d’exclusion sur plusieurs ponts, la remise à signature d’un permis modifié, le décompte du temps de pause et l’archivage.
- Exécuter les tests ciblés et la compilation de production, puis vérifier que Vercel a déployé le commit livré.

## Ruban, checklists et suppression

Le ruban du module regroupe les commandes du registre et celles du permis sélectionné. Le bandeau illustré propose les unités actives accessibles pour la déclaration et les nouveaux permis. Les navires sont classés du plus long au plus court, puis viennent les quais. BBTM 2710, BR71, Écréhouel et Tamaris sont exclus du sélecteur même si leur fiche est active.

Le registre vérifie le statut dans `vessels` pour les seuls identifiants autorisés par `list_work_permit_locations_with_lengths`. Une unité comme Hirondelle de la Manche dispose d’une seule vignette. Les déclarations des fiches de même type et de même nom restent regroupées sur le plan. Les permis et leurs droits de signature restent associés à leur identifiant d’origine, y compris dans les archives.

Les checklists proposent les choix Oui, Non et Sans objet par question. Un clic sur le choix actif retire la réponse. Les catégories s’affichent sur une à trois colonnes selon l’espace disponible.

Seul le profil Administration de l’entreprise peut supprimer définitivement un permis après confirmation, y compris depuis les archives. Appliquer la migration `20261105072407_qhse_work_permit_admin_delete.sql` avant de déployer cette version. Elle contrôle les droits de suppression et expose la longueur des navires accessibles pour le classement.
