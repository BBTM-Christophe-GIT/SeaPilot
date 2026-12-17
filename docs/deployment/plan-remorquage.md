# Plan de remorquage

## Accès dans SeaPilot 3.148.0

Dans SeaPilot, ouvrir **Opérations → Plan de remorquage** avec un compte administrateur autorisé à accéder aux opérations en mer. Sur un déploiement de prévisualisation Vercel, ouvrir directement `/modules/towingPlan` et se connecter. Le reste de la démo publique utilise ses données fictives et ne présente pas le lien. Le paramètre de démonstration ne déverrouille pas cet écran.

## Préparer le dossier

1. Choisir le remorqueur. Son dessin et le document APAVE de la société se chargent automatiquement pour chaque administrateur, y compris sur un navigateur vierge.
2. Nommer le plan. Les deux inventaires viennent des registres du navire. Le schéma initial est un modèle sans sélection de matériel. **Orientation du SUROIT** propose 0° ou 180° (par défaut sur les nouveaux plans). Le choix et la position correspondante du repère fixe sont repris dans l’aperçu, chaque version et les deux exports. Les anciennes versions sans orientation gardent le sens d’origine.
3. Ouvrir les repères numérotés. La recherche porte sur la référence, la désignation, le type et le numéro de série. Un repère peut réunir deux matériels. Un matériel déjà affecté ne peut pas être ajouté ailleurs. Le dernier repère décrit le point fixe du navire. Sur le LANDEMER, ce repère (06 par défaut) reste à l’extrémité du câble sur le dessin de pont, même si sa numérotation change.
4. Utiliser **+** pour ajouter un repère intermédiaire. Sur chaque repère de la carte **Train de remorque**, les flèches déplacent l’élément vers le haut ou le bas dans sa ligne. La corbeille demande confirmation avant de retirer le repère du plan. Les registres restent intacts. Le point fixe reste en fin de train et la patte d’oie en tête, avec ses raccords. Le schéma, le tableau et les annexes reprennent le nouvel ordre. Un plan comporte au maximum dix repères.
5. Contrôler les détails, les valeurs et unités du tableau. Les précisions manuelles restent propres au plan et sont réinitialisées lors d’un changement de matériel. Le cartouche reprend le remorqueur, l’armateur, la date de création et la version. Le tableau de 131 × 53,5 mm reste en bas à droite.
6. **Enregistrer** ajoute une version au plan. **Nouveau plan** ouvre une série indépendante. La date de création est fixée au premier enregistrement, heure de Paris.
7. Vérifier les avertissements puis choisir **PDF unique** ou **PDF séparés**. Le second mode produit une archive ZIP.

La planche A3 paysage indique l’échelle commune des navires lorsque les deux longueurs et les dessins sont disponibles. Le train de remorque reste schématique. Confirmer les positions sur les plans de bord. Le module produit une préversion documentaire. Il ne valide ni le montage ni les caractéristiques mécaniques.

## Plans et versions par navire

**Plans du navire** ouvre la dernière version de chaque plan du remorqueur sélectionné. **Versions** regroupe les enregistrements par plan et distingue la version ouverte de la dernière enregistrée. Rechercher un nom actuel ou ancien, sélectionner le plan puis une version. **Actualiser** recharge la liste partagée sans modifier le brouillon. Une confirmation protège les changements en cours avant de changer de plan ou de navire.

- **Dupliquer** enregistre une copie du dessin et des modifications en cours sous un nouveau nom, en V01 avec sa propre date de création. Le plan de départ conserve ses versions enregistrées.
- **Renommer** crée une version pour un plan déjà enregistré. Les versions antérieures conservent leur nom.
- Pour reprendre une version antérieure, l’ouvrir puis choisir **Restaurer en V…**. Après confirmation, une nouvelle version reprend ce contenu sous le nom actuel du plan. Il est également possible de modifier le dessin avant d’enregistrer la version suivante ou de revenir à la dernière version.

## Dessins du navire et apparaux

Dans **Flotte → Fiche du navire → Dessins du navire**, enregistrer les vues en plan (dessus) et de profil (latérale). La vue en plan d’origine reste disponible pour chaque remorqueur tant qu’aucune vue personnalisée ne la remplace. Un administrateur ayant accès au module peut ouvrir le dernier enregistrement d’un plan directement depuis cette fiche.

