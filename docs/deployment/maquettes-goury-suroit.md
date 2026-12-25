# Maquettes du GOURY et du SUROIT

Les corrections portent sur la silhouette extérieure. Les axes restent orientés de la poupe vers l’étrave en X et de bâbord vers tribord en Z. Les hauteurs des ponts, les coupes, les équipements de sécurité et les coordonnées enregistrées dans les permis et le registre LSA sont conservés. Les [réserves concernant les équipements](./qhse-work-permits.md) restent valables.

## GOURY · IMO 9213870

Le [plan de sécurité COPREXMA 568-10-06 B](https://drive.google.com/file/d/1-fAWNTUOdOvxbUr1gjok4zUcLh4rtCbp/view?usp=drivesdk) donne la forme en plan de la timonerie et le profil du mât. Le [dossier de stabilité 568-10-08 B du 12 avril 2018](https://drive.google.com/file/d/1hOm4SXxKi0TNuXyNR3GxrZDpvv0F1qlh/view?usp=drivesdk) concerne le CAP JEAN, avant sa [transformation en GOURY](https://www.linkedin.com/posts/benjamin-bon-b4760968_after-nine-weeks-of-hard-works-the-fromer-activity-7200134422958854144-2DCI). Ses dimensions de 30,62 m sur 8,50 m concordent avec la [fiche BBTM du GOURY, page 2](https://www.bbtm.fr/_fichiers/2024_-_brochure_goury.pdf).

- La [vue de face BBTM](https://www.bbtm.fr/_photos/whatsapp-image-2024-06-17-a-215028-ee1f5334__276.jpg) montre sept baies et une baie centrale plus large. Le plan de la timonerie permet de distinguer les trois baies de face et les deux de chaque pan coupé. Les montants, la visière orange inclinée et le garde-corps du toit reprennent cette forme. Le garde-corps laisse les deux radeaux dégagés.
- En ramenant le profil à la longueur hors tout, on lit environ 0,3 m d’avancée en haut du vitrage et de l’ordre de 1 m de recul en tête de mât. La maquette reprend cette inclinaison et les deux supports de radar vers l’avant.

Le dossier historique indique des creux de 3,70 m au pont principal et 5,90 m au pont supérieur. L’altitude graphique du pont supérieur reste à 6,47 m dans le repère existant. Une révision des hauteurs exigerait un plan coté après transformation et un contrôle de tous les repères liés à ces surfaces.

## SUROIT · Damen Multi Cat 1908, construction 518503

Le [plan de sécurité Damen 518503-570-001 B du 30 juin 2003](https://drive.google.com/file/d/1pyrIRhJoba31paTc07h7-mVckKcX8CaW/view?usp=drivesdk) porte le nom DMS BEAGLE. Le [procès-verbal de la commission régionale de sécurité du 21 septembre 2023](https://bbtm668.sharepoint.com/sites/QHSE/Certificats%20Flotte%20BBTM/SUROIT_PV%20CRS_411-NAV-03e%20PAUL%20B.pdf?web=1) relie BEAGLE à PAUL B et référence le dossier de stabilité 518503-076-002 du 20 juin 2003. Le livret complet n’a pas été retrouvé. La photographie publiée par [Le Télégramme à Brest](https://www.letelegramme.fr/finistere/brest-29200/port-de-commerce/le-suroit-a-brest-pour-une-semaine-de-travaux-au-port-de-commerce-et-dans-la-base-navale-6501342.php) montre encore l’ancien marquage sur le navire présenté comme SUROIT.

- La [fiche BBTM du SUROIT, page 2](https://www.bbtm.fr/_fichiers/2024_-_brochure_suroit.pdf) confirme le rouleau d’étrave et les dimensions de 18,70 m sur 8,10 m. Le procès-verbal indique 8,06 m de largeur. La maquette conserve le repère BBTM. La vue du pont principal situe les deux joues à environ 2,4 m de part et d’autre de l’axe, avec un rouleau transversal entre elles. Le [visuel BBTM du navire](../../public/vessels/bbtm/suroit-317a5af7fe92dcf5.webp) précise la forme des protections et des défenses latérales.
- Le profil tribord montre trois vitrages hauts et une baie basse sous la baie centrale. Le haut du vitrage avance d’environ 0,3 m sur le profil ramené à la longueur hors tout. Les montants, les vitres et la visière suivent désormais cette pente.

## Limites et contrôle

Les fixations automatiques s’adaptent aux surfaces. Sur le GOURY, le conteneur du plan repose directement sur le toit. Sur le SUROIT, le transpondeur SART conserve sa position et reçoit une tige d’appui devant le vitrage. Les supports des bouées restent aux mêmes emplacements.

Les liens Drive et SharePoint nécessitent les droits de lecture des documents. Les valeurs déduites d’un profil sont des estimations graphiques. Les épaisseurs, espacements et détails masqués sur les photos sont schématiques. Pour toute intervention, vérifier le plan en vigueur et les lieux à bord.

Le test [gourySuroitProfiles.test.ts](../../src/features/workPermits/models/gourySuroitProfiles.test.ts) vérifie les vitrages, le recul du mât, le dégagement des radeaux et la sélection du rouleau. Exécuter `pnpm test src/features/workPermits/models/ src/features/lsa/lsaLocations.test.ts` pour contrôler aussi les coupes, les repères et la sélection des équipements.
