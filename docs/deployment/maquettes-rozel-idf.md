# Références des maquettes du Rozel et de l’Île de France

Les deux maquettes conservent leur repère en mètres, de la poupe vers la proue sur X, avec les hauteurs sur Y et tribord sur Z positif. Les niveaux de coupe et les positions de sécurité restent inchangés. Les vues permettent de se repérer à bord. Les formes immergées et les hauteurs locales restent des approximations et ne servent pas à des calculs de stabilité, de tirant d’eau ou de passage.

## Le Rozel

Le [dossier de stabilité de Marine Assistance, version 4 du 3 juin 2022](https://drive.google.com/file/d/1KCZpn7LjLbZ9U-QGkH1BxieyCBVQWTJa/view) identifie la coque Damen 6103. Les références retenues sont 19,20 m hors tout, 6,00 m de largeur hors membres et 2,70 m de creux. La [fiche de l’armateur BBTM](https://www.bbtm.fr/_fichiers/2026_-_brochure_le_rozel.pdf) complète cette identification.

Le plan général 6103-0000 F, fichier fourni `6103 0000 Le Rozel GA Rev F.pdf`, donne le profil et les vues en plan. Le [plan de sécurité 6103-1600 F du 30 mai 2022](https://drive.google.com/file/d/1zduA0qWuFoprjK80I4LkEQUBgy2Qp5jl/view) confirme les ponts. Les deux documents séparent la timonerie à 4 m de la passerelle supérieure à 6,40 m.

- Les retours de pavois s’enroulent autour de la poupe et laissent le centre ouvert. Le bord du pont et le couronnement suivent deux courbes distinctes. La [photographie à Cherbourg publiée par Normandie Maritime](https://www.normandie-maritime.fr/actualite/arrive-a-cherbourg-il-y-a-un-mois-le-rozel-vient-completer-l-armement-bbtm/1545) montre cette disposition par le trois-quarts arrière.
- La visière de timonerie suit le décrochement du plan de toiture et avance en pente au-dessus des vitrages. Le garde-corps accompagne les pans coupés. La vue tribord fournie dans `brochure-le-rozel (1).pdf`, pages 1 et 3, montre le bandeau orange et le nom du navire au tiers avant. La hauteur du bandeau et les détails des montants sont estimés.
- Les deux hélices prennent place dans des tuyères avec un appui inférieur du gouvernail. Leur profil s’appuie sur la coupe longitudinale. Les sections et l’épaisseur ne constituent pas des plans de fabrication.

La quantité de pneus visible varie entre les prises de vue et le dessin. La maquette conserve la disposition du plan général. Aucun repère de radeau, bouée, extincteur ou autre équipement de secours n’a été déplacé.

## L’Île de France

La source dimensionnelle est le plan d’ensemble Socarenam 105 A du remorqueur fluvial « Push Pull » de 22 m de la Brigade fluviale, fichier fourni `Plan Ile de France.jpeg`. Son cartouche donne 22,00 m hors tout, une largeur hors tout de 7,48 m et un creux de 2,00 m. Les deux propulseurs Voith sont dessinés sous la partie avant.

La [vue historique de poupe du 25 octobre 2013](https://bos-fahrzeuge.info/einsatzfahrzeuge/111815/Paris_-_Police_National_-_Brigade_Fluviale_-_Streckenboot_LILE_DE_FRANCE/photo/351291) identifie le nom et la Brigade fluviale de Paris. La [fiche d’archives de la navigation intérieure](https://binnenvaarterfgoed.be/bbs1/fr_schip.php?BID=BBS016188a) recoupe le chantier et l’affectation mais indique 22,50 m sur 7,50 m. Les dimensions du plan 105 A prévalent pour la géométrie.

- Les vues de face et de profil, recoupées avec le cliché fourni `Ile de france.jpg` portant la référence Alamy 2WGECTT, montrent une deuxième rangée de vitrages inclinés sur le bord du toit. La maquette distingue les baies principales, les vitrages hauts, la baie arrière et les écubiers avant.
- La ceinture de défense épouse les deux extrémités. Elle descend sur l’axe de l’étrave. Les carters des propulseurs sont circulaires comme sur la vue sous pont.

Les sources photographiques documentent l’ancienne configuration visible. Elles n’attestent pas l’état actuel après travaux. Aucun dossier de stabilité attribuable avec certitude à ce navire n’a été retrouvé dans les recherches Drive et SharePoint. Le plan d’ensemble ne permet pas de déduire une dotation de secours.

## Vérification

Les tests `shipGeometry.test.ts` et `workboatGeometry.test.ts` couvrent les dimensions, les noms et niveaux sélectionnables, la position des sept extincteurs du Rozel, la visière, le vitrage haut et l’implantation des deux propulseurs de l’Île de France. Les plans locaux ne sont pas joints au dépôt. L’accès aux liens Drive dépend des autorisations du lecteur.
