# Pilote Marad

Dans **Maintenance → Marad**, le bouton d’ouverture lance Marad dans un nouvel onglet. Il utilise un lien direct vers le navire lorsque les Liens utiles de la société proposent un lien unique de ce type. La consultation manuelle affiche quatre compteurs pour un seul navire pilote. [Portail Marad](https://www.marad.online/)

| Indicateur | Source Marad |
| --- | --- |
| Tâches de maintenance en retard | `GET /api/JobOperations`, statut `Overdue` |
| Tâches critiques en retard | Même source, avec l’indicateur `critical` |
| Certificats expirés | `GET /api/Certificates`, certificats actifs dont `expirationDate` est antérieure à aujourd’hui |
| Certificats à échéance dans les 30 jours | Même source, certificats actifs dont l’échéance est comprise entre aujourd’hui et J+30 inclus |

Les deux appels portent sur le nom exact du navire dans Marad. Les échéances utilisent la date civile à Paris. SeaPilot lit les données à la demande et affiche les compteurs sans interrogation périodique ni conservation. Une mise en cache ou une conservation des données issues de l’API demanderait une autorisation expresse de Marad. [Schéma de l’API](https://external.marad.ms/swagger/v1/swagger.json) · [Conditions Marad, article 14](https://www.marad.com/legal/terms)

## Choisir le navire pilote

Choisir un navire actif présent dans SeaPilot et dans Marad, avec des tâches de maintenance et des échéances de certificats que vous pouvez vérifier dans Marad. Pour la recette embarquée, utiliser un navire auquel des comptes Marin et Capitaine sont affectés dans SeaPilot.

Noter le nom affiché dans Marad. Dans le projet Supabase de production, ouvrir la table `public.vessels`, filtrer sur le nom SeaPilot du navire et vérifier `active = true` et `asset_kind = vessel`. Relever `id` et `company_id` sur la même ligne.

## Configuration Vercel

Dans le projet Vercel `sea-pilot`, ouvrir **Environment Variables**, sélectionner **Production** pour les quatre variables et redéployer le dernier déploiement de production après enregistrement. Les quatre variables sont réservées au serveur et s’utilisent sans préfixe `VITE_`. [Variables d’environnement Vercel](https://vercel.com/docs/environment-variables)

| Variable | Valeur |
| --- | --- |
| `MARAD_API_KEY` | Clé API Marad autorisée pour le navire pilote. Sélectionner le type **Secret** et saisir la clé directement dans Vercel. |
| `MARAD_SEAPILOT_COMPANY_ID` | Identifiant de la société dans SeaPilot. |
| `MARAD_SEAPILOT_VESSEL_ID` | Identifiant du navire pilote dans SeaPilot. |
| `MARAD_VESSEL_NAME` | Nom exact du même navire dans Marad. |

La fonction utilise la configuration Supabase existante. Elle lit `SUPABASE_URL` ou `VITE_SUPABASE_URL`, puis `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` ou `VITE_SUPABASE_ANON_KEY`. Demander à Marad une clé dédiée à SeaPilot, en lecture seule et limitée au navire pilote si cette option est disponible. La clé reste dans Vercel et est transmise à Marad dans l’en-tête HTTP `ApiKey`. [Service d’intégration Marad](https://www.marad.com/services/integration)

## Vérification

1. Vérifier l’ouverture du portail dans un nouvel onglet depuis **Maintenance → Marad**.
2. Tester `GET /api/marad-indicators` avec un JWT Supabase valide. Dans la société pilote, vérifier l’accès d’un compte Administration, Direction ou Armement autorisé et de comptes réels Marin et Capitaine affectés au navire. Vérifier le refus sans jeton, hors société, si l’accès à Marad est désactivé ou si un Marin ou Capitaine est sans affectation au navire pilote.
3. Avec la clé Marad autorisée, actualiser les indicateurs et comparer les quatre valeurs aux données du navire dans Marad. Vérifier qu’une réponse indisponible se distingue de compteurs à zéro.
