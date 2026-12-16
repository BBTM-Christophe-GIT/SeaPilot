# Mise en service de Certificats flotte

La version 3.137.0 regroupe le référentiel des actifs et la bibliothèque documentaire sous QHSE → Certificats flotte. Les favoris sur `/modules/fleet` redirigent vers `/modules/certificates` en conservant les paramètres, notamment `?certificate=…`.

## Données et droits

Le déploiement porte sur l’application web. Il réutilise les tables, les identifiants, les fichiers et les règles d’accès existants. Aucune migration, recopie de pièces ou import de données de démonstration n’est requis.

Dans Administration → Accès et rôles, les deux réglages historiques restent indépendants. « Certificats flotte · Référentiel des navires » commande les fiches des navires, bureaux et quais. « Certificats flotte · Documents » commande le suivi documentaire. Les rôles métier continuent de déterminer les actions autorisées dans chaque partie.

## Vérification après déploiement

- Ouvrir un favori Navires, puis une fiche navire existante. Vérifier la décision d’effectif, les conditions météo, les capacités et la brochure.
- Choisir un navire depuis le référentiel, les documents ou la frise. Le calendrier se déploie sur sa seule ligne. Réduire la frise puis sélectionner le même navire doit la déployer à nouveau.
- Ouvrir un document depuis la frise, vérifier sa catégorie, ses versions, ses prescriptions, ses visites et son aperçu.
- Revenir à « Toute la flotte ». Chaque compteur affiche un drapeau rouge suivi du nombre de documents échus. Vérifier le mois sur l’axe et le libellé complet au survol ou avec un lecteur d’écran.
- Vérifier le défilement dans Navires, Documents et Prévisualisation à la molette, au clavier et sur écran tactile. Les barres verticales de ces cartes sont masquées. Sur écran étroit, la page défile aussi entre les trois cartes.
- Exporter une sélection de fichiers en ZIP, puis la frise par navire en PNG.
- Vérifier les profils limités à l’un des deux accès et le refus lorsque les deux sont désactivés.

Une restauration du déploiement web précédent rétablit les anciennes entrées de navigation. Les données enregistrées continuent d’utiliser les mêmes tables et emplacements de stockage.
