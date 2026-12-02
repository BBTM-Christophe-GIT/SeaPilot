# Notes de frais — v3.45.0

## Justificatif obligatoire depuis la version 3.130.8

Joindre au moins un justificatif lisible avant d’émettre une dépense ou une note kilométrique. Le champ se trouve dans **Montant et paiement** pour une dépense et dans **Déplacements** pour une note kilométrique. Cette dernière carte contient aussi les péages. La carte **Compléments** est retirée et la description facultative se trouve dans **Informations**.

La migration `20261202155508_expense_note_receipt_required.sql` refuse l’émission sans justificatif, même si le PDF a été archivé. Le service `expense-note-send` refuse également une nouvelle transmission d’une note historique en attente ou en échec qui compte zéro justificatif. Son PDF reste téléchargeable dans l’historique. Une note déjà transmise conserve son statut.

Appliquer la migration et déployer `expense-note-send` avec validation JWT avant de publier cette version du frontend. Les vérifications d’envoi utilisent un transport simulé.

## Référence comptable

La référence d’affichage compte dix caractères et combine lettres majuscules et chiffres. Elle est calculée à partir de l’identifiant interne de la note. Elle figure dans le PDF des nouvelles émissions, le nom du fichier téléchargé et les courriels envoyés à la comptabilité. Les PDF archivés avant ce changement conservent la référence imprimée lors de leur émission.

## Reprise de transmission

Le bouton **Transmettre** réutilise la note et son PDF déjà émis. Chaque tentative recharge l'état de livraison, même si le serveur refuse l'envoi : une réception incertaine apparaît alors « Transmission à vérifier » et ne conserve pas un bouton de reprise issu d'un ancien état. Après un succès confirmé, la note apparaît transmise immédiatement ; un échec de lecture de l'historique ne transforme pas cet envoi en erreur et ne propose pas de renvoyer la pièce.

Les tests de régression utilisent un service d'envoi simulé pour chacun des cinq profils, vérifient la reprise d'une note en échec sans nouvelle émission, la confirmation conservée en cas d'échec du rafraîchissement et la suppression de la reprise après un résultat incertain. Aucun document comptable n'est envoyé par ces tests. Depuis la version 3.76.5, l'envoi serveur est autonome et ne dépend plus du site Netlify supprimé.

## Formulaire mobile et véhicule par défaut

La proposition 2 remplace la disposition horizontale par des sections repliables : **Informations**, **Mon véhicule**, **Déplacements**, **Compléments** (ou **Montant et paiement** pour une dépense). Les résumés restent visibles lorsque les sections sont fermées. Sur smartphone, la fenêtre occupe la hauteur disponible ; seul le corps défile, le total et l'action d'émission restent visibles. Les contrôles ont une hauteur minimale de 44 px. Un champ obligatoire masqué provoque l'ouverture de sa section et reçoit le focus ; les saisies et justificatifs sont conservés pendant le repli.

Le bouton **Mes véhicules** de la barre de menu ouvre le carnet personnel : ajouter, modifier, retirer un véhicule et choisir **Utiliser par défaut**. Il est possible de désactiver cette présélection. Le choix appartient au compte connecté dans sa société active, indépendamment de l'émetteur indiqué sur la note. Une nouvelle note kilométrique reprend le modèle, la puissance fiscale et le carburant du véhicule choisi. Un chargement tardif ne remplace pas une saisie déjà commencée. Modifier ou retirer un véhicule ne change aucune note déjà émise.

Migration `20260921084003_expense_default_vehicle.sql` appliquée le 21 septembre 2026 avant le frontend : colonne `is_default`, index unique par compte/société et RPC transactionnel `set_expense_default_vehicle`. Le changement valide la propriété du véhicule avant de remplacer le choix précédent ; la RLS existante reste appliquée. Un véhicule d'un autre compte ou d'une autre société est refusé sans effacer le choix précédent.

