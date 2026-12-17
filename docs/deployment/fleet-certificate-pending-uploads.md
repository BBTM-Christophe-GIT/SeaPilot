# Certificats flotte — activation dès le dépôt

## Ajout et renouvellement

Dans la bibliothèque, **Ajouter un fichier** complète une ligne vide. **Renouveler** remplace le document courant. Dans les deux cas, dès que le dépôt est enregistré, le fichier est consultable et téléchargeable. La bibliothèque affiche son nom et son état selon l’échéance. Le dépôt ne demande aucune validation supplémentaire.

Le panneau **Versions du document** indique la version actuelle et les versions archivées. **Afficher** ouvre le fichier choisi avec ses propres dates. Après un dépôt, l’aperçu utilise l’identifiant retourné par le serveur, y compris si un autre dépôt intervient juste après. À la réouverture de la fiche, l’aperçu utilise la version courante. Une erreur de lecture peut être relancée sans déposer une seconde fois le fichier. Le téléchargement groupé utilise les versions courantes.

Administration, Direction et Armement peuvent déposer un fichier. Capitaine et Marin conservent leurs droits de lecture sur les documents accessibles. Le traitement des écarts et les validations RH restent indépendants.

## Déploiement de la version 3.145.0

Appliquer `20261217110159_fleet_certificate_direct_activation.sql` dans une seule transaction avant de publier le client web. La signature de `submit_fleet_certificate_renewal` et son retour, l’identifiant de la version créée, restent inchangés. La RPC verrouille la fiche, archive la version courante, active la nouvelle et actualise les dates, le fichier et l’alarme à J−90. Le journal enregistre la réception sans attribuer de validation manuelle. L’ancienne RPC `validate_fleet_certificate_renewal` est retirée.

La migration reprend le dernier dépôt en attente de chaque fiche lorsque son chemin appartient à la société et qu’aucune version plus récente n’est courante. Elle conserve les versions précédentes et les événements historiques. Aucun fichier n’est déplacé ou supprimé. Une ligne en attente sans fichier ni lien redevient manquante. Les contraintes empêchent de réintroduire l’état `pending_validation` sur les fiches et versions de certificats.

Le test transactionnel `supabase/tests/fleet_certificate_direct_renewal_test.sql` contrôle les cinq profils, les dépôts successifs, les noms de fichier identiques, les limites d’échéance et l’isolation des sociétés. Après migration, vérifier l’absence de versions en attente, l’unicité de la version courante et la correspondance de ses dates et de son chemin avec la fiche.
