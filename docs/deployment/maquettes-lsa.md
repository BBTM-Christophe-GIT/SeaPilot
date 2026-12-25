# Revue des maquettes et du registre LSA · 3.169.11

## Vérification visuelle

Ouvrir [la galerie de démonstration](/modules/lsa?preview=1&modeles=1) sur l’environnement de prévisualisation. Dans le registre courant, **Modèles 3D** ouvre le même catalogue et les navires accessibles. BR71 est exclu des maquettes. Les données de démonstration sont fictives et les déplacements disparaissent au rechargement.

1. Parcourir les 36 modèles avec les flèches. Tourner, zoomer et réinitialiser la vue. Choisir **Navires**, changer d’unité et de pont et vérifier la silhouette de chaque navire.
2. Fermer la galerie. Sur une ligne, utiliser **Modèle 3D** puis **Voir sur le navire**. Sur LE ROZEL, choisir l’un des sept extincteurs de la fiche collective. Le sélecteur conserve le même appareil à l’ouverture du plan.
3. Avec le profil administrateur, déplacer l’objet et vérifier sa position à l’aide du bouton de centrage avant d’enregistrer. Annuler puis reprendre. Après enregistrement, rouvrir le plan puis retirer la position manuelle pour rétablir les indications du plan. La procédure complète figure dans [Évènements QHSE et permis](./qhse-work-permits.md).
4. Vérifier l’accès en lecture avec les profils distincts Marin et Capitaine. Vérifier aussi le refus d’écriture côté serveur, le repli textuel sans WebGL et la disponibilité du plan quand le registre est inaccessible.

## Sources et limites

Les volumes servent à se repérer. Les couleurs, les accessoires et les dimensions des objets sont indicatifs. Seuls les documents approuvés et la vérification à bord permettent de confirmer une installation. Les maquettes ne permettent aucun calcul de stabilité.

- [GOURY et SUROIT](./maquettes-goury-suroit.md) — profils, vitrages, mât, rouleau et historique CAP JEAN, BEAGLE et PAUL B. Pour SUROIT, six extincteurs ont une position sur le plan. Le certificat du 23 septembre 2026 en indique huit. Les deux positions supplémentaires restent à établir.
- [LANDEMER](./maquettes-landemer.md) — ancien COASTWORKER, IMO 9059262. Le plan Damen et le livret de stabilité déterminent les cotes. La configuration illustrée comprend le portique amovible. Les fixations des deux poudres de 6 kg dont le local diffère du plan restent à confirmer.
- [LE ROZEL et ÎLE DE FRANCE](./maquettes-rozel-idf.md) — pavois, toiture, propulsion et défenses. Pour l’Île de France, la configuration actuelle après travaux reste à vérifier.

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

La migration `20261225100025_fleet_single_deck_plans.sql` étend exclusivement les listes de ponts des fonctions existantes au pont principal des quatre nouvelles unités. Elle ne modifie aucune ligne métier. Conserver la saisie libre du lieu QHSE sur ces quatre unités. En cas de retour à la version précédente, conserver les positions et la migration additive. Ne supprimer aucune fiche.

Avant livraison, exécuter `pnpm test src/features/lsa src/features/workPermits`, le test SQL `supabase/tests/lsa_plan_positions_test.sql` sur base isolée et `pnpm build`. Les documents privés nécessitent les droits de lecture du destinataire.