Validation : 59 tests ciblés frontend/service d'envoi, 73 assertions SQL transactionnelles sur les cinq profils réels et deux sociétés, lint et compilation production. Recette navigateur à 320 × 740, 390 × 844 et 1440 × 1000, changement de préférence puis nouvelle note, calcul avec péages, validation d'une section repliée et absence de débordement horizontal. Voir [la recette visuelle](../../design-qa.md). Aucun faux document comptable n'a été émis.

## Émetteurs en poste

Les listes d'émetteurs des formulaires Dépense/Indemnités kilométriques et du filtre d'historique proposent uniquement les personnes actuellement en poste : fiche active, date d'entrée renseignée et atteinte, départ absent ou strictement après aujourd'hui (heure de Paris). Le RPC conserve la présélection du compte connecté et les restrictions de société et de profil. Les anciens collaborateurs restent présents sur leurs notes historiques, consultables et recherchables.

Migration `20260921081145_expense_current_issuers.sql` appliquée avant le frontend le 21 septembre 2026. Elle remplace uniquement la fonction de lecture du répertoire ; elle ne modifie ni les fiches RH ni les notes. Les 55 assertions SQL couvrent les dates limites, les cinq profils réels, une deuxième société et les accès anonyme/inactif/module masqué. La matrice d'accès utilisée par les fixtures est annulée avec la transaction, sans modifier les réglages administrateur. Les 46 tests ciblés couvrent le module et l'envoi, notamment le filtre, la recherche historique et le départ d'une personne après actualisation.

## Formulaires compacts et véhicules personnels

- Depuis la version 3.45.0, les sections repliables remplacent la disposition horizontale introduite en 3.44.0. La fenêtre mesure au maximum 760 px sur ordinateur et occupe l'écran sur smartphone.
- La description et les justificatifs sont regroupés dans Compléments. Les déplacements kilométriques s'affichent en blocs adaptés au mobile ; les règles NDF, les péages et les montants électriques restent inchangés.
- Dans **Indemnités kilométriques → Mes véhicules**, chaque compte peut conserver plusieurs modèles avec puissance fiscale et carburant. **Nouveau véhicule / saisie ponctuelle** permet une nouvelle saisie ; **Enregistrer ce véhicule** la rend réutilisable dans les sessions suivantes. Sélectionner un véhicule préremplit la note. **Modifier** puis **Mettre à jour le véhicule** actualise le carnet ; le retrait est confirmé dans le formulaire.
- Le carnet appartient au compte connecté dans sa société active, indépendamment du nom d'émetteur choisi sur la note. Aucun rôle, y compris Admin/Direction, ne consulte les véhicules des autres comptes. La saisie manuelle reste disponible si le chargement échoue.
- Les informations du véhicule sont copiées dans le JSON de chaque note, sans clé étrangère vers le carnet. Modifier ou retirer un véhicule ne modifie donc jamais une note existante ni son PDF.

Migration préalable : `20260917134330_expense_personal_vehicles.sql` (appliquée à SeaPilot le 17 septembre 2026). Aucun changement de l'Edge Function d'envoi ni des anciennes tables n'est nécessaire. Un retour arrière du frontend peut conserver cette table et ses données.

Validation : 34 tests du module (formulaire, véhicules, profils, calculs, PDF et requêtes) ; 46 assertions SQL dans `supabase/tests/expense_personal_vehicles_test.sql` avec véritables rôles Admin/Direction/Armement/Capitaine/Marin, deuxième société, propriété immuable, accès anonyme/inactif et conservation d'une note émise. Les fixtures SQL sont intégralement annulées. Aucun faux document n'est envoyé à la comptabilité.

## Parcours

Le module **Achats → Notes de frais** (`/modules/expenseNotes`) reprend NDF : dépenses, indemnités kilométriques, pièces JPG/PNG/WebP/PDF et dossier PDF réunissant les justificatifs puis le récapitulatif.

