# Mise en service de Certificats flotte

La version 3.137.0 regroupe le référentiel des actifs et la bibliothèque documentaire sous QHSE → Certificats flotte. Les favoris sur `/modules/fleet` redirigent vers `/modules/certificates` en conservant les paramètres, notamment `?certificate=…`.

Depuis la version 3.142.3, les utilisateurs qui disposent des deux accès trouvent une carte « Navires et documents » et un aperçu à droite. Sur un écran étroit, l’aperçu passe sous la liste. Une recherche commune porte sur les navires, les données d’immatriculation, les catégories et les fichiers. Le sélecteur d’actifs permet de consulter les bureaux, les quais et les éléments retirés.

## Repères de la frise en 3.142.4

La frise conserve toutes les échéances datées du navire sur les deux années affichées. Sélectionner une catégorie met en surbrillance bleue les documents de cette catégorie et de ses sous-catégories. Ouvrir un document limite la surbrillance à son icône. Les recherches, les filtres et le décompte de la bibliothèque restent indépendants de cet affichage.

- L’agenda bleu en haut à droite signale une visite planifiée ou confirmée, à venir ou en cours au jour de Paris. L’infobulle distingue le jour de la visite de la date d’échéance. Une ancienne planification de renouvellement encore active est également prise en compte.
- Le triangle jaune en bas à droite indique au moins une prescription non clôturée. Les prescriptions en attente de validation restent comptées. Le nombre figure dans l’infobulle et dans le libellé accessible.
- Le halo orange apparaît de 90 jours avant l’échéance jusqu’au jour inclus. Il devient rouge le lendemain. Les documents manquants ou en attente de validation conservent leur statut propre. Planifier une visite ne lève pas l’alerte.
- Le bouton « Suspendre les halos » fige les alertes. Le mode de réduction des animations et l’export PNG présentent des halos fixes.

## Données et droits

Le déploiement porte sur l’application web. Il réutilise les tables, les identifiants, les fichiers et les règles d’accès existants. Aucune migration, recopie de pièces ou import de données de démonstration n’est requis.

Dans Administration → Accès et rôles, les deux réglages historiques restent indépendants. « Certificats flotte · Référentiel des navires » commande les fiches des navires, bureaux et quais. « Certificats flotte · Documents » commande le suivi documentaire. Les rôles métier continuent de déterminer les actions autorisées dans chaque partie.

## Vérification après déploiement

- Ouvrir un favori Navires, puis une fiche navire existante. Vérifier la décision d’effectif, les conditions météo, les capacités et la brochure.
- Vérifier qu’un navire n’apparaît qu’une fois dans « Navires et documents », y compris lorsque son dossier est vide. Un document sans fiche reste consultable. Ouvrir la fiche d’un navire puis la fermer doit conserver le document prévisualisé.
- Choisir un navire depuis la liste ou la frise. Le calendrier se déploie sur sa seule ligne. Réduire la frise puis sélectionner le même navire doit la déployer à nouveau.
- Ouvrir une catégorie puis un document et contrôler que les autres échéances restent visibles. Vérifier la superposition de l’agenda en haut à droite et du triangle en bas à droite sur une même icône, y compris dans le PNG.
- Ouvrir un document depuis la frise, vérifier sa catégorie, ses versions, ses prescriptions, ses visites et son aperçu.
- Revenir à « Toute la flotte ». Chaque compteur affiche un drapeau rouge suivi du nombre de documents échus. Vérifier le mois sur l’axe et le libellé complet au survol ou avec un lecteur d’écran.
- Vérifier le défilement dans « Navires et documents » et « Prévisualisation » à la molette, au clavier et sur écran tactile. Les barres verticales de ces cartes sont masquées. Sur écran étroit, la page défile aussi entre les deux cartes.
- Exporter une sélection de fichiers en ZIP, puis la frise par navire en PNG.
- Vérifier les profils limités à l’un des deux accès et le refus lorsque les deux sont désactivés.

Une restauration du déploiement web précédent rétablit les cartes séparées. Les données enregistrées continuent d’utiliser les mêmes tables et emplacements de stockage.
