# Plan de remorquage

## Accès dans SeaPilot 3.154.0

Dans SeaPilot, ouvrir **Opérations → Plan de remorquage** avec un compte administrateur autorisé à accéder aux opérations en mer. Sur un déploiement de prévisualisation Vercel, ouvrir directement `/modules/towingPlan` et se connecter. Le reste de la démo publique utilise ses données fictives et ne présente pas le lien. Le paramètre de démonstration ne déverrouille pas cet écran.

## Préparer le dossier

1. Choisir le remorqueur. Son dessin et le document APAVE de la société se chargent automatiquement pour chaque administrateur, y compris sur un navigateur vierge.
2. Nommer le plan. Les deux inventaires viennent des registres du navire. Le schéma initial est un modèle sans sélection de matériel. Dans **Outils de conception → Vues**, choisir l’orientation du SUROIT à 0° ou à 180° (valeur par défaut des nouveaux plans). Le choix et la position correspondante du repère fixe sont repris dans l’aperçu, chaque version et les deux exports. Les anciennes versions sans orientation gardent le sens d’origine.
3. Dans **Outils de conception → Train de remorque**, ouvrir les repères numérotés. La recherche porte sur la référence, la désignation, le type et le numéro de série. Un repère peut réunir deux matériels. Un matériel déjà affecté ne peut pas être ajouté ailleurs. Le dernier repère décrit le point fixe du navire. Sur le LANDEMER, ce repère (06 par défaut) reste à l’extrémité du câble sur le dessin de pont, même si sa numérotation change.
4. Utiliser **+** pour ajouter un repère intermédiaire. Sur chaque repère, les flèches déplacent l’élément vers le haut ou le bas dans sa ligne. La corbeille demande confirmation avant de retirer le repère du plan. Les registres restent intacts. Le point fixe reste en fin de train et la patte d’oie en tête, avec ses raccords. Le schéma, le tableau et les annexes reprennent le nouvel ordre. Chaque remorqueur dispose de dix repères au maximum, point fixe compris.
5. Contrôler les détails, les valeurs et unités du tableau. Les précisions manuelles restent propres au plan et sont réinitialisées lors d’un changement de matériel. Le cartouche reprend le remorqueur, l’armateur, la date de création et la version. Le tableau de 131 × 53,5 mm reste en bas à droite.
6. **Enregistrer** ajoute une version au plan. **Nouveau plan** ouvre une série indépendante. La date de création est fixée au premier enregistrement, heure de Paris.
7. Vérifier les avertissements puis choisir **PDF unique** ou **PDF séparés**. Le second mode produit une archive ZIP.

La planche A3 paysage indique l’échelle commune des navires lorsque les deux longueurs et les dessins sont disponibles. Le train de remorque reste schématique. Confirmer les positions sur les plans de bord. Le module produit une préversion documentaire. Il ne valide ni le montage ni les caractéristiques mécaniques.

## Plans et versions par navire

Un administrateur peut choisir dans **Versions** la version à afficher par défaut pour chaque navire en cliquant sur l’étoile. Ce choix est partagé avec les autres administrateurs et s’applique aussi depuis la fiche navire. À défaut de choix, le module ouvre la dernière version active du plan le plus récent. Si le navire ne dispose d’aucun plan, il propose un dessin vierge.

**Plans du navire** ouvre la version épinglée du plan choisi ou sa dernière version. **Versions** permet de rechercher un plan ou un titre de version. **Actualiser** recharge la liste partagée sans modifier le brouillon. Une confirmation protège les changements en cours avant de changer de plan ou de navire.

- **Dupliquer** enregistre une copie du dessin et des modifications en cours sous un nouveau nom, en V01 avec sa propre date de création. Le plan de départ conserve ses versions enregistrées.
- **Renommer le plan** modifie le nom dans les listes. **Renommer la version** modifie son titre sur le dessin et le PDF. Ces deux opérations conservent les numéros.
- **Ouvrir pour modifier** charge la version dans l’éditeur. Après une modification, **Mettre à jour V…** remplace son contenu après confirmation. **Enregistrer V…** ajoute une version et conserve la précédente. Une étoile reste associée à sa version.
- **Supprimer** retire une version ou l’ensemble du plan après confirmation. Les données restent en base pour conserver les numéros attribués. La suppression de la version par défaut rétablit l’ouverture automatique du dernier plan disponible.
- Pour reprendre une version antérieure, l’ouvrir puis choisir **Restaurer en V…**. Après confirmation, une nouvelle version reprend ce contenu sous le nom actuel du plan. Il est également possible de modifier le dessin avant d’enregistrer la version suivante ou de revenir à la dernière version.

Les plans créés avant la version 3.149.0 s’ouvrent en ligne, sans quai. Les deux longueurs d’une ancienne patte d’oie asymétrique restent visibles et inchangées jusqu’à la saisie d’une longueur commune.

## Outils de conception

Déployer les sections utiles pour composer le plan. Les modifications apparaissent directement dans **Prévisualisation**, où l’on déplace les navires, les connexions, les jonctions et les repères des apparaux.

