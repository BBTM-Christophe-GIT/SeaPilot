# Mise en service de Certificats flotte

La version 3.137.0 regroupe le référentiel des actifs et la bibliothèque documentaire sous QHSE → Certificats flotte. Les favoris sur `/modules/fleet` redirigent vers `/modules/certificates` en conservant les paramètres, notamment `?certificate=…`.

Depuis la version 3.142.3, les utilisateurs qui disposent des deux accès trouvent une carte « Navires et documents » et un aperçu à droite. Sur un écran étroit, l’aperçu passe sous la liste. Une recherche commune porte sur les navires, les données d’immatriculation, les catégories et les fichiers. Le sélecteur d’actifs permet de consulter les bureaux, les quais et les éléments retirés.

## Classement des plans à l’ajout en 3.162.0

Dans **Fiche navire → Vue d’ensemble → Capacités → Plans**, choisir la **Catégorie à l’ajout** avant de cliquer sur **Ajouter des plans**. Tous les fichiers sélectionnés ensemble reçoivent cette catégorie. Le choix reste actif pour les ajouts suivants tant que la fiche est ouverte. Il revient à **Sans catégorie** à la réouverture ou si la catégorie choisie est supprimée. Le bouton **Nouvelle catégorie** présélectionne la catégorie créée.

Un fichier refusé ne bloque pas les autres. Si seul le classement échoue, le fichier reste disponible dans **Sans catégorie**. Le crayon permet de corriger son classement sans le déposer à nouveau. Aucune nouvelle migration.

## Gestion des catégories de plans en 3.161.0

Appliquer `20261222104039_manage_fleet_plan_categories.sql` après la migration des plans de la version 3.160.0, avant de publier le client.

Dans **Fiche navire → Vue d’ensemble → Capacités → Plans → Gérer les catégories**, les administrateurs habilités peuvent renommer ou supprimer une catégorie, même vide. Ces modifications concernent tous les navires de la société. La suppression nécessite une confirmation et replace les plans dans **Sans catégorie** en conservant leurs titres et leurs fichiers. Si un autre utilisateur a renommé la catégorie entre-temps, rouvrir la fiche avant de confirmer à nouveau.

## Plans des navires en 3.160.0

Appliquer `20261222101211_fleet_plan_categories.sql` avant la publication du client. Les fichiers déjà déposés dans le bucket privé `fleet-capacity-plans` restent à leur emplacement. Le nom affiché par défaut reprend le nom du fichier sans sa dernière extension. Le téléchargement conserve le nom d’origine.

Dans **Fiche navire → Vue d’ensemble → Capacités → Plans**, un administrateur habilité à gérer le navire peut utiliser le crayon pour renommer un plan et le classer. Vider le nom rétablit le titre par défaut. Choisir **Sans catégorie** retire le classement. Les lecteurs voient les plans regroupés par catégorie.

**Nouvelle catégorie** crée une catégorie commune à tous les navires de la société, même avant le premier dépôt. Vérifier sa disponibilité sur un second navire de la même société, sans que le plan du premier y apparaisse. La suppression d’un plan retire ses métadonnées et conserve la catégorie.

## Documents et visites en 3.142.5

Sur chaque ligne, le titre et le nom du fichier sont alignés à gauche, à côté de la case de sélection. Le crayon ouvre « Modifier les informations ». Le triangle bleu avec point d’exclamation permet de déclarer un écart. La flèche de téléchargement récupère la version affichée pour le document prévisualisé et la version courante pour les autres documents.

La carte « Prévisualisation » ajuste chaque page du PDF à l’espace disponible. Pour un fichier de plusieurs pages, utiliser « Page précédente » et « Page suivante ». Les commandes « Modifier » et « Télécharger » se trouvent sur la ligne du document, hors de la carte.

