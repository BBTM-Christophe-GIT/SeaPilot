# Demande d’escale

Dans **Opérations → Demande d’escale**, **Nouvelle demande** propose les projets du planning entre aujourd’hui et J+4 inclus, selon le calendrier de Paris. La fiche reprend le navire et les ports du projet. Le port d’escale peut être choisi dans le répertoire des ports et le quai peut être précisé. La crew list Excel correspond au jour d’arrivée et à la bordée de l’émetteur ; si l’émetteur ne figure dans aucune bordée, la fiche affiche les bordées du navire et le nom de leur capitaine.

L’aperçu rassemble les services demandés, l’avitaillement et la signature BBTM. La signature reprend le nom, le téléphone et le mail de la fiche du navire, avec une mise en forme HTML Aptos 12 pt. Le client de messagerie peut afficher la police de remplacement si Aptos est indisponible. Retrouver les pièces dans la demande ou utiliser **Créer un brouillon Gmail** pour joindre la crew list, le certificat d’enregistrement et les certificats d’assurance disponibles. Compléter le destinataire et envoyer le mail dans Gmail après relecture.

## Production

1. Appliquer les migrations contacts Navires, navigation Escale et projets Escale avant le frontend. Les liens de lecture vers le planning, les documents de flotte et les équipages restent limités par les droits du compte.
2. Le module réutilise la configuration navigateur Gmail `VITE_GMAIL_CLIENT_ID`, l’origine JavaScript autorisée et l’API Gmail du projet Google Cloud de SeaPilot. Le consentement demandé à la création d’un brouillon inclut `openid`, `email` et `https://www.googleapis.com/auth/gmail.compose`. Vérifier que cette portée est autorisée par les règles Google Workspace de l’organisation. Le brouillon est créé dans le compte Gmail dont l’adresse vérifiée correspond au compte SeaPilot connecté. Le jeton est utilisé en mémoire pendant l’opération.
3. Vérifier le brouillon depuis une session Google Workspace BBTM ayant accès au jeu de pièces jointes du navire. Les tests automatisés contrôlent le contenu, les pièces jointes, le consentement et l’identité Google avec des réponses de test.

- [Création d’un brouillon Gmail](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.drafts/create)
- [Portées et autorisation Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes)