| Section | Utilisation |
| --- | --- |
| **Train de remorque** | Composer les lignes et la patte d’oie, réorganiser les repères et ouvrir **Symboles**. |
| **Vues** | Choisir les **Vues du remorqueur**, l’orientation du SUROIT et la **Vue du remorqué**. |
| **Apparaux de levage** | Cocher les **Équipements à afficher** et sélectionner le **Repère à placer**. |
| **Remorqué** | Rechercher un remorqué ou choisir une bouée, contrôler les longueurs et régler la **Position du remorqueur**. |
| **Deuxième remorqueur** | Sélectionner un autre navire de la flotte ou un générique, régler sa position et créer son train si nécessaire. |
| **Quai** | Choisir le côté, l’espacement des bollards et le niveau des ponts sur les profils importés. |

## Dessins du navire et apparaux

Dans **Flotte → Fiche du navire → Dessins du navire**, enregistrer les vues en plan (dessus) et de profil (latérale). La vue en plan d’origine reste disponible pour chaque remorqueur tant qu’aucune vue personnalisée ne la remplace. Un administrateur ayant accès au module peut ouvrir le dernier enregistrement d’un plan directement depuis cette fiche.

Dans **Outils de conception → Vues**, choisir la vue en plan, le profil ou les deux. Le profil nécessite un dessin dans la fiche du remorqueur. Si les dessins de la fiche ont changé, **Utiliser les dessins actuels** les reprend dans le brouillon. Vérifier ensuite les positions.

Dans **Apparaux de levage**, cocher les équipements à représenter, y compris le bossoir de la carte **LSA** si nécessaire. La feuille accepte dix lettres, de A à J, dans un tableau indépendant. Choisir le **Repère à placer**, puis cliquer sur sa position dans chaque vue de **Prévisualisation**. Pour le déplacer plus tard, utiliser **Apparaux**. Les flèches du clavier permettent d’affiner la position.

Dans la fiche du navire, ouvrir **Apparaux de levage → Modifier** pour joindre le manuel de chaque treuil, du cabestan ou de la grue. Le manuel de la grue et son **Load Chart** sont deux PDF distincts. Dans **LSA → Modifier**, joindre le manuel du bossoir, même sans description. Chaque PDF est limité à 10 Mo. Enregistrer pour appliquer un ajout, un remplacement ou un retrait. Les documents se téléchargent depuis les cartes et restent associés à l’appareil quand les treuils sont renumérotés. Ils ne sont pas ajoutés aux annexes du plan.

Dans **Projets → Remorqués**, renseigner les dimensions ou joindre une vue en plan, une vue de profil ou les deux. Dans **Outils de conception → Remorqué**, saisir les premières lettres du nom dans **Rechercher un remorqué**, puis sélectionner la fiche dans **Élément à gauche du plan**. La sélection s’applique immédiatement. Le catalogue et les sélecteurs suivent l’ordre alphabétique français, avec « Barge 2 » avant « Barge 10 ». Choisir **Bouée** pour placer une bouée et la nommer, ou **Aucun** pour retirer l’élément.

Un schéma automatique complète chaque vue manquante si la longueur et la largeur sont utilisables. En ligne, la vue en plan peut pivoter par quart de tour. L’aperçu et le PDF identifient les projections automatiques affichées et les caractéristiques inconnues. Vérifier la géométrie et placer les connexions sur chaque vue avec les plans de référence avant utilisation.

Chaque version conserve les dimensions, le tirant d’eau, les indicateurs d’étrave et de spuds et la version du tracé pour ses schémas automatiques. Les chemins des vues fournies restent inchangés. Pour reprendre des mesures corrigées ou une vue importée ultérieurement, sélectionner de nouveau le remorqué et enregistrer une nouvelle version. Voir [la gestion des dessins](vessel-gear-towed-drawings.md).

## Disposition du schéma

Dans **Connexions**, déplacer les points du remorqué et du remorqueur sur chaque vue. Le cordage, le câble ou la chaîne se prolonge jusqu’au bord des pièces et au point choisi. Chaque brin de patte d’oie reprend son propre matériau. Un pointillé indique une liaison dont le matériau reste à choisir.

En plan, la plaque pivote autour du trou de sortie selon la bissectrice des deux directions de connexion. Les axes des manilles suivent les trous. L’ouverture réglée ou calculée reste indépendante de cette rotation.

De profil, les deux brins se superposent. Une seule connexion **Patte d’oie** est déplaçable et le dessin reprend le matériau bâbord. Le tableau conserve les deux brins. Sur une ancienne version, le profil privilégie le point bâbord, puis le point tribord si seul ce dernier est renseigné. Déplacer la connexion réunit les deux points de profil sans modifier ceux de la vue en plan.

Dans **Prévisualisation**, les poignées et les outils sont directement disponibles. Les déplacements modifient le brouillon. **Agrandir** ouvre la feuille A3 complète. Sélectionner une ligne si le plan en possède plusieurs. Faire glisser une poignée ou sélectionner un élément et cliquer à l’endroit voulu. Les flèches déplacent la poignée de 0,25 mm sur la feuille, ou de 2 mm avec Maj. Le zoom facilite le placement précis.