Dans « Modifier les informations », sélectionner un prestataire actif de la société et enregistrer. Il est présélectionné pour les prochaines visites du document. Il reste possible de choisir un autre intervenant pour une visite ou de retirer la préférence en sélectionnant « Aucun prestataire par défaut ». La préférence ne modifie ni les rendez-vous existants ni l’auteur du rapport.

## Annulation et agenda du navire en 3.142.8

Appliquer la migration `cancel_fleet_certificate_visit` avant la publication de l’interface. Les profils Admin, Direction et Armement peuvent annuler une visite de certificat planifiée ou confirmée dans leur société.

- Dans **Certificats flotte → Visites prestataires**, choisir **Annuler** sur la carte du rendez-vous.
- Dans **Planning → Flotte**, ouvrir la visite du navire puis choisir **Annuler la visite**. La visite concernée est surlignée dans l’agenda.
- Vérifier le navire, le document et l’horaire, puis choisir **Confirmer l’annulation**. **Conserver la visite** et la touche Échap reviennent au détail sans enregistrer.

Tous les créneaux de cette visite disparaissent du planning et du calendrier des prestataires. La base conserve la visite annulée, les intervenants et le document. Une visite modifiée depuis l’ouverture de la confirmation nécessite une nouvelle vérification. Les autres onglets du même navigateur rechargent les visites lorsque le navigateur prend en charge BroadcastChannel.

Le halo retrouve la couleur de l’échéance du jour, orange à renouveler, rouge échu, sans halo si le document est valide. Une autre visite active ou un renouvellement manuel encore prévu maintient le halo vert. Les prescriptions restent visibles.

Dans **Planning → Flotte**, ouvrir une visite de certificat ou une visite saisie dans le planning pour consulter l’agenda du navire à la date choisie. Les projets affichés sur la ligne du navire figurent dans **Journée**. Les interventions sont classées par heure de Paris. Les coordonnées du contact affecté sont cliquables lorsqu’elles sont disponibles. Pour un rendez-vous sans contact désigné, les coordonnées générales du prestataire peuvent apparaître.

## Modification des visites en 3.142.7

Appliquer la migration `edit_fleet_certificate_visits` avant la mise à jour de l’interface. Elle ajoute `update_fleet_certificate_visit` et conserve la signature de la fonction de création. Elle ne modifie aucun rendez-vous existant.

Les profils Admin, Direction et Armement peuvent modifier une visite planifiée ou confirmée de leur société depuis deux écrans.

- Dans **Certificats flotte → Visites prestataires**, cliquer sur **Modifier** sur la carte de la visite.
- Dans **Planning → Flotte**, ouvrir la visite sur le navire concerné et cliquer sur **Modifier**. Le lien **Ouvrir le document** reste disponible selon les droits.

Les deux écrans ouvrent le même formulaire. Ajuster les créneaux en heure de Paris, les prestataires, les spécialités, les contacts, le lieu, l’objet ou les notes. **Enregistrer les modifications** actualise la vue de départ. Le navire, le document et le statut restent identiques. Planning lit directement les visites des certificats, sans créer de doublon parmi les visites manuelles.

Si une autre personne a enregistré des changements entre-temps, fermer puis rouvrir la visite pour retrouver la dernière version. Les visites terminées ou annulées ne peuvent plus être modifiées.

## Repères de la frise

La frise conserve toutes les échéances datées du navire sur les deux années affichées. Sélectionner une catégorie met en surbrillance bleue les documents de cette catégorie et de ses sous-catégories. Ouvrir un document limite la surbrillance à son icône. Les recherches, les filtres et le décompte de la bibliothèque restent indépendants de cet affichage.