Dans **Prévisualisation → Vues et apparaux**, choisir une vue ou les deux. L’option de profil devient disponible à l’ajout de son dessin. Cocher les équipements des cartes **Apparaux de levage** et **LSA**, sélectionner une lettre puis cliquer sur sa position dans chaque vue. Le clavier permet de déplacer la lettre par pas de 1 % avec les flèches et de 5 % avec Maj et les flèches. Vérifier les positions proposées avant export. La feuille accepte dix lettres, de A à J, dans un tableau indépendant.

Dans la fiche du navire, ouvrir **Apparaux de levage → Modifier** pour joindre le manuel de chaque treuil, du cabestan ou de la grue. Le manuel de la grue et son **Load Chart** sont deux PDF distincts. Dans **LSA → Modifier**, joindre le manuel du bossoir, même sans description. Chaque PDF est limité à 10 Mo. Enregistrer pour appliquer un ajout, un remplacement ou un retrait. Les documents se téléchargent depuis les cartes et restent associés à l’appareil quand les treuils sont renumérotés. Ils ne sont pas ajoutés aux annexes du plan.

Dans **Projets → Remorqués**, renseigner les dimensions ou joindre une vue en plan, une vue de profil ou les deux. Dans **Prévisualisation → Remorqué ou bouée**, saisir les premières lettres du nom, puis sélectionner la fiche et valider. Le catalogue et les sélecteurs de remorqués suivent l’ordre alphabétique français, avec « Barge 2 » avant « Barge 10 ».

Un schéma automatique complète chaque vue manquante si la longueur et la largeur sont utilisables. La vue en plan peut pivoter par quart de tour. L’aperçu et le PDF identifient les projections automatiques affichées et les caractéristiques inconnues. Vérifier la géométrie et placer les connexions sur chaque vue avec les plans de référence avant utilisation.

Chaque version conserve les dimensions, le tirant d’eau, les indicateurs d’étrave et de spuds et la version du tracé pour ses schémas automatiques. Les chemins des vues fournies restent inchangés. Pour reprendre des mesures corrigées ou une vue importée ultérieurement, sélectionner de nouveau le remorqué et enregistrer une nouvelle version. Voir [la gestion des dessins](vessel-gear-towed-drawings.md).

## Disposition du schéma

Dans **Connexions**, déplacer les points du remorqué et du remorqueur sur chaque vue. Le cordage, le câble ou la chaîne se prolonge jusqu’au bord des pièces et au point choisi. Chaque brin de patte d’oie reprend son propre matériau. Un pointillé indique une liaison dont le matériau reste à choisir.

En plan, la plaque pivote autour du trou de sortie selon la bissectrice des deux directions de connexion. Les axes des manilles suivent les trous. L’ouverture réglée ou calculée reste indépendante de cette rotation.

De profil, les deux brins se superposent. Une seule connexion **Patte d’oie** est déplaçable et le dessin reprend le matériau bâbord. Le tableau conserve les deux brins. Sur une ancienne version, le profil privilégie le point bâbord, puis le point tribord si seul ce dernier est renseigné. Déplacer la connexion réunit les deux points de profil sans modifier ceux de la vue en plan.

Dans **Prévisualisation**, les poignées et les outils sont directement disponibles. Les déplacements modifient le brouillon. **Agrandir** ouvre la feuille A3 complète. Sélectionner une ligne si le plan en possède plusieurs. Faire glisser une poignée ou sélectionner un élément et cliquer à l’endroit voulu. Les flèches déplacent la poignée de 0,25 mm sur la feuille, ou de 2 mm avec Maj. Le zoom facilite le placement précis.

- **Centrer sur le même axe** aligne le train, le remorqueur et le remorqué ou la bouée dans chaque vue. Plusieurs lignes se répartissent de part et d’autre de l’axe. Les navires et la plaque restent déplaçables horizontalement. Les connexions gardent leur position sur chaque dessin et restent réglables, même hors de l’axe. Désactiver le centrage rétablit les hauteurs manuelles. Enregistrer la version pour conserver ce réglage. L’aperçu et le PDF reprennent le même alignement.
- **Navires** déplace le remorqueur et le remorqué ou la bouée. Les dessins conservent un espace pour le train de remorque.
- **Connexions** permet de positionner le point de connexion du remorqueur. Côté remorqué, placer les deux points de la patte d’oie ou le point unique de la ligne. Chaque ligne a ses propres réglages. Les points suivent le dessin lors des changements de taille ou d’orientation.
- **Train de remorque** déplace la plaque triangulaire et les jonctions entre éléments. Pour modifier l’ouverture graphique, utiliser le curseur, les boutons ou saisir un angle de 1 à 179°. L’angle calculé et l’alerte de dépassement se fondent toujours sur les dimensions saisies. **Ouverture automatique** rétablit le tracé d’origine.