- Marin, Capitaine et Armement consultent les notes créées depuis leur compte. Le nom d'émetteur déclaré est modifiable sans modifier le compte créateur utilisé pour les droits d'accès.
- Admin et Direction consultent toutes les notes émises de leur société active, regroupées par navire puis par émetteur, avec filtres cumulables navire/personne et recherche.
- « Hors navire » couvre l'armement, le chantier et les autres dépenses à terre.
- L'émetteur est présélectionné à partir du personnel lié au compte ; à défaut, le nom du compte est proposé en saisie libre. Le navire vient de l'affectation actuelle lorsqu'elle est disponible. Les deux champs sont modifiables.
- Le bouton **Paramétrage**, réservé à Admin, permet d'ajouter, renommer et retirer les moyens de paiement et de sélectionner la carte proposée par défaut. Les listes de navires et de personnes proviennent des référentiels SeaPilot. Les libellés historiques sont conservés sur chaque note.
- La règle métier du projet NDF est conservée : 0,606 €/km, maximum 100 € par déplacement thermique/hybride, montant saisi pour l'électrique, plus péages. Il ne s'agit pas d'une présentation du barème fiscal légal. Le serveur recalcule le total.

## Données et droits

Migration : `20260917092601_expense_notes.sql`.

`expense_notes` conserve le créateur immuable (`created_by`, `creator_name`), l'émetteur choisi (`issuer_person_id`, `issuer_name`), le navire, les montants et les détails kilométriques. La RLS impose société active + adhésion active + compte créateur ; seuls Admin/Direction ont une lecture élargie aux notes émises de cette société. Le changement de libellé d'émetteur n'étend jamais les accès.

`expense_note_settings` est lisible dans la société et modifiable uniquement par Admin. Le RPC `expense_note_people` expose seulement les identifiants et noms des personnes en poste dans la société pour le choix de l'émetteur, sans ouvrir les dossiers RH. Son indicateur `is_current` désigne la personne liée au compte connecté, et non son statut d'emploi.

Le bucket privé `expense-note-pdfs` suit les mêmes règles de lecture. Un PDF peut être téléversé uniquement sur le chemin calculé par le serveur pour une note en préparation du compte connecté. Les documents émis ne peuvent être remplacés ni supprimés par les utilisateurs. Le client ne peut modifier ni le créateur, ni les montants enregistrés, ni l'état de livraison.

L'émission se fait en trois étapes : préparation en base, création/téléversement du PDF, puis passage à `issued` après contrôle des métadonnées du document privé. La migration `20261015073507_expense_note_blob_issuance.sql`, à appliquer après `20261014163046_document_blob_private_storage.sql`, fait reconnaître les PDF Blob vérifiés par le déclencheur d'émission via `document_blob_private.objects()`. Une correspondance Blob désactivée interdit le repli vers un ancien objet Storage ; les PDF historiques sans correspondance Blob restent reconnus. Le formulaire conserve son UUID pendant les reprises réseau pour éviter une double émission. Les préparations interrompues restent invisibles dans l'historique des notes émises ; elles peuvent être nettoyées ultérieurement après vérification. Aucune ancienne note n'est importée : le projet NDF d'origine ne contient pas de base d'historique.

## Envoi comptable

Déployer `supabase/functions/expense-note-send` avec validation JWT activée et son `deno.json`. La fonction vérifie le compte puis lit la note/PDF via les règles RLS du demandeur. La clé de service n'est utilisée qu'après cette vérification pour consulter la correspondance historique Drive, verrouiller et enregistrer le résultat de transmission.

Depuis la migration des documents privés, le serveur demande un lien neuf à
`https://sea-pilot-ten.vercel.app/api/documents` avec le JWT exact du demandeur,
après authentification et lecture RLS de la note émise. Le fournisseur Blob reçoit
uniquement le lien signé, sans JWT ni clé de service. Le lecteur borne le flux à
4 000 000 octets et contrôle le domaine privé, le chemin de l'objet, le MIME PDF,
la taille, la signature `%PDF-` et le SHA-256 enregistré avant de verrouiller l'envoi.
Un refus, une erreur réseau ou un contenu altéré interrompt la transmission.