- **Centrer sur le même axe** aligne le train, le remorqueur et le remorqué ou la bouée dans chaque vue. Plusieurs lignes se répartissent de part et d’autre de l’axe. Les navires et la plaque restent déplaçables horizontalement. Les connexions gardent leur position sur chaque dessin et restent réglables, même hors de l’axe. Désactiver le centrage rétablit les hauteurs manuelles. Enregistrer la version pour conserver ce réglage. L’aperçu et le PDF reprennent le même alignement.
- **Navires** déplace le remorqueur et le remorqué ou la bouée. En ligne, les dessins conservent un espace pour le train de remorque. À couple, le déplacement règle le décalage longitudinal.
- **Connexions** permet de positionner le point de connexion du remorqueur. Côté remorqué, placer les deux points de la patte d’oie ou le point unique de la ligne. Chaque ligne a ses propres réglages. Les points suivent le dessin lors des changements de taille ou d’orientation.
- **Train de remorque** déplace la pièce de jonction de la patte d’oie et les jonctions entre éléments. **Rétablir les positions de la ligne** remet la pièce de jonction, la hauteur et les jonctions de la ligne sélectionnée à leurs positions initiales dans ce mode.

La vue du remorqué suit par défaut celle du remorqueur lorsque les deux dessins existent. **Vue du remorqué** permet de choisir indépendamment le plan, le profil ou les deux. En affichage double, le profil est encadré en haut à droite et occupe 30 % de la largeur utile du dessin. Le bouton **Profil** permet de régler ses connexions précisément. Le train reprend les mêmes accessoires que sur la vue en plan, avec un seul brin visible pour la patte d’oie. La bouée possède une silhouette de profil avec ligne de flottaison et œil de connexion. Les repères, l’angle, le tableau et les certificats ne sont comptés qu’une fois.

Dans **Prévisualisation → Connexions**, les connexions du profil et de la vue en plan se déplacent indépendamment. En affichage double, chaque point porte le nom de sa vue. **Rétablir les connexions de cette vue** agit sur la vue et la ligne sélectionnées. Avec une seule vue, utiliser **Rétablir les positions de la ligne** dans ce même mode. Pour régler les deux extrémités du train dans les deux vues, afficher le plan et le profil de chaque navire. Les vues automatiques du remorqué permettent aussi ce réglage. Chaque version conserve les points de connexion, même lorsqu’une vue est temporairement masquée.

Vérifier les deux longueurs hors tout en mètres, reprises des fiches lorsqu’elles sont disponibles. Une saisie dans **Outils de conception → Remorqué** s’applique uniquement à ce plan. Recadrer les vues sur les extrémités de la coque avant import. Les marges faussent le rapport de longueur. La mention **Hors échelle** signale une longueur ou un dessin manquant. Pour conserver l’échelle sur papier, imprimer en A3 à 100 %.

**Réinitialiser** rétablit les positions par défaut et annule le décalage longitudinal. Le côté de la mise à couple et les réglages du quai sont conservés. Choisir **Enregistrer** pour créer une nouvelle version.

### Mettre le remorqueur en pousseur

Dans **Remorqué**, choisir un remorqué, puis régler **Position du remorqueur** sur **En pousseur**. La vue en plan présente le remorqueur à gauche et le remorqué à droite. Les deux coques sont en contact par défaut. Décocher **Coller le remorqueur au remorqué** pour saisir une distance en mètres. Contrôler les longueurs et les marges des dessins avant de lire l’échelle. Les schémas avec des dimensions manquantes restent indicatifs.

En pousseur, la feuille présente le train numéroté à droite dans une vue de détail distincte. Cette disposition ne crée aucune liaison fictive entre les coques. Choisir **En ligne** pour revenir à la traction et aux connexions éditables.

### Ajouter un deuxième remorqueur

Dans **Deuxième remorqueur**, sélectionner un autre navire BBTM ou **Générique · Remorqueur portuaire**. Le second navire est un élément du plan du premier. Il peut rester sans train, par exemple pour représenter une assistance à couple.

- Un navire de flotte reprend les dessins disponibles pour ce navire. Le plan conserve les références des fichiers privés sélectionnés. Une vue absente utilise une silhouette indicative.
- Le générique est un schéma original de remorqueur portuaire. Modifier son nom et vérifier ses dimensions indicatives de 28 × 11 m. Il ne représente aucun modèle commercial précis.
- Choisir le bord, le sens et le décalage. Le deuxième navire se déplace longitudinalement en vue en plan. En traction avec deux trains, les deux remorqueurs sont disposés sur deux rangées. En profil à quai, les trois ponts restent alignés. Les positions et dimensions sont conservées dans chaque version.

#### Attribuer et régler le deuxième train

