# Lectures API MARAD disponibles pour SeaPilot

Contrat relevé le 7 décembre 2026 dans le Swagger d’`external02.marad.ms`, **Marad Generic API v4.26.7.28745**. Le périmètre couvre deux lectures HTTP GET, une pour la maintenance et une pour le stock d’un navire. [Swagger MARAD](https://external02.marad.ms/swagger/v1/swagger.json)

## Accès et limites communes

Les deux appels utilisent la clé MARAD dans l’en-tête `ApiKey` et peuvent demander `Accept: application/json`. Le Swagger annonce aussi `text/json`, `application/xml` et `text/xml` pour le succès HTTP 200. La clé reste côté serveur dans `MARAD_API_KEY`. SeaPilot détermine les navires accessibles depuis les droits du compte et utilise leur nom exact dans MARAD. [Configuration SeaPilot](./marad.md) · [Swagger MARAD](https://external02.marad.ms/swagger/v1/swagger.json)

MARAD publie une limite standard de **15 requêtes par minute** qui s’applique aux deux lectures. Le périmètre du compteur et ses modalités précises ne figurent pas dans le Swagger. Les deux opérations renvoient un tableau pour un seul navire et ne documentent ni pagination, ni identifiant de navire dans la requête, ni appel groupé pour la flotte. Une lecture de dix navires sur les deux opérations représente donc vingt appels. SeaPilot a déjà reçu un HTTP 429 sur une lecture de la flotte. Les conditions MARAD soumettent la mise en cache et la conservation des données API à une autorisation expresse. [Notes de version et limites MARAD](https://external02.marad.ms/api/releasenotes) · [Conditions MARAD, article 14](https://www.marad.com/legal/terms)

Pour l’évolution mensuelle, SeaPilot conserve des relevés datés des compteurs agrégés par navire après réussite des deux lectures. Les comparaisons reposent sur ces états réellement observés. [Historique des indicateurs](./marad.md#évolution-mensuelle-de-la-maintenance)

## Tâches de maintenance — `GET /api/JobOperations`

| Paramètre de requête | Type | Effet documenté |
| --- | --- | --- |
| `vesselName` | Texte facultatif | Sélectionne un navire par son nom. Sans cette valeur, l’API renvoie les tâches de la bibliothèque. |
| `status` | Texte facultatif | Valeurs acceptées `NoInterval`, `OnSchedule`, `AboutToExpire`, `Overdue`. |
| `critical` | Booléen facultatif | Filtre selon le caractère critique de la tâche. |

Pour le tableau de bord et le score Maintenance, SeaPilot envoie `vesselName` et lit tous les statuts. Le relevé historique des seuls compteurs de retard utilise `status=Overdue`. SeaPilot compte les retards critiques grâce au champ `critical`.

Chaque élément du tableau suit le modèle `GetJobDTO`.

| Champs JSON | Type dans le Swagger |
| --- | --- |
| `id`, `componentID` | UUID |
| `status`, `jobCategory`, `name`, `jobCard`, `counterDeviceName`, `code` | Texte ou `null` |
| `ranks` | Tableau de textes ou `null` |
| `startDate`, `dueDate` | Date-heure ou `null` |
| `interval`, `intervalType`, `startCounter`, `dueCounter`, `maxInterval`, `maxIntervalType`, `beforeDue`, `beforeDueType`, `afterDue`, `afterDueType` | Entier 32 bits ou `null` |
| `jobType`, `reocurrenceType` | Entier 32 bits |
| `critical` | Booléen |

Le Swagger ne donne ni la correspondance des codes entiers de type, ni l’historique des exécutions dans cette réponse. Il décrit l’historique dans une autre opération, `GET /api/JobHistoryOperations`, hors du périmètre de cette fiche. [Swagger MARAD](https://external02.marad.ms/swagger/v1/swagger.json)

## Pièces en stock — `GET /api/Parts/GetPartsPerVessel`

Le seul paramètre est `vesselName`, texte obligatoire. Aucun filtre de référence, de catégorie, de criticité, de niveau de stock ou de date n’est documenté. Chaque élément du tableau suit le modèle `InventoryVesselPartDTO`.

| Champs JSON | Type dans le Swagger |
| --- | --- |
| `id` | UUID de la pièce |
| `name`, `ownNumber`, `manufacturerNumber`, `manufacturer`, `storage`, `barcode`, `unit`, `size`, `costCode`, `drawingNumber`, `positionNumber`, `impa`, `issa`, `hs`, `remarks` | Texte ou `null` |
| `rob`, `minimum`, `maximum` | Nombre `double` pour le stock indiqué et les seuils minimum et maximum |
| `critical`, `isLibraryPart`, `allowDecimals` | Booléen |
| `isHazardous` | Booléen ou `null` |
| `interval`, `intervalType`, `decimalsMultiplier` | Entier 32 bits ou `null` |
| `createdOn` | Date-heure |
| `expiryDate`, `modifiedOn` | Date-heure ou `null` |
| `category` | Objet catégorie référencé |
| `components`, `suppliers` | Tableaux d’objets référencés ou `null` |

| Objet imbriqué | Champs JSON et types |
| --- | --- |
| `category` et chaque élément de `components` | `id` UUID et `name` texte ou `null`. |
| Chaque élément de `suppliers` | `id` UUID. `name`, `supplierNo`, `currency`, `externalReferenceID`, `catalog` et `page` sont du texte ou `null`. `price` et `discount` sont des nombres `double` ou `null`. `deliveryTime` et `deliveryIntervalType` sont des entiers 32 bits. `isDefault` est un booléen. |

Les tableaux reprennent la casse et les types du Swagger. SeaPilot accepte les variations de casse et présente les champs documentés dans le panneau de détail. Une propriété qui admet `null` est signalée comme telle. Aucun des modèles de réponse ci-dessus ne déclare une liste de propriétés `required`.

Cette lecture fournit un état du stock permettant de comparer `rob` avec `minimum` et `maximum`. Le contrat ne précise pas le sens métier d’un seuil à zéro, ni si l’égalité avec le seuil doit déclencher une alerte. Il ne contient pas de mouvements de stock datés, de stocks par lot ou par emplacement, de quantités réservées ou commandées, ni de prévisions de consommation. Le champ `modifiedOn` donne une date de modification de la fiche. Pour les historiques, le Swagger décrit `GET /api/Parts/GetPartsHistory` séparément. Cette opération exige le nom du navire et au moins un filtre `ownNumbers` ou `partsNames`, qui accepte des valeurs séparées par des virgules. Les filtres `startDate` et `endDate` sont facultatifs. Le Swagger ne documente pas le corps du succès pour cet historique, qui ne fait pas partie des deux lectures autorisées ici. [Swagger MARAD](https://external02.marad.ms/swagger/v1/swagger.json)

## Vérification avec la clé BBTM

| Lecture | Résultat observé en production |
| --- | --- |
| `GET /api/JobOperations` | Lecture authentifiée vérifiée pour GOURY, LANDEMER, LE ROZEL et SUROIT sur la version 3.134.0. Les variations de casse des champs de statut et de criticité sont prises en charge. |
| `GET /api/Parts/GetPartsPerVessel` | Lecture authentifiée vérifiée pour les quatre mêmes navires. Le contrôle a confirmé la synthèse de stock et le calcul du score Maintenance à l’accueil. |