- Les icônes agrandies réservent deux emplacements à droite du pictogramme du document. L’agenda bleu en haut indique une visite planifiée ou confirmée, à venir ou en cours selon la date à Paris. Une ancienne planification de renouvellement encore active est également prise en compte.
- Le triangle jaune en bas à droite indique au moins une prescription non clôturée. Les prescriptions en attente de validation restent comptées. Le nombre figure dans l’infobulle et dans le libellé accessible.
- Le halo vert accompagne l’agenda bleu. Il est prioritaire même si le document est à renouveler ou déjà échu. Le statut du document et les compteurs d’échéances restent inchangés. L’infobulle distingue la date de visite de l’échéance.
- Sans visite planifiée, le halo orange apparaît 90 jours avant l’échéance et reste visible jusqu’au jour de l’échéance inclus. Il devient rouge le lendemain. Les documents manquants ou en attente de validation conservent leur statut propre.
- Le bouton « Suspendre les halos » fige les alertes. Le mode de réduction des animations et l’export PNG présentent des halos fixes.

## Données et droits

Appliquer la migration Supabase `fleet_certificate_preferred_provider` **avant de déployer l’application web 3.142.5**. Elle ajoute la référence facultative `fleet_certificates.preferred_provider_id` et étend la fonction `update_fleet_certificate_document_metadata` tout en conservant la signature précédente. Le prestataire choisi doit être actif, non fusionné et rattaché à la société du document. Le déploiement ne nécessite ni copie de pièces ni import de données de démonstration.

Dans Administration → Accès et rôles, les deux réglages historiques restent indépendants. « Certificats flotte · Référentiel des navires » commande les fiches des navires, bureaux et quais. « Certificats flotte · Documents » commande le suivi documentaire. Les rôles métier continuent de déterminer les actions autorisées dans chaque partie.

## Vérification après déploiement

- Ouvrir un favori Navires, puis une fiche navire existante. Vérifier la décision d’effectif, les conditions météo, les capacités et la brochure.
- Vérifier qu’un navire n’apparaît qu’une fois dans « Navires et documents », y compris lorsque son dossier est vide. Un document sans fiche reste consultable. Ouvrir la fiche d’un navire puis la fermer doit conserver le document prévisualisé.
- Choisir un navire depuis la liste ou la frise. Le calendrier se déploie sur sa seule ligne. Réduire la frise puis sélectionner le même navire doit la déployer à nouveau.
- Ouvrir une catégorie puis un document et contrôler que les autres échéances restent visibles. Vérifier que l’agenda et le triangle jaune laissent le pictogramme du document entièrement visible, y compris dans le PNG.
- Depuis le crayon, enregistrer un prestataire, rouvrir le document puis programmer une visite. Vérifier la présélection et le halo vert, y compris sur un document échu avec une prescription ouverte.
- Modifier un créneau dans Certificats flotte et contrôler le navire, les horaires et le prestataire dans Planning. Modifier le lieu depuis Planning, rouvrir la visite dans Certificats flotte et vérifier la présence d’un seul rendez-vous. Vérifier qu’une visite annulée disparaît après actualisation.
- Afficher une ancienne version d’un PDF de plusieurs pages, parcourir ses pages et télécharger le fichier depuis sa ligne. Vérifier que le fichier correspond à la version affichée.
- Ouvrir un document depuis la frise, vérifier sa catégorie, ses versions, ses prescriptions, ses visites et son aperçu.
- Revenir à « Toute la flotte ». Chaque compteur affiche un drapeau rouge suivi du nombre de documents échus. Vérifier le mois sur l’axe et le libellé complet au survol ou avec un lecteur d’écran.
- Vérifier le défilement dans « Navires et documents » et « Prévisualisation » à la molette, au clavier et sur écran tactile. Les barres verticales de ces cartes sont masquées. Sur écran étroit, la page défile aussi entre les deux cartes.
- Exporter une sélection de fichiers en ZIP, puis la frise par navire en PNG.
- Vérifier les profils limités à l’un des deux accès et le refus lorsque les deux sont désactivés.

En cas de retour à la version web 3.142.4, conserver la migration et les préférences enregistrées. La version précédente continue d’utiliser la signature historique de la fonction.