1. Dans **Deuxième remorqueur**, sélectionner **Créer le train du deuxième remorqueur**. Dans **Train de remorque**, le nom du navire apparaît sous le titre de chaque ligne. Les repères du second train commencent après ceux du premier, y compris ses lignes supplémentaires.
2. Modifier les repères sous le nom du deuxième remorqueur. Chaque navire BBTM propose uniquement ses propres accessoires et remorques. Pour le générique, saisir les caractéristiques manuellement. Aucun certificat de la flotte ne lui est attribué.
3. Utiliser **Placer les connexions** sous la ligne du navire ou la sélectionner dans **Prévisualisation → Connexions → Ligne à régler**. Déplacer les poignées sur le remorqué et le remorqueur dans chaque vue. Pour la patte d’oie, déplacer bâbord et tribord séparément en plan. En profil, une seule poignée déplace les deux brins superposés. Le bouton **Profil** agrandit l’encadré. Les flèches du clavier permettent un réglage fin.
4. Enregistrer la version. Supprimer le deuxième train conserve le navire. Changer de deuxième remorqueur ou le retirer demande confirmation avant de retirer son train et ses positions. Les versions antérieures restent disponibles.

Les deux tableaux du plan A3 partagent la numérotation des repères. Dans les deux formats d’export, les certificats présents suivent cet ordre, puis viennent les registres des navires BBTM concernés et un seul document APAVE. Chaque inventaire est vérifié de nouveau avant le téléchargement. Les estimations de résistance restent indépendantes.

### Mettre le remorqueur à couple

1. Dans **Outils de conception → Remorqué**, sélectionner un remorqué. Dans **Vues**, afficher les deux navires en plan, avec ou sans profil.
2. Sous **Remorqué → Position du remorqueur**, choisir **À couple à bâbord** ou **À couple à tribord** du remorqué. Les deux coques restent parallèles. La rotation du remorqué est limitée à 0° ou 180°. La mise à couple désactive **Centrer sur le même axe**.
3. Ajuster le **Décalage longitudinal** entre −100 % et +100 % avec le curseur ou déplacer une coque dans **Prévisualisation → Navires**. Revenir à 0 % pour centrer les navires longitudinalement.
4. En vue en plan, vérifier le détail numéroté du train à gauche et placer les connexions sur les deux coques à droite dans **Prévisualisation → Connexions**. Les profils restent juxtaposés pour laisser voir les deux navires.

Pour revenir à la disposition classique, choisir **En ligne**. La mise à couple est réservée aux remorqués. Sélectionner une bouée ou retirer le remorqué désactive aussi ce mode.

Les coques sont en contact sur la vue en plan, y compris pendant le décalage longitudinal. L’éditeur détecte les marges blanches ou transparentes en haut et en bas des vues en plan et ajuste leur placement sans modifier les originaux. Les annotations extérieures au contour du navire peuvent compter dans sa hauteur. Vérifier le contact dans l’aperçu.

### Afficher un quai

Dans **Outils de conception → Quai**, cocher **Afficher le quai** puis régler **Côté du quai** sur **Bâbord** ou **Tribord**, puis renseigner **Espacement des bollards (m)**. La valeur initiale est de 10 m et les valeurs admises vont de 0,1 à 1 000 m. À couple, le côté du quai est relatif au remorqué, y compris si celui-ci est tourné à 180°. L’espacement utilise l’échelle des navires ou, à défaut, la longueur du remorqueur. Si la longueur manque ou si l’écart représente moins de 1 mm sur le dessin, un message explique l’absence des bollards.

En plan, le quai touche le bord extérieur du navire le plus proche à couple ou les deux navires en ligne. Le déplacement des navires reste possible le long du quai. De profil, le bord supérieur du quai s’aligne sur le pont de franc-bord. Pour chaque profil importé, contrôler la valeur proposée dans **Pont du remorqueur (%)** ou **Pont du remorqué (%)**. Indiquer la position verticale du pont depuis le haut de l’image, marges incluses. Par exemple, un pont à mi-hauteur correspond à 50 %. Le profil automatique du remorqué fournit directement le niveau de son pont. Décocher **Afficher le quai** pour masquer le quai et ses bollards. La position libre est rétablie et la version garde le côté, le pas et les niveaux des ponts pour le prochain affichage.

## Lignes, symboles et charges

**Outils de conception → Train de remorque → Symboles → Modifier les noms et les images** ouvre le catalogue de la société. Chaque administrateur peut renommer les neuf symboles de matériel (40 caractères maximum), importer une image PNG ou JPEG de 5 Mo maximum et restaurer le nom ou le dessin d’origine séparément. Préférer un dessin horizontal sur fond transparent. Les marges transparentes sont retirées. **Enregistrer les noms et images** applique cette présentation au plan en cours et aux nouveaux plans de la société. Enregistrer ensuite une version du plan pour conserver ce choix. Le nom saisi librement sur un repère reste prioritaire.

Le symbole **Cordage** reprend la tresse claire de l’aussière. Le câble acier reprend les torons gris. Le Dyneema est disponible en tresse bleue ou avec boucle. **Assembler la patte d’oie** permet de choisir la variante de chaque brin et de la sortie. Sur un brin, la boucle se place côté remorqué. Sur une ligne droite, elle se place côté remorqueur. Pour les matériaux continus, le motif se répète selon la longueur disponible. La boucle et sa tresse suivent le même axe. Le diamètre graphique commun aux motifs d’origine est de 1,9 mm sur la feuille A3, indépendamment du diamètre réel du matériel.

La géométrie des brins et les perçages de la plaque restent liés aux raccords. Si la patte d’oie possède une image personnalisée, elle accompagne le numéro de l’accolade et figure dans la légende. Sur les manilles assemblées, l’axe reste centré sur son perçage. Confirmer visuellement l’alignement après tout remplacement d’image.

