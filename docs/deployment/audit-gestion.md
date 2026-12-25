# Audit de gestion – lot C

## Périmètre du déploiement

La mise à jour concerne l’interface et les documents produits à la demande. Elle ne modifie ni le schéma de la base, ni les droits, ni les relevés déjà déposés. Aucune reprise de données, régénération automatique ou réémission de facture n’est prévue.

## Temps de travail

La vue mensuelle, le registre PDF et le rapport de conformité répartissent les quarts à chaque minuit dans le fuseau enregistré. Les durées proviennent des instants de début et de fin. Un quart de 22 h à 4 h représente 2 h le premier jour et 4 h le suivant, même si le mois change. Le rapport lit aussi les quarts commencés juste avant la période et ne conserve que la partie comprise dans les dates demandées.

Le registre PDF indique le travail et le repos du jour civil. Le quadrillage représente les heures locales. À Paris, un quart de 1 h à 4 h dure 2 h le 29 mars 2026 et 4 h le 25 octobre 2026. Pour ce seul quart, il reste 21 h de repos sur chacune de ces journées. Les contrôles glissants de 24 h et de 7 jours fournis par le serveur restent distincts. En l’absence du calcul de 24 h sur un jour de 23 h ou de 25 h, le registre affiche un tiret dans cette colonne.

## Facturation

Pendant le chargement des rapports journaliers (DPR), la création de journées manquantes et l’export sont indisponibles. Si le serveur confirme une liste vide, la personne qui prépare le relevé peut choisir de compléter les jours manquants au tarif contractuel.

Si le chargement échoue, utiliser **Réessayer le chargement des DPR**. Il reste possible de créer un relevé partiel après confirmation distincte pour chaque aperçu ou export. Il exclut les loyers et les prestations calculées à partir des DPR. Les autres prestations, les frais et la saisie brute restent disponibles selon la sélection. Le titre du PDF, son total et le nom du fichier signalent le caractère partiel, y compris dans une archive ZIP.

Les prestations BBTM sont arrondies au centime ligne par ligne avant addition. Avec un prix unitaire de 10,01 € HT et une quantité de 0,5, deux lignes donnent chacune 5,01 € HT, soit 10,02 € HT à l’écran et dans le document.

## Dates d’escale

Les horaires saisis dans SeaPilot correspondent à l’heure civile de Paris. Les imports SharePoint horodatés en UTC sont convertis en heure de Paris. Une escale native du 30 juin de 22 h 30 à 23 h 30 reste donc en juin. Les mêmes heures exprimées en UTC dans un import correspondent au 1er juillet de 0 h 30 à 1 h 30 à Paris. Les indicateurs et les relevés utilisent cette convention commune. Les anciens instantanés sans indication de provenance conservent l’interprétation du fuseau explicite.

## Recette et retour arrière

Sur des données de test, vérifier les deux changements d’heure, la coupure de fin de mois, l’échec puis la reprise du chargement des DPR, l’annulation de la confirmation et les montants des deux demi-journées. Contrôler le libellé et le total d’un PDF partiel. Comparer les deux provenances d’escale au 30 juin.

Pour revenir en arrière, redéployer la version précédente du client. Les documents déjà archivés restent consultables sous leur nom d’origine.
