# Maintenance MARAD pour la flotte

Dans **Maintenance → Marad**, choisissez **Flotte** ou un navire proposé, puis chargez les indicateurs. SeaPilot affiche le nombre de tâches de maintenance en retard et, parmi elles, le nombre de tâches critiques. En cas de lecture partielle, le total couvre les navires pour lesquels MARAD a répondu. Une lecture indisponible est signalée séparément d’un compteur à zéro.

## Sélection des navires suivis

Avec un compte Administrateur, ouvrez **Navires suivis** dans le groupe **Configuration**, cochez les navires qui disposent d’un accès MARAD et cliquez sur **Enregistrer**. Cette sélection est partagée par la société et peut être vide. Les autres profils voient les navires suivis auxquels ils ont accès, selon leurs droits et leurs affectations. La sélection initiale de BBTM comprend **GOURY, LANDEMER, LE ROZEL et SUROIT**.

Appliquer la migration `20261207090314_marad_vessel_settings.sql` avant de déployer le code qui utilise cette sélection.

**Ouvrir MARAD** lance dans un nouvel onglet le lien direct si les Liens utiles de la société proposent un lien MARAD unique vers un navire. Le portail MARAD sert de destination par défaut. [Portail MARAD](https://www.marad.online/)

## Configuration Vercel

Demander à MARAD une clé dédiée à SeaPilot avec un accès en lecture à `GET /api/JobOperations` pour les navires autorisés de la société. Dans le projet Vercel `sea-pilot`, ouvrir **Environment Variables**, choisir **Production** et ajouter les variables ci-dessous. Elles restent côté serveur et s’utilisent sans préfixe `VITE_`. Redéployer pour les appliquer. [Service d’intégration MARAD](https://www.marad.com/services/integration) · [Variables Vercel](https://vercel.com/docs/environment-variables)

| Variable | Valeur |
| --- | --- |
| `MARAD_API_KEY` | Clé unique MARAD pour la société. Sélectionner le type **Secret** et saisir la clé directement dans Vercel. |
| `MARAD_SEAPILOT_COMPANY_ID` | Identifiant numérique de la société active dans SeaPilot. |
| `MARAD_VESSEL_NAMES` | Facultatif. Objet JSON associant les identifiants SeaPilot aux noms exacts dans MARAD uniquement pour les navires dont le nom diffère, par exemple `{"42":"Nom exact dans MARAD"}`. |

Dans **Table Editor** du projet Supabase de production, relever `id` dans `public.companies`. Dans `public.vessels`, vérifier les navires actifs de ce `company_id` avec `asset_kind = vessel`. Si le navire porte le même nom dans les deux applications, la correspondance est automatique. Pour un nom différent, repérer l’`id` du navire SeaPilot et copier le nom exact de sa fiche MARAD dans `MARAD_VESSEL_NAMES`. Chaque nom MARAD résolu doit désigner un seul navire de la flotte.

Si l’ancien couple `MARAD_SEAPILOT_VESSEL_ID` et `MARAD_VESSEL_NAME` reste renseigné, il fournit une correspondance pour ce navire en l’absence d’une entrée dans `MARAD_VESSEL_NAMES`. La fonction réutilise `SUPABASE_URL` ou `VITE_SUPABASE_URL` et la clé Supabase existante (`SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` ou `VITE_SUPABASE_ANON_KEY`).

## Lecture et vérification

`GET /api/marad-indicators` liste les navires suivis auxquels l’utilisateur a accès. `PUT /api/marad-indicators` enregistre la sélection pour un administrateur. Ces deux requêtes se limitent à SeaPilot. Avec `?vesselId=<id>`, SeaPilot vérifie les droits et la sélection avant d’appeler `GET https://external02.marad.ms/api/JobOperations` avec le nom du navire, le statut `Overdue` et la clé dans l’en-tête `apiKey`. Les compteurs utilisent le statut et le champ `critical`. SeaPilot effectue ces lectures à la demande. Un HTTP 429 signale que MARAD limite la fréquence d’appel. [Inventaire des données MARAD](./marad-api-inventory.md) · [Limites d’appels](https://external02.marad.ms/api/releasenotes) · [Conditions MARAD, article 14](https://www.marad.com/legal/terms)

1. Dans **Maintenance → Marad**, ouvrir le portail puis charger les indicateurs d’un navire. Avec la clé MARAD autorisée, comparer les deux valeurs aux tâches en retard dans MARAD, puis vérifier le total de la flotte visible.
2. Tester un compte Administrateur, des comptes Direction et Armement autorisés et des comptes réels Marin et Capitaine. Vérifier l’enregistrement de la sélection avec l’administrateur, les affectations embarquées et le refus d’une lecture hors périmètre ou pour un navire non suivi.
3. Vérifier qu’une réponse indisponible ou limitée apparaît comme telle et qu’un total partiel indique que des navires manquent.