La vue du remorqué suit par défaut celle du remorqueur lorsque les deux dessins existent. **Vue du remorqué** permet de choisir indépendamment le plan, le profil ou les deux. En affichage double, le profil est encadré en haut à droite et occupe 30 % de la largeur utile du dessin. **Agrandir le profil** permet de régler ses connexions précisément. Le train reprend les mêmes accessoires que sur la vue en plan, avec un seul brin visible pour la patte d’oie. La bouée possède une silhouette de profil avec ligne de flottaison et œil de connexion. Les repères, l’angle, le tableau et les certificats ne sont comptés qu’une fois.

Dans **Prévisualisation → Connexions**, chaque point porte le nom de sa vue. Déplacer les points du profil et de la vue en plan indépendamment. **Rétablir les connexions de cette vue** agit sur la vue et la ligne sélectionnées. Pour régler les deux extrémités du train dans les deux vues, afficher le plan et le profil de chaque navire. Les vues automatiques du remorqué permettent aussi ce réglage. Chaque version conserve les points de connexion, même lorsqu’une vue est temporairement masquée.

Vérifier les deux longueurs hors tout en mètres, reprises des fiches lorsqu’elles sont disponibles. Une saisie dans **Prévisualisation** s’applique uniquement à ce plan. Recadrer les vues sur les extrémités de la coque avant import. Les marges faussent le rapport de longueur. La mention **Hors échelle** signale une longueur ou un dessin manquant. Pour conserver l’échelle sur papier, imprimer en A3 à 100 %.

Les modifications de disposition sont visibles immédiatement. **Réinitialiser** rétablit la disposition par défaut dans le brouillon. **Enregistrer** conserve les réglages dans une nouvelle version.

## Lignes, symboles et charges

**Symboles → Modifier les noms et les images** ouvre le catalogue de la société. Chaque administrateur peut renommer les neuf symboles de matériel (40 caractères maximum), importer une image PNG ou JPEG de 5 Mo maximum et restaurer le nom ou le dessin d’origine séparément. Préférer un dessin horizontal sur fond transparent. Les marges transparentes sont retirées. **Enregistrer les noms et images** applique cette présentation au plan en cours et aux nouveaux plans de la société. Enregistrer ensuite une version du plan pour conserver ce choix. Le nom saisi librement sur un repère reste prioritaire.

Le symbole **Cordage** reprend la tresse claire de l’aussière. Le câble acier reprend les torons gris. Le Dyneema est disponible en tresse bleue ou avec boucle. **Assembler la patte d’oie** permet de choisir la variante de chaque brin et de la sortie. Sur un brin, la boucle se place côté remorqué. Sur une ligne droite, elle se place côté remorqueur. Pour les matériaux continus, le motif se répète selon la longueur disponible. La boucle et sa tresse suivent le même axe. Le diamètre graphique commun aux motifs d’origine est de 1,9 mm sur la feuille A3, indépendamment du diamètre réel du matériel.

La géométrie des brins et les perçages de la plaque restent liés aux raccords. Si la patte d’oie possède une image personnalisée, elle accompagne le numéro de l’accolade et figure dans la légende. Sur les manilles assemblées, l’axe reste centré sur son perçage. Confirmer visuellement l’alignement après tout remplacement d’image.

Chaque version de plan mémorise le numéro du catalogue utilisé. Les plans antérieurs aux personnalisations utilisent les symboles intégrés. Pour reprendre la dernière présentation sur un ancien plan, choisir **Appliquer les symboles actuels**, puis enregistrer une nouvelle version.

Le repère 01, centré au-dessus d’une accolade, désigne les deux brins de la patte d’oie. La légende présente une seule fois chaque symbole dessiné sur les différentes lignes, y compris les matériaux des brins. Avec une patte d’oie, la plaque triangulaire reste dessinée et conserve son éventuel repère dans le tableau, sans entrée distincte dans la légende. La manille est représentée par un corps en lyre et un axe à tête percée dans le sélecteur, la légende et le plan.

**Ajouter une ligne** crée une ligne indépendante et son premier repère. Le bouton **+** complète la ligne sélectionnée. L’A3 accueille trois lignes et dix repères numérotés en tout. Les annexes suivent la numérotation continue. Supprimer une ligne retire ses éléments de cette composition et libère le matériel pour une autre ligne.