Chaque version de plan mémorise le numéro du catalogue utilisé. Les plans antérieurs aux personnalisations utilisent les symboles intégrés. Pour reprendre la dernière présentation sur un ancien plan, choisir **Appliquer les symboles actuels**, puis enregistrer une nouvelle version.

Le repère 01, centré au-dessus d’une accolade, désigne les deux brins de la patte d’oie. La légende présente une seule fois chaque symbole dessiné sur les différentes lignes, y compris les matériaux des brins. Avec une patte d’oie, la plaque triangulaire reste dessinée et conserve son éventuel repère dans le tableau, sans entrée distincte dans la légende. La manille est représentée par un corps en lyre et un axe à tête percée dans le sélecteur, la légende et le plan.

**Ajouter une ligne** crée une ligne indépendante et son premier repère. Le bouton **+** complète la ligne sélectionnée. Le premier remorqueur peut utiliser trois lignes pour un total de dix repères. Le deuxième peut recevoir son propre train de dix repères. Les annexes suivent la numérotation continue. Supprimer une ligne retire ses éléments de cette composition et libère le matériel pour une autre ligne.

**Train de remorque → Symboles** associe un dessin à chaque catégorie de levage ou de remorque, y compris les catégories personnalisées du levage. La correspondance est commune aux administrateurs de la société. Elle s’applique au premier matériel sélectionné pour le repère. Un autre symbole peut être choisi pour ce repère uniquement. La patte d’oie se place en tête de ligne. La plaque triangulaire est une pièce distincte. La légende imprimée explicite la convention graphique locale. [ISO 1964](https://www.iso.org/standard/6692.html) décrit les symboles des plans d’ensemble des navires. Aucune conformité normative des pictogrammes du train de remorque n’est revendiquée.

## Longueurs et résistance du train en traction

Dans **Outils de conception → Train de remorque**, ajouter ou ouvrir un repère. Déplier la catégorie puis sélectionner le matériel du navire. La recherche porte sur la catégorie, le numéro, la description et la série. Elle déplie les résultats. Un matériel déjà utilisé sur un autre repère est grisé.

Le repère reprend la longueur, la CMU et la charge de rupture de chaque matériel. Les deux charges se corrigent séparément dans la version du plan. Effacer une valeur la laisse vide. **Valeurs du registre** rétablit les charges du matériel. Pour la patte d’oie, préciser la longueur utile commune des brins et leur écartement. Deux longueurs différentes nécessitent une vérification.

Chaque pièce affiche sa CRM du registre conservée dans le plan et la CRM retenue. Une hausse par rapport à la valeur du registre exige une justification pour cette pièce avant de sélectionner **Appliquer**. Le contrôle compare les forces après conversion des kN en tf, avant arrondi. Modifier à nouveau la CRM efface le motif précédent. Une baisse, une pièce sans CRM de référence ou un repère libre permettent toujours une saisie manuelle sans motif.

Le panneau de résistance et les points à vérifier avant export rappellent chaque hausse. Le registre et les documents existants restent inchangés. Les anciens plans sans motif restent lisibles et exportables. La mention **Hausse à justifier** invite à compléter la pièce lors de la prochaine modification du repère.

Le tableau en bas à droite affiche **CMU / SWL**, **CMR / MBL** et **Longueur**. La mention « est. » distingue les projections de la patte d’oie et les estimations de jonction. La case **Afficher l’estimation sur le plan** est désactivée par défaut. Son activation affiche la résistance estimée et le maillon faible de chaque ligne au-dessus du tableau. Les résistances des lignes ne s’additionnent pas.

### Données nécessaires

Le plan affiche les CRM en tonnes-force, y compris les saisies en kN. La CMU et la CRM sont indépendantes. La CMU s’affiche en tonnes entières, arrondie au plus proche. Sélectionner le champ pour éditer sa valeur précise. Les calculs utilisent les valeurs avant arrondi.

La MBL (*Minimum Breaking Load*) est la [charge de rupture minimale documentée](lifting-minimum-breaking-load.md) de chaque matériel. Vérifier les certificats et l’adéquation des valeurs au montage. Un matériel sans MBL ne reçoit aucune valeur déduite de sa CMU.

- Pour une pièce simple, reprendre la valeur du registre ou saisir une valeur documentée avec son unité, par exemple `12,5 tf` ou `122,58 kN`. Le calcul utilise [1 tf = 9,80665 kN](https://www.bipm.org/en/committees/cg/cgpm/3-1901/resolution-2). Les valeurs corrigées sur la fiche du repère sont propres au plan. Vérifier la cohérence avec les données fabricant.
- Pour la patte d’oie, choisir deux matériels distincts avec leur MBL dans les registres. Dans **Assembler la patte d’oie**, identifier la plaque ou choisir la manille de jonction du registre de levage. Vérifier les valeurs de rupture de chaque pièce pour le montage choisi.
- Une MBL manquante ou ambiguë, des brins de longueurs différentes, une géométrie invalide ou un dépassement de la limite d’angle saisie empêchent d’afficher un résultat chiffré.

### Calcul et limites

Le calcul suppose une traction statique dans l’axe, avec deux brins tendus, coplanaires et également chargés. Pour chaque côté, retenir la MBL la plus faible du brin et de sa manille éventuelle. Multiplier la plus faible des deux résistances par `2 × cos(θ / 2)`, où `θ` est l’angle inclus calculé à partir des mesures. Le réglage graphique de l’ouverture ne modifie pas ce calcul. Un désalignement peut décharger complètement un brin, comme le décrit la [DNV-RP-H103, § 7.2.9](https://home.hvl.no/ansatte/gste/ftp/MarinLab_files/Litteratur/DNV/rp-h103_2011-04.pdf#page=110).

Comparer ce résultat à la MBL de la pièce de jonction, de la manille de sortie et des autres éléments en série. Pour une jonction par manille, la valeur fabricant à deux brins est déjà une résultante. Elle intervient une seule fois, sans facteur angulaire supplémentaire. La plus petite valeur détermine l’estimation. Sans patte d’oie, seule la plus faible MBL en série intervient. À 60° d’ouverture, un côté limitant à 10 tf donne environ 17,32 tf dans l’axe. Si le fusible en série est donné pour 12 tf, la ligne est limitée à 12 tf dans ce modèle.

**Cette estimation ne certifie ni la rupture réelle ni une charge admissible.** Elle exclut le treuil, les points fixes et la poussée. Les longueurs en série et le diamètre ne sont pas nécessaires pour cette projection des MBL connues. Il reste indispensable de contrôler les [courbures, diamètres d’appui et terminaisons](https://www.samsonrope.com/warning-statement). L’usure, les chocs et les charges cycliques peuvent réduire la résistance réelle, comme l’illustre [l’enquête du MAIB sur le Svitzer Mercurius](https://assets.publishing.service.gov.uk/media/63a2f195d3bf7f37573a1c71/2022-15-SvitzerMercurius-Report.pdf).

## Angle de la patte d’oie

Dans l’aperçu et les PDF, le milieu de l’axe de chaque manille coïncide avec le centre de son perçage. L’axe reste perpendiculaire au brin ou à la liaison de sortie lorsque l’angle de la patte d’oie change.

Dans **Assembler la patte d’oie → Connexion entre les brins**, choisir **Plaque triangulaire** (valeur par défaut des anciens plans) ou **Manille**. La manille de jonction a son propre repère, distinct des éventuelles manilles de brin et de sortie. Changer le type réinitialise la référence et les charges de cette seule pièce. En cas de jonction par manille, l’angle est conservé.

L’angle fait varier la CRM équivalente des deux brins sur le plan. Il n’existe pas de réduction universelle de la charge de rupture de la manille en fonction du seul angle. La [notice du modèle de manille](https://www.thecrosbygroup.com/wp-content/uploads/catalog/2022/en-US/364.pdf) précise les conditions d’emploi et concerne la charge admissible. Vérifier sa compatibilité avant utilisation. Une valeur fabricant à deux brins conservée dans un ancien registre reste une limite, avec son éventuel angle maximal. Sinon, le calcul prend la charge axiale comme plafond théorique à vérifier pour ce montage.

Sur une ancienne version, reprendre les nouvelles valeurs du registre depuis le repère du même matériel. Si la pièce a été remplacée ou réaffectée, effectuer une nouvelle sélection. L’export PDF ou ZIP contrôle les sources de chaque navire et s’interrompt si la fiche a changé depuis la prévisualisation.

Avec une plaque, le dessin représente les trois perçages. **Assembler la patte d’oie** permet de choisir indépendamment chaque brin et la liaison de sortie, ainsi que les manilles aux trois raccords. Cocher **Identifier la plaque** pour lui attribuer sa propre ligne dans le tableau et l’associer à un accessoire. Une plaque dessinée sans référence ne constitue pas un matériel certifié. La sortie peut aussi rejoindre directement le reste du train. Le premier repère rassemble les deux brins, dans l’ordre bâbord puis tribord. Les raccords ajoutés reçoivent leurs propres repères.

Dans **Prévisualisation**, sélectionner la **Ligne à régler** s’il y en a plusieurs. La carte **Patte d’oie** indique la composition bâbord et tribord, la pièce de jonction et les manilles, avec les références renseignées.

- Dans **Longueur des brins (m)**, saisir la longueur utile d’un seul brin tendu entre le sommet et sa connexion. La même valeur s’applique aux deux brins.
- Dans **Écartement (m)**, saisir la distance entre les deux points de connexion. La carte calcule l’angle inclus au sommet et le demi-angle de chaque côté de l’axe de la plaque. Ces mesures sont aussi modifiables dans le repère et dans **Assembler la patte d’oie**, où l’on peut préciser la **Limite du montage**.
- Pour régler uniquement le dessin, utiliser le curseur **Ouverture du dessin (°)**, les boutons − et + ou saisir une valeur de 1 à 179°. **Auto** rétablit l’ouverture automatique. Une nouvelle saisie valide des dimensions dans la carte réactive aussi ce mode. L’angle calculé et l’alerte de dépassement dépendent des mesures, même quand le dessin est réglé manuellement.

Avec deux brins tendus rectilignes de longueur `L` et un écartement `d`, l’angle inclus en degrés vaut `2 × asin(d / (2L)) × 180 / π`. Pour des brins de 12 m et un écartement de 12 m, la carte affiche 60° au sommet et 30° de chaque côté de l’axe. L’écartement doit être positif et strictement inférieur à deux fois la longueur d’un brin. Corriger toute saisie incomplète ou impossible avant d’enregistrer ou d’exporter. Laisser les deux champs vides pour conserver un tracé sans angle calculé.

Pour une ancienne patte d’oie asymétrique, le calcul conserve les deux longueurs `a` et `b` et utilise `acos((a² + b² − d²) / (2ab)) × 180 / π`. Aucun demi-angle commun n’est affiché. Saisir une longueur commune pour remplacer les deux valeurs dans le brouillon et pouvoir modifier l’écartement.

Le calcul géométrique ne modélise ni la flèche, ni l’allongement en service, ni les efforts dynamiques.

Le [rapport du Transport Safety Investigation Bureau de Singapour, note 61](https://www.mot.gov.sg/docs/default-source/default-document-library/capsize-of-barge-cb100-01-towed-by-asl-osprey-off-the-indian-coast.pdf#page=34) cite une plage usuelle de 45° à 60° selon DNV-ST-N001. La limite du montage doit être établie pour le matériel et les points de connexion concernés. L’éditeur ne fixe aucune limite par défaut. Il signale les dépassements de la limite saisie dans l’éditeur, sur la planche et avant l’export.

## Contenu et traçabilité

- Le tableau de la première page correspond aux repères du schéma. Les certificats PDF, PNG ou JPEG de la génération courante sont annexés dans l’ordre des repères. Les pages de certificat portent leur numéro dans un bandeau ajouté hors du contenu. Les certificats absents sont signalés dans l’éditeur avant export. Ils ne créent aucune page de remplacement dans le PDF et aucun fichier dans l’archive ZIP. Le matériel reste identifié dans le registre et les autres certificats conservent leur repère.
- Le dernier registre des accessoires publié est joint. Les lignes identifiées sans ambiguïté dans une copie du rapport SeaPilot sont surlignées et portent le numéro du plan dans une pastille bleue à gauche de l’ID. Si le rapport est absent, non reconnu ou ne permet pas de retrouver tous les éléments, un inventaire surligné complète le dossier. Le document APAVE vient en dernier.
- Une pièce manquante est signalée. Un changement de navire, de matériel, de génération, d’affectation ou de pièces pendant l’export, ou l’échec du téléchargement d’une pièce annoncée, interrompt la génération. Recharger et contrôler les pièces avant de réessayer.
- L’historique conserve la composition du plan. Les pièces sont recherchées à nouveau à l’export. Pour conserver un dossier exact, archiver le PDF ou le ZIP produit. Les copies assemblées et annotées ne se substituent pas aux originaux signés.
- Les légendes figurent sous les dessins. À couple, la légende de droite précise le nom des deux navires et le côté choisi. Le dessin du navire et le document APAVE sont relus avant chaque export. Si une pièce a changé depuis l’aperçu, recharger le plan avant d’exporter.
- Les fichiers de l’ancien kit local sont ignorés. Aucun accès à IndexedDB n’est nécessaire pour charger les pièces.

## Déploiement

La version 3.151.0 ajoute au JSON le tableau facultatif `secondTrain` et le champ `junction` de la manille centrale. La dernière entrée de `layout.lines` correspond au second train quand celui-ci est présent. Les positions des deux vues sont stockées séparément. La version 3.150.0 stocke les options facultatives `layout.push`, `secondTug`, `showStrength` et les longueurs `lengthM` dans le JSON du plan. Aucune nouvelle migration. À l’ouverture d’un ancien plan, conserver le mode de navigation précédent, ainsi que le second navire s’il existe, et afficher par défaut l’estimation du train ou la donnée manquante.

La version 3.149.0 ne nécessite aucune nouvelle migration. La mise à couple (`layout.alongside`, `layout.alongsideOffset`) et le quai (`layout.quay`) sont des réglages facultatifs du JSON de chaque version. La longueur commune est enregistrée dans les deux champs existants, `bridle.port` et `bridle.starboard`. Aucune réécriture de l’historique n’est nécessaire.

Pour la version 3.146.0, appliquer `20261217110939_project_towed_profile_drawings.sql` avant la publication du client. Vérifier `supabase/tests/project_towed_drawings_test.sql` sur une base de test. La migration classe les dessins existants comme vues en plan et conserve l’ancienne fonction de dépôt. Chaque version du plan mémorise ses vues, ses longueurs et sa disposition dans son contenu JSON.

Avant de publier la version 3.144.0, appliquer `20261217094000_towing_rope_symbols.sql` et exécuter `supabase/tests/towing_plan_versions_test.sql`. La migration autorise le choix `dyneema_eye` et crée le catalogue versionné `towing_symbol_catalogs`. Ses lignes sont accessibles en lecture et en insertion aux seuls administrateurs de la société. Une révision concurrente entraîne un conflit sans écrasement. Les dessins personnalisés sont conservés dans le catalogue et les versions de plan référencent leur révision.

Appliquer également `20261217100000_vessel_gear_manuals.sql` et exécuter `supabase/tests/vessel_gear_test.sql`. Les documents du navire sont enregistrés avec sa fiche et contrôlés par les mêmes droits que le Load Chart. Chaque manuel est référencé par l’identifiant stable de l’appareil ou par la clé `davit` pour le bossoir. Une référence ne peut être transférée à un autre appareil. Le retrait détache le document de la fiche et conserve le fichier dans le stockage privé.

Pour la version 3.143.0, appliquer dans l’ordre les migrations 20261217080001 à 20261217080004 après les deux migrations de décembre du module initial. Elles ajoutent la CRM, les dessins des remorqués, les correspondances de symboles et les équipements et dessins par navire. La table `towing_category_symbols` est protégée par société et réservée aux administrateurs. Les anciens plans restent lisibles. Exécuter les tests SQL `lifting_minimum_breaking_load_test`, `project_towed_drawings_test`, `towing_plan_versions_test` et `vessel_gear_test`.

La version 3.154.0 nécessite `20261218144500_towing_plan_management.sql`. Les administrateurs utilisent la fonction `manage_towing_plan_version` avec la date de modification attendue. Une version modifiée entre-temps doit être rechargée. Les suppressions sont logiques (`deleted_at`). Le prochain numéro tient compte des lignes retirées. Les contrôles figurent dans `supabase/tests/towing_plan_versions_test.sql`.

Appliquer la migration `20261216145959_towing_plan_versions.sql` avant la mise en service. Les versions partagées sont limitées aux administrateurs de la société et aux trois remorqueurs actifs. La lecture est contrôlée par RLS, les nouvelles versions passent par `save_towing_plan_version`. Les mises à jour et suppressions directes sont interdites. Deux écritures concurrentes sur la même version produisent un seul ajout et un conflit PT409.

La migration `20261216151852_towing_plan_assets.sql` crée le stockage privé des quatre ressources fixes. Les administrateurs passent par `get_towing_plan_assets(p_vessel_id)`. La société active, le profil et l’affectation du remorqueur sont vérifiés en base. Le navigateur n’envoie ni identifiant de société ni clé de document. Les rôles applicatifs n’ont aucun droit direct sur la table.

Pour l’installation dans une nouvelle société, provisionner les quatre lignes de `private.towing_plan_assets` avec le rôle propriétaire dans une transaction. Utiliser les paramètres liés `company_id`, `asset_key` et `content` (octets du fichier). Les clés `landemer`, `le rozel` et `suroit` désignent les PNG d’origine, avant toute rotation. La clé `apave` désigne le PDF commun. La taille maximale est de 2 Mio par pièce. Comparer les empreintes SHA-256 des octets enregistrés aux originaux avant validation. Ces fichiers restent hors du dépôt public et de ses migrations. Une restauration de la base doit conserver ces quatre lignes.

En prévisualisation Vercel uniquement, si la table est absente, l’application vérifie à nouveau la session, le profil administrateur et le périmètre des navires avant de proposer un historique local. Le bandeau l’indique. Cet historique local n’est pas synchronisé avec la base lors du déploiement. Un refus de permission ou une erreur réseau ne déclenche jamais ce mode.

## Recette

- En pousseur, contrôler le contact puis imposer une distance de 8 m. Vérifier les vues en plan et en profil, avec et sans quai, dans l’éditeur et les PDF.
- Ajouter un remorqueur BBTM puis un générique renommé. Contrôler les deux trains, les jonctions par plaque et manille, les ancrages propres à chaque vue et les annexes. Vérifier le retrait du second train avec et sans confirmation de changement de navire. Enregistrer et rouvrir chaque version pour contrôler les sources, les noms et la géométrie.
- Renseigner les MBL, vérifier le maillon faible puis masquer l’estimation. Contrôler les colonnes de charge de rupture et de longueur, la projection selon l’angle et la mention des valeurs estimées.

- Exécuter `pnpm test src/features/towingPlan/ src/features/shell/AppShellSeaOperationsNavigation.test.tsx src/App.test.tsx`, `pnpm check:design` et `pnpm build`.
- Rejouer les migrations locales et `supabase/tests/towing_plan_versions_test.sql` pour les cinq profils. Contrôler l’isolation des sociétés et des navires, les conflits et la date de création.
- Vérifier sur ordinateur et mobile le chargement automatique dans deux sessions administrateur vierges, la sélection, la sauvegarde, la réouverture d’une ancienne version et les exports avec et sans pièces disponibles.
- Contrôler une patte d’oie de 12 m par brin avec un écartement de 12 m. Régler le dessin à 80° et vérifier que le calcul reste à 60°, puis rétablir **Auto**. Ouvrir un ancien plan asymétrique et vérifier que ses deux longueurs sont conservées.
- Tester la mise à couple des deux côtés et le décalage longitudinal. Déplacer les connexions sur chaque vue. Comparer les légendes, le détail numéroté du train et les positions sur l’aperçu et le PDF.
- Vérifier l’espacement des bollards et l’alignement du quai sur les ponts avec un profil importé puis un profil automatique. Enregistrer et rouvrir la version pour contrôler les réglages.
