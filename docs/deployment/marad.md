# Maintenance MARAD pour la flotte

Dans **Maintenance → Marad**, choisissez la flotte accessible à votre compte ou un navire proposé, puis chargez les indicateurs. SeaPilot affiche le nombre de tâches de maintenance en retard et, parmi elles, le nombre de tâches critiques. En cas de lecture partielle, le total couvre les navires pour lesquels MARAD a répondu. Une lecture indisponible est signalée séparément d’un compteur à zéro.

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

`GET /api/marad-indicators` liste les navires autorisés sans appeler MARAD. Avec `?vesselId=<id>`, il appelle `GET https://external02.marad.ms/api/JobOperations` avec le nom du navire, le statut `Overdue` et la clé dans l’en-tête `apiKey`. Les compteurs utilisent le statut et le champ `critical`. SeaPilot effectue ces lectures à la demande, sans interrogation périodique ni conservation. Un HTTP 429 signale que MARAD limite la fréquence d’appel. [Schéma de l’API](https://external02.marad.ms/swagger/v1/swagger.json) · [Limites d’appels](https://external02.marad.ms/api/releasenotes) · [Conditions MARAD, article 14](https://www.marad.com/legal/terms)

1. Dans **Maintenance → Marad**, ouvrir le portail puis charger les indicateurs d’un navire. Avec la clé MARAD autorisée, comparer les deux valeurs aux tâches en retard dans MARAD, puis vérifier le total de la flotte visible.
2. Tester un compte Administration, Direction ou Armement autorisé et des comptes réels Marin et Capitaine. Vérifier la liste de la société, les affectations embarquées et le refus d’une lecture hors périmètre.
3. Vérifier qu’une réponse indisponible ou limitée apparaît comme telle et qu’un total partiel indique que des navires manquent.
