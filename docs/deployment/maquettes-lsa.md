# Revue des maquettes et du registre LSA · 3.169.11

## Vérification visuelle

Ouvrir [la galerie de démonstration](/modules/lsa?preview=1&modeles=1) sur l’environnement de prévisualisation. Dans le registre courant, **Modèles 3D** ouvre le même catalogue et les navires accessibles. BR71 est exclu des maquettes. Les données de démonstration sont fictives et les déplacements disparaissent au rechargement.

1. Parcourir les 37 modèles avec les flèches. Tourner, zoomer et réinitialiser la vue. Choisir **Navires**, changer d’unité et de pont et vérifier la silhouette de chaque navire. Sur le GOURY, sélectionner une plaque de caisse sous le pont principal pour lire son nom.
2. Fermer la galerie. Sur une ligne, vérifier la vue de trois quarts et l’identifiant juste dessous. Ouvrir la miniature au clavier puis choisir **Voir sur le navire**. Le raccourci **Voir en 3D** se trouve aussi à gauche de **Mettre à jour**. Sur LE ROZEL, choisir l’un des sept extincteurs de la fiche collective. Le sélecteur conserve le même appareil à l’ouverture du plan.
3. Avec le profil administrateur, déplacer l’objet et vérifier sa position à l’aide du bouton de centrage avant d’enregistrer. Annuler puis reprendre. Après enregistrement, rouvrir le plan puis retirer la position manuelle pour rétablir les indications du plan. La procédure complète figure dans [Évènements QHSE et permis](./qhse-work-permits.md).
4. Vérifier l’accès en lecture avec les profils distincts Marin et Capitaine. Vérifier aussi le refus d’écriture côté serveur, le repli textuel sans WebGL et la disponibilité du plan quand le registre est inaccessible.

## Miniatures du registre · 3.169.14

La liste charge une planche WebP commune, sans lancer de moteur 3D par ligne. Après un changement des modèles ou de leur ordre, exécuter `pnpm exec node scripts/lsa/generate-thumbnails.mjs` avec Chromium Playwright installé. Vérifier les 37 modèles et le symbole de matériel non identifié avant de livrer la planche.

## Corrections après la revue de bord