Seul le refus de recherche explicite `404 / DOCUMENT_NOT_FOUND` ouvre le lecteur
historique : correspondance Drive vérifiée en priorité, puis Storage uniquement
si aucune correspondance Drive n'existe. Le lecteur Drive de la version serveur 6
déjà déployée est conservé ; une correspondance désactivée ou une lecture Drive
refusée n'ouvre jamais un téléchargement Storage. L'index inclut à nouveau son
lecteur et sa configuration de courtier existante. Aucun secret Blob supplémentaire
n'est requis dans Supabase, aucun document source n'est remplacé.

Pour déployer le service serveur, inclure `index.ts`, `handler.ts`, `mailer.ts`, `blobPdf.ts`,
`deno.json` et leurs dépendances `../document-drive/googleDrive.ts` et
`../_shared/expenseNoteReference.ts`, en conservant
`verify_jwt = true`. Livrer d'abord l'API documentaire Vercel. La vérification de
routage du service déployé se limite à une requête anonyme refusée ; ne pas appeler
le traitement authentifié sur une note réelle pour tester un envoi.

La fonction envoie directement le PDF archivé par SMTP Gmail avec TLS sur `smtp.gmail.com:465`, via Nodemailer 10.1.7 épinglé dans `deno.json` et les dépendances de recette pnpm. Les scripts de dépendance restent bloqués. Le site Netlify `bbtm-ndfv2`, supprimé par son propriétaire, n'est plus utilisé.

L'expéditeur est toujours le compte `christophe@bbtm.fr`, quel que soit le créateur ou l'émetteur déclaré de la note. Le navigateur transmet uniquement la référence de note ; il ne choisit jamais l'expéditeur, le destinataire, le serveur SMTP ou le PDF. Le destinataire comptable historique est conservé dans la configuration serveur : `factures+cBBT-0584b1@m.inexweb.fr`.

Configurer uniquement dans **Supabase → Edge Functions → Secrets** :

- `NDF_EMAIL_USER` : `christophe@bbtm.fr` (configuré sur le projet lié).
- `NDF_EMAIL_TO` : le destinataire Inexweb ci-dessus (configuré sur le projet lié).
- `NDF_EMAIL_APP_PASSWORD` : nouveau mot de passe d'application Google du compte expéditeur. Ne jamais utiliser son mot de passe habituel, le préfixer avec `VITE_`, le commettre ou le transmettre dans un chat.

