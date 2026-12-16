# Plan de remorquage

## Accès depuis SeaPilot 3.142.9

Dans SeaPilot, ouvrir **Opérations → Plan de remorquage** avec un compte administrateur autorisé à accéder aux opérations en mer. Sur un déploiement de prévisualisation Vercel, ouvrir directement `/modules/towingPlan` et se connecter. Le reste de la démo publique utilise ses données fictives et ne présente pas le lien. Le paramètre de démonstration ne déverrouille pas cet écran.

## Préparer le dossier

1. Dans **Importer les sources**, choisir le ZIP privé contenant à la racine `LE ROZEL.png`, `SUROIT.png`, `LANDEMER.png` et `APAVE.pdf`. Le dessin du LANDEMER est facultatif pour les kits antérieurs. On peut aussi remplacer séparément le dessin du navire actif et le document APAVE commun.
2. Choisir le remorqueur et nommer le plan. Les deux inventaires viennent des registres du navire. Le schéma initial est un modèle sans sélection de matériel. Importer le dessin du SUROIT dans son orientation d’origine. **Orientation du SUROIT** propose 0° ou 180° (par défaut sur les nouveaux plans). Le choix et la position correspondante du repère fixe sont repris dans l’aperçu, chaque version et les deux exports. Les anciennes versions sans orientation gardent le sens d’origine.
3. Ouvrir les repères numérotés. La recherche porte sur la référence, la désignation, le type et le numéro de série. Un repère peut réunir deux matériels. Un matériel déjà affecté ne peut pas être ajouté ailleurs. Le dernier repère décrit le point fixe du navire.
4. Utiliser **+** pour ajouter un repère intermédiaire. Les flèches du dialogue déplacent les repères intermédiaires et actualisent la numérotation sur le plan, dans le tableau et en annexe. Un plan comporte au maximum dix repères.
5. Contrôler les détails, les valeurs et unités du tableau. Les précisions manuelles restent propres au plan et sont réinitialisées lors d’un changement de matériel. Le cartouche reprend le remorqueur, l’armateur, la date de création et la version. Le tableau de 131 × 53,5 mm reste en bas à droite.
6. **Enregistrer** ajoute une version. **Versions** ouvre les plans du navire et leurs versions antérieures. Toute modification crée la version suivante du même plan, y compris si elle part d’une ancienne version. **Nouveau plan** ouvre une série indépendante. La date de création est fixée au premier enregistrement, heure de Paris.
7. Vérifier les avertissements puis choisir **PDF unique** ou **PDF séparés**. Le second mode produit une archive ZIP.

La planche A3 paysage est hors échelle. Les positions dessinées sont indicatives et doivent être confirmées sur les plans de bord. Le module produit une préversion documentaire. Il ne valide ni le montage ni les caractéristiques mécaniques.

## Contenu et traçabilité

- Le tableau de la première page correspond aux repères du schéma. Les certificats PDF, PNG ou JPEG de la génération courante sont annexés dans l’ordre des repères. Les pages de certificat portent leur numéro dans un bandeau ajouté hors du contenu.
- Le dernier registre des accessoires publié est joint. Les lignes identifiées sans ambiguïté dans une copie du rapport SeaPilot sont surlignées et portent le numéro du plan dans une pastille bleue à gauche de l’ID. Si le rapport est absent, non reconnu ou ne permet pas de retrouver tous les éléments, un inventaire surligné complète le dossier. Le document APAVE vient en dernier.
- Une pièce manquante est signalée. Un changement de navire, de matériel, de génération, d’affectation ou de pièces pendant l’export, ou l’échec du téléchargement d’une pièce annoncée, interrompt la génération. Recharger et contrôler les pièces avant de réessayer.
- L’historique conserve la composition du plan. Les pièces sont recherchées à nouveau à l’export. Pour conserver un dossier exact, archiver le PDF ou le ZIP produit. Les copies assemblées et annotées ne se substituent pas aux originaux signés.
- Les documents privés sont conservés dans IndexedDB sur le navigateur et l’origine utilisés par le compte. Importer à nouveau le kit sur un autre navigateur ou domaine. Utiliser un profil de navigateur individuel et conserver les sources en lieu sûr. Aucun dessin, certificat client ou document APAVE ne doit entrer dans le dépôt public.

## Déploiement

Appliquer la migration `20261216145959_towing_plan_versions.sql` avant la mise en service. Les versions partagées sont limitées aux administrateurs de la société et aux trois remorqueurs actifs. La lecture est contrôlée par RLS, les nouvelles versions passent par `save_towing_plan_version`. Les mises à jour et suppressions directes sont interdites. Deux écritures concurrentes sur la même version produisent un seul ajout et un conflit PT409.

En prévisualisation Vercel uniquement, si la table est absente, l’application vérifie à nouveau la session, le profil administrateur et le périmètre des navires avant de proposer un historique local. Le bandeau l’indique. Cet historique local n’est pas synchronisé avec la base lors du déploiement. Un refus de permission ou une erreur réseau ne déclenche jamais ce mode.

## Recette

- Exécuter `pnpm test src/features/towingPlan/ src/features/shell/AppShellSeaOperationsNavigation.test.tsx src/App.test.tsx`, `pnpm check:design` et `pnpm build`.
- Rejouer les migrations locales et `supabase/tests/towing_plan_versions_test.sql` pour les cinq profils. Contrôler l’isolation des sociétés et des navires, les conflits et la date de création.
- Vérifier sur ordinateur et mobile l’import privé, la sélection, la sauvegarde, la réouverture d’une ancienne version et les exports avec et sans pièces disponibles.