**Prévisualisation → Symboles** associe un dessin à chaque catégorie de levage ou de remorque, y compris les catégories personnalisées du levage. La correspondance est commune aux administrateurs de la société. Elle s’applique au premier matériel sélectionné pour le repère. Un autre symbole peut être choisi pour ce repère uniquement. La patte d’oie se place en tête de ligne. La plaque triangulaire est une pièce distincte. La légende imprimée explicite la convention graphique locale. [ISO 1964](https://www.iso.org/standard/6692.html) décrit les symboles des plans d’ensemble des navires. Aucune conformité normative des pictogrammes du train de remorque n’est revendiquée.

Chaque repère reprend la CMU et la [charge de rupture minimale documentée](lifting-minimum-breaking-load.md) de ses pièces. Un tiret indique une valeur inconnue. La CMU de deux pièces n’est pas additionnée. Un coefficient ne s’applique qu’au modèle et à la configuration documentés par le fabricant. Voir par exemple [la fiche technique d’une manille Green Pin](https://www.greenpin.com/fr/product/green-pinr-manille-droite-fn).

## Angle de la patte d’oie

Dans l’aperçu et les PDF, le milieu de l’axe de chaque manille coïncide avec le centre de son perçage. L’axe reste perpendiculaire au brin ou à la liaison de sortie lorsque l’angle de la patte d’oie change.

Chaque patte d’oie montre une plaque triangulaire à trois perçages à la jonction de ses deux brins. **Assembler la patte d’oie** permet de choisir indépendamment chaque brin et la liaison de sortie, ainsi que les manilles aux trois raccords. Cocher **Identifier la plaque** pour lui attribuer sa propre ligne dans le tableau et l’associer à un accessoire. Une plaque dessinée sans référence ne constitue pas un matériel certifié. La sortie peut aussi rejoindre directement le reste du train. Le premier repère rassemble les deux brins, dans l’ordre bâbord puis tribord. Les raccords ajoutés reçoivent leurs propres repères.

Pour deux brins tendus rectilignes de longueurs utiles a et b et une distance d entre les deux points de connexion, l’angle inclus au sommet vaut `acos((a² + b² − d²) / (2ab)) × 180 / π`. Les trois dimensions doivent former un triangle strict. Avec des brins de 12 m et des points de connexion distants de 12 m, le résultat est 60°. L’angle est indiqué en degrés sur le schéma hors échelle. Le calcul géométrique ne modélise ni la flèche, ni l’allongement en service, ni les efforts dynamiques.

Le [rapport du Transport Safety Investigation Bureau de Singapour, note 61](https://www.mot.gov.sg/docs/default-source/default-document-library/capsize-of-barge-cb100-01-towed-by-asl-osprey-off-the-indian-coast.pdf#page=34) cite une plage usuelle de 45° à 60° selon DNV-ST-N001. La limite du montage doit être établie pour le matériel et les points de connexion concernés. L’éditeur ne fixe aucune limite par défaut. Il signale les dépassements de la limite saisie dans l’éditeur, sur la planche et avant l’export.

## Contenu et traçabilité

- Le tableau de la première page correspond aux repères du schéma. Les certificats PDF, PNG ou JPEG de la génération courante sont annexés dans l’ordre des repères. Les pages de certificat portent leur numéro dans un bandeau ajouté hors du contenu.
- Le dernier registre des accessoires publié est joint. Les lignes identifiées sans ambiguïté dans une copie du rapport SeaPilot sont surlignées et portent le numéro du plan dans une pastille bleue à gauche de l’ID. Si le rapport est absent, non reconnu ou ne permet pas de retrouver tous les éléments, un inventaire surligné complète le dossier. Le document APAVE vient en dernier.
- Une pièce manquante est signalée. Un changement de navire, de matériel, de génération, d’affectation ou de pièces pendant l’export, ou l’échec du téléchargement d’une pièce annoncée, interrompt la génération. Recharger et contrôler les pièces avant de réessayer.
- L’historique conserve la composition du plan. Les pièces sont recherchées à nouveau à l’export. Pour conserver un dossier exact, archiver le PDF ou le ZIP produit. Les copies assemblées et annotées ne se substituent pas aux originaux signés.
- Les deux légendes sont centrées sous leurs dessins sur la même ligne. Le dessin du navire et le document APAVE sont relus avant chaque export. Si une pièce a changé depuis l’aperçu, recharger le plan avant d’exporter.
- Les fichiers de l’ancien kit local sont ignorés. Aucun accès à IndexedDB n’est nécessaire pour charger les pièces.

## Déploiement

Pour la version 3.146.0, appliquer `20261217110939_project_towed_profile_drawings.sql` avant la publication du client. Vérifier `supabase/tests/project_towed_drawings_test.sql` sur une base de test. La migration classe les dessins existants comme vues en plan et conserve l’ancienne fonction de dépôt. Chaque version du plan mémorise ses vues, ses longueurs et sa disposition dans son contenu JSON.

Avant de publier la version 3.144.0, appliquer `20261217094000_towing_rope_symbols.sql` et exécuter `supabase/tests/towing_plan_versions_test.sql`. La migration autorise le choix `dyneema_eye` et crée le catalogue versionné `towing_symbol_catalogs`. Ses lignes sont accessibles en lecture et en insertion aux seuls administrateurs de la société. Une révision concurrente entraîne un conflit sans écrasement. Les dessins personnalisés sont conservés dans le catalogue et les versions de plan référencent leur révision.

Appliquer également `20261217100000_vessel_gear_manuals.sql` et exécuter `supabase/tests/vessel_gear_test.sql`. Les documents du navire sont enregistrés avec sa fiche et contrôlés par les mêmes droits que le Load Chart. Chaque manuel est référencé par l’identifiant stable de l’appareil ou par la clé `davit` pour le bossoir. Une référence ne peut être transférée à un autre appareil. Le retrait détache le document de la fiche et conserve le fichier dans le stockage privé.

Pour la version 3.143.0, appliquer dans l’ordre les migrations 20261217080001 à 20261217080004 après les deux migrations de décembre du module initial. Elles ajoutent la CRM, les dessins des remorqués, les correspondances de symboles et les équipements et dessins par navire. La table `towing_category_symbols` est protégée par société et réservée aux administrateurs. Les anciens plans restent lisibles. Exécuter les tests SQL `lifting_minimum_breaking_load_test`, `project_towed_drawings_test`, `towing_plan_versions_test` et `vessel_gear_test`.

Appliquer la migration `20261216145959_towing_plan_versions.sql` avant la mise en service. Les versions partagées sont limitées aux administrateurs de la société et aux trois remorqueurs actifs. La lecture est contrôlée par RLS, les nouvelles versions passent par `save_towing_plan_version`. Les mises à jour et suppressions directes sont interdites. Deux écritures concurrentes sur la même version produisent un seul ajout et un conflit PT409.

La migration `20261216151852_towing_plan_assets.sql` crée le stockage privé des quatre ressources fixes. Les administrateurs passent par `get_towing_plan_assets(p_vessel_id)`. La société active, le profil et l’affectation du remorqueur sont vérifiés en base. Le navigateur n’envoie ni identifiant de société ni clé de document. Les rôles applicatifs n’ont aucun droit direct sur la table.

Pour l’installation dans une nouvelle société, provisionner les quatre lignes de `private.towing_plan_assets` avec le rôle propriétaire dans une transaction. Utiliser les paramètres liés `company_id`, `asset_key` et `content` (octets du fichier). Les clés `landemer`, `le rozel` et `suroit` désignent les PNG d’origine, avant toute rotation. La clé `apave` désigne le PDF commun. La taille maximale est de 2 Mio par pièce. Comparer les empreintes SHA-256 des octets enregistrés aux originaux avant validation. Ces fichiers restent hors du dépôt public et de ses migrations. Une restauration de la base doit conserver ces quatre lignes.

En prévisualisation Vercel uniquement, si la table est absente, l’application vérifie à nouveau la session, le profil administrateur et le périmètre des navires avant de proposer un historique local. Le bandeau l’indique. Cet historique local n’est pas synchronisé avec la base lors du déploiement. Un refus de permission ou une erreur réseau ne déclenche jamais ce mode.

## Recette

- Exécuter `pnpm test src/features/towingPlan/ src/features/shell/AppShellSeaOperationsNavigation.test.tsx src/App.test.tsx`, `pnpm check:design` et `pnpm build`.
- Rejouer les migrations locales et `supabase/tests/towing_plan_versions_test.sql` pour les cinq profils. Contrôler l’isolation des sociétés et des navires, les conflits et la date de création.
- Vérifier sur ordinateur et mobile le chargement automatique dans deux sessions administrateur vierges, la sélection, la sauvegarde, la réouverture d’une ancienne version et les exports avec et sans pièces disponibles.