Le propriétaire doit créer le mot de passe dans [Google → Mots de passe des applications](https://myaccount.google.com/apppasswords), avec la validation en deux étapes activée, puis le saisir directement dans [les secrets du projet SeaPilot](https://supabase.com/dashboard/project/szlvyrrmvdvhzixilymh/functions/secrets). Si cette option Google n'est pas disponible, l'administrateur Workspace doit vérifier les règles du compte ; aucun identifiant ne peut être récupéré du site Netlify supprimé. Voir [l'aide Google](https://support.google.com/accounts/answer/185833?hl=fr).

Une configuration absente ou invalide est refusée avant lecture du PDF, verrouillage et modification de la note. Le message demande de configurer l'envoi SeaPilot ; aucune tentative comptable n'est lancée. Les secrets ne sont jamais renvoyés au navigateur ni repris dans les messages d'erreur SMTP.

Limites conservées : 20 justificatifs, 15 Mo par fichier source, 50 Mo cumulés avant conversion, et **4 Mo pour le PDF final**. Les photos sont orientées par le décodeur navigateur, réduites à 1 600 pixels et compressées. Aucun PDF/base64 n'est envoyé à une API relais.

États : `pending`, `sending`, `sent`, `failed`, `unknown`. Une erreur d'envoi ne supprime pas une note émise. Les refus SMTP certains avant acceptation permettent une reprise ; un délai dépassé ou une erreur ambiguë impose une vérification de réception. Le verrou d'envoi empêche les transmissions concurrentes. Le délai de réponse de 35 secondes ne garantit pas l'annulation du message : une confirmation peut encore arriver ensuite, tandis que le délai d'inactivité SMTP est borné à 25 secondes. Un résultat `unknown` ou un verrou resté `sending` doit être rapproché des éléments envoyés Gmail et d'Inexweb avant correction administrative de son statut, afin de ne pas créer une double pièce comptable. Les neuf notes `failed` constatées le 21 octobre restent disponibles pour une reprise manuelle après configuration ; aucune n'est retransmise automatiquement.

## Vérification

- Tests React avec fixtures distinctes Admin, Direction, Armement, Capitaine et Marin ; aucune vue simulée de la session de l'administrateur ne sert de preuve de droits.
- `supabase/tests/expense_notes_access_test.sql` : transaction annulée en fin de test ; vérifie les cinq rôles, une deuxième société, les PDF privés, l'émetteur modifiable, le créateur immuable, le paramétrage et les calculs serveur.
- `supabase/tests/expense_note_blob_issuance_test.sql` : comptes authentifiés distincts pour les cinq profils et une deuxième société ; émission depuis un PDF Blob vérifié, compatibilité Storage historique, refus sans PDF ou avec une correspondance désactivée ou une autre référence. Toutes les fixtures sont annulées ; aucun envoi comptable n'est déclenché.
- `supabase/tests/expense_note_send.test.ts` : tests du service d'envoi avec mailer simulé (authentification, RLS, doublons, configuration absente avant toute mutation, succès, refus et résultats ambigus). Ils restent avec le serveur, exclu de l'artefact Vercel par `.vercelignore` ; ils sont exécutés par Vitest en local et en CI.
- `supabase/tests/expense_mailer.test.ts` : configuration, identité expéditeur, destinataire fixe, TLS, pièce jointe PDF et classification des erreurs SMTP. Les transports sont simulés ; la recette MIME réelle utilise un transport mémoire sans connexion SMTP.
- `supabase/tests/expense_blob_pdf.test.ts` : API et fournisseur entièrement simulés ; vérifie le JWT exact, les destinations privées, l'intégrité, les refus sans repli, la limite de 4 Mo et l'arrêt d'un flux bloqué. Aucun relais comptable ni service réel n'est appelé.
- Tests PDF réels pour l'ordre des pages, les fichiers invalides et les descriptions longues.
- Vérification visuelle sur ordinateur et mobile ; la préversion n'enregistre ni ne transmet de note.
- La réception d'un premier document réel dans Inexweb reste à constater en exploitation. Les tests automatisés n'envoient pas de faux justificatif à la comptabilité.

La régression d'émission Blob comporte 34 assertions et échoue sur le déclencheur précédent avec « Le PDF doit être enregistré avant émission. ». La suite historique conserve ses 55 assertions. Sur la base locale reconstruite pour cette recette, sa lecture Storage nécessite un `GRANT SELECT ON public.project_billing_documents TO authenticated` supplémentaire dans la transaction de test : une ancienne politique Storage référence cette table. Ce grant de recette est annulé avec les fixtures ; il ne fait pas partie du correctif de production.

## Déploiement et retour arrière

Appliquer la migration, déployer l'Edge Function, puis livrer le frontend. Vérifier le code HTTP 401 de la fonction sans session, l'ouverture du module authentifié et les permissions de navigation. Le contrôle Supabase de sécurité ne signale pas d'anomalie sur les objets de ce module.

Un retour arrière frontend est compatible avec les tables ajoutées. Conserver les données et les PDF émis ; masquer le module par les permissions de navigation si nécessaire.
