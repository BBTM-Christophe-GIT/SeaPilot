# Demande d’escale

Dans **Opérations → Demande d’escale**, **Nouvelle demande** propose les projets du planning entre aujourd’hui et J+4 inclus, selon le calendrier de Paris. Cochez **Date de départ de l’escale non définie** si l’heure ou la date de départ reste à confirmer. Le mail affiche alors l’arrivée et indique que le départ est à confirmer. La fiche reprend le navire et les ports du projet. Le port d’escale peut être choisi dans le répertoire des ports et le quai peut être précisé. La crew list Excel correspond au jour d’arrivée et à la bordée de l’émetteur ; si l’émetteur ne figure dans aucune bordée, la fiche présélectionne la seule bordée disponible ou, s’il y en a plusieurs, propose de choisir parmi les bordées et leurs capitaines.

Dans l’aperçu, le mail copié et le brouillon Gmail, le texte d’ouverture présente le trajet, les horaires, les services portuaires et l’avitaillement selon la saisie. Deux rubriques numérotées suivent.

- **1 Documentation** liste les pièces jointes de la demande.
- **2 Navire** ou **2 Convoi** selon le projet contient **Caractéristique [nom du navire]**, qui reprend les dimensions, le tirant d’eau et l’immatriculation enregistrés dans Navires. La ligne **Numéro IMO** apparaît si ce numéro est renseigné. Les caractéristiques du remorqué renseignées dans Projets suivent lorsqu’elles sont disponibles. La longueur totale du convoi apparaît sur sa propre ligne si elle est renseignée, en mètres avec une décimale.

Après **Sincères salutations**, le nom du capitaine de la bordée est suivi de **- Capitaine** lorsqu’il est disponible. La signature reprend le nom du navire, son téléphone et son mail, avec une mise en forme HTML Aptos 12 pt. Si le téléphone et le mail du navire sont tous deux absents, la signature reprend les coordonnées disponibles du capitaine de la bordée choisie. L’adresse de BBTM apparaît en texte simple. Le client de messagerie peut afficher la police de remplacement si Aptos est indisponible.

**Télécharger toutes les pièces** récupère les fichiers disponibles séparément. Le navigateur peut demander d’autoriser les téléchargements multiples. Le mail présente les mêmes trois libellés pour tous les projets, **Crew list**, **Certificat d’enregistrement** et **Certificats d’assurance**.

**Ouvrir dans Gmail** prépare le message avec ses pièces jointes dans le compte Gmail associé à votre session. Lorsque Google fournit un lien direct, SeaPilot ouvre la rédaction de Gmail. Si la fenêtre ne s’ouvre pas, cliquez sur **Ouvrir la rédaction Gmail**. Si le lien direct est indisponible, cliquez sur **Ouvrir mes brouillons Gmail** puis sélectionnez le message avec ses pièces. Ajoutez le destinataire, relisez et envoyez le mail dans Gmail. Gmail conserve le message dans les brouillons tant qu’il reste à envoyer.

## Production

1. Appliquer les migrations contacts Navires, navigation Escale et projets Escale, puis `20261202124500_port_call_captain_contact.sql` et `20261202125500_port_call_towed_characteristics.sql` avant le frontend. Les liens de lecture vers le planning, les documents de flotte et les équipages restent limités par les droits du compte.
2. Le module réutilise la configuration navigateur Gmail `VITE_GMAIL_CLIENT_ID`, l’origine JavaScript autorisée et l’API Gmail du projet Google Cloud de SeaPilot. Le consentement demandé à la création d’un brouillon inclut `openid`, `email` et `https://www.googleapis.com/auth/gmail.compose`. Vérifier que cette portée est autorisée par les règles Google Workspace de l’organisation. Le brouillon est créé dans le compte Gmail dont l’adresse vérifiée correspond au compte SeaPilot connecté. Le jeton est utilisé en mémoire pendant l’opération.
3. Le lien direct est obtenu à partir des métadonnées du brouillon retournées par l’API Gmail MCP. Google conditionne cet accès à l’activation du service et à la configuration OAuth du client. Google demande un client OAuth dédié à l’accès MCP quand le client existant sert aussi au compteur Gmail. Quand cette lecture est indisponible, le lien ouvre le dossier Brouillons du compte vérifié et le message reste disponible avec ses pièces jointes.
4. Vérifier le brouillon depuis une session Google Workspace BBTM ayant accès au jeu de pièces jointes du navire. Les tests automatisés contrôlent le contenu, les pièces jointes, le consentement, l’identité Google et les deux parcours d’ouverture avec des réponses de test.

- [Création d’un brouillon Gmail](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.drafts/create)
- [Portées et autorisation Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Lien d’édition du brouillon et configuration Gmail MCP](https://developers.google.com/workspace/gmail/api/reference/mcp/tools_list/get_draft) · [Configuration du service](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server)