- **N° 14, largueur de balise.** Le SUROIT référence le HR1E. Le boîtier rond décentré, le berceau noir incurvé, la goupille, le ressort et les vis reprennent la [fiche Ocean Signal](https://oceansignal.com/products/safesea-hr1e-hru-replacement/), le [manuel du support automatique, p. 31](https://oceansignal.com/wp-content/uploads/2026/01/912S-03968-Issue-01.06-EPIRB3-Pro-User-Manual.pdf#page=31) et la [photo de la pièce démontée](https://www.whitworths.com.au/ocean-signal-hr1e-replacement-hydrostatic-release). Le n° 15 demeure le largueur de radeau. Les proportions sont graphiques. L’étiquette du modèle ne porte aucune date de péremption.
- **N° 37, coffret incendie.** Le plan G2 du LANDEMER identifie une manche avec lance sur le pont principal et une en salle des machines. Les deux volumes ouverts de 48 × 58 × 20 cm sont indicatifs. Le dessin montre la manche enroulée, la lance et la clé tricoise à la demande du bord. Il ne crée aucune attestation de dotation.
- Pour déplacer l’un des deux coffrets, ouvrir **Registre LSA → LANDEMER → Coffrets incendie**. Choisir le coffret du plan, puis **Déplacer le repère**. Sélectionner la nouvelle surface, contrôler avec **Centrer sur le matériel** et enregistrer. L’administrateur peut rétablir séparément chaque position d’origine. Le libellé de la liste conserve l’emplacement de référence du plan G2. Le repère indique la position courante.

## Sources et limites

Les volumes servent à se repérer. Les couleurs, les accessoires et les dimensions des objets sont indicatifs. Seuls les documents approuvés et la vérification à bord permettent de confirmer une installation. Les maquettes ne permettent aucun calcul de stabilité.

- [GOURY et SUROIT](./maquettes-goury-suroit.md) — profils, vitrages, mât, rouleau et historique CAP JEAN, BEAGLE et PAUL B. Pour SUROIT, six extincteurs ont une position sur le plan. Le certificat du 23 septembre 2026 en indique huit. Les deux positions supplémentaires restent à établir.
- [LANDEMER](./maquettes-landemer.md) — ancien COASTWORKER, IMO 9059262. Le plan Damen et le livret de stabilité déterminent les cotes. La configuration illustrée comprend le portique amovible. Les fixations des deux poudres de 6 kg dont le local diffère du plan restent à confirmer.
- [LE ROZEL et ÎLE DE FRANCE](./maquettes-rozel-idf.md) — pavois, toiture, propulsion et défenses. Sur l’Île de France, la grue est repliée, la lance avant reprend les vues de l’expertise et les neuf extincteurs sont tirés du plan historique. La configuration actuelle après travaux reste à vérifier. Les trois types non attribuables avec certitude en salle des machines gardent une représentation générique.

Les quatre vues suivantes représentent l’extérieur et le pont principal uniquement. Les hauteurs et les formes masquées sont estimées. Les divergences dimensionnelles restent à vérifier dans les fiches de flotte, qui sont inchangées.

| Unité | Éléments retenus | Références |
| --- | --- | --- |
| KROKDUR | 15,00 × 5,20 m. Profil, position de la timonerie, plage de travail et grue. | [Plan de sécurité du 01/07/2023](https://bbtm668.sharepoint.com/sites/QHSE/Certificats%20Flotte%20BBTM/KDR%20-%20Safety%20Plan.pdf?web=1) et [brochure BBTM](https://www.bbtm.fr/_fichiers/2026_-_brochure_krokdur.pdf). Seule la couverture du [dossier de stabilité](https://bbtm668.sharepoint.com/sites/QHSE/Certificats%20Flotte%20BBTM/KDR%20-%20Dossier%20de%20Stabilit%C3%A9.pdf?web=1) a servi à l’identification. |
| HIRONDELLE DE LA MANCHE | 11,98 × 4,10 m. Toit orange, cabine, passavants et défenses. La fiche de flotte indique 1,88 m en largeur. | [Brochure 2026](https://www.bbtm.fr/_fichiers/2026_-_brochure_hirondelle.pdf) et [édition 2025](https://www.bbtm.fr/_fichiers/2025_-_brochure_hirondelle.pdf). |
| HOLENN EUSA | 6,90 × 2,33 m. Coque ouverte, bancs, poste de barre et poussée avant. La fiche de flotte indique 5,90 m en longueur. | [Brochure BBTM](https://www.bbtm.fr/_fichiers/2023_-_brochure_holenn_eusa.pdf) et [inventaire à 6,90 m](https://drive.google.com/file/d/1jXUj_TPNWLjTdWfpKrya3lz-jcp8Tg1F/view). |
| BBTM TENDER 1 | 4,20 × 2,00 m d’après la fiche de flotte. Console, flotteurs et hors-bord. Forme de la carène indicative. | [Photographie de flotte](../../public/vessels/bbtm/tender-1-5d06af9f41f3c235.webp). |

## Association et mise en service

Une fiche reçoit son modèle à la lecture par désignation et, selon le cas, par type d’extincteur ou variante. La géométrie est partagée entre exemplaires du même modèle dans une scène. Une désignation future non reconnue affiche un repère générique signalé. Les identifiants, échéances, documents et numéros de série restent dans le registre.

Le moteur masque le dessin initial de l’appareil identifié et affiche le modèle à son emplacement. Il conserve les supports et les autres éléments du plan. Une chambre, un casier ou un groupe conserve ses renvois collectifs. Aucune répartition par ordre ou numéro de série n’est déduite. Les deux radeaux du ROZEL occupent les berceaux du plan sans attribution individuelle. Lorsqu’un radeau est déplacé hors des deux berceaux, seules les positions individuelles confirmées sont dessinées et les deux supports restent consultables. Le feu tribord du LANDEMER est distinct de la bouée.

La migration `20261225100025_fleet_single_deck_plans.sql` autorise le pont principal des quatre nouvelles unités dans les deux fonctions existantes. Elle ajoute `lsa_plan_cabinets`, vide à l’installation, avec lecture restreinte par société et accès au navire. La RPC `save_lsa_cabinet_position` vérifie le rôle administrateur, le navire, le coffret G2, le pont, les coordonnées et la version de la dernière modification. Le retrait remet la position à zéro et conserve sa version pour écarter les écritures concurrentes périmées. Les deux repères de plan restent distincts des fiches de certificats et des compteurs de l’inventaire.

Appliquer la migration avant le client. Vérifier les effectifs et les empreintes des données avant et après. Conserver la saisie libre du lieu QHSE sur les quatre vues extérieures. En cas de retour à la version précédente, conserver les positions et la migration additive. Ne supprimer aucune fiche.

Avant livraison, exécuter `pnpm test src/features/lsa src/features/workPermits`, le test SQL `supabase/tests/lsa_plan_positions_test.sql` sur base isolée et `pnpm build`. Les documents privés nécessitent les droits de lecture du destinataire.
