# Plans & Documentation Technique

## Bibliothèque QHSE · 3.181.1

Dans **QHSE → Plans & Documentation Technique**, déplier le navire puis la catégorie. Les fichiers sont au troisième niveau. Si plusieurs documents du même dossier ont le même titre, le nom du fichier apparaît sous le titre pour distinguer les éditions. La recherche combine navire, catégorie, nom, fichier, référence, révision et équipement. Utiliser les flèches pour naviguer, Entrée ou un double-clic pour ouvrir, F2 pour modifier, Suppr pour demander la suppression. Les mêmes actions sont disponibles dans le ruban et le menu du fichier.

Les catégories proposées s’inspirent des familles de plans des [annexes 130-A.1 et 130-A.2 de la division 130](https://mer.gouv.fr/sites/default/files/2023-08/d130_%2824-08-2023%29.pdf#page=72), complétées pour le remorquage, les modèles 3D et les notices. Ce classement interne ne vaut pas contrôle réglementaire. Les rubriques du sélecteur n’ajoutent aucun niveau dans l’arbre. Choisir **+ Nouvelle catégorie…** puis enregistrer le document pour retrouver la catégorie parmi celles déjà utilisées. Les dossiers vides ne sont pas affichés.

Administration, Direction et Armement gèrent la bibliothèque. Les profils Marin et Capitaine consultent les navires de leur affectation en cours. Les contrôles de la flotte, des treuils et du registre LSA restent applicables. Le module partage les identifiants et les affectations de **SeaPilot - beta**. Choisir **Affecter** pour relier ou délier un équipement. Aucun champ de péremption n’est demandé.

Les fichiers sont conservés dans **Google Drive → SeaPilot → Plan et documentation technique → Navire → Catégorie**. Le dépôt depuis QHSE ou le navire en 3D nécessite Google Drive pour ordinateur et le lanceur Windows 2.10 pour les fichiers de plus de 25 Mo. Le lanceur 2.9 reste compatible jusqu’à 25 Mo inclus. La lecture par lien privé nécessite les droits Google du lecteur. Installer la mise à jour depuis **Administration → Documents et Google Drive** et conserver la racine SeaPilot. Le lanceur confirme le dossier, la taille et l’empreinte de la copie puis attend un identifiant Drive synchronisé. En cas d’interruption après écriture, vérifier le dossier et actualiser la liste avant de recommencer.

Un dépôt accepte les formats PDF, JPEG, PNG et WebP jusqu’à 80 Mo par fichier, ajout et remplacement compris. Les références importées peuvent être plus volumineuses ou dans d’autres formats. **Modifier** change le titre et le classement dans les deux écrans. Ces métadonnées sont indépendantes du chemin Drive initial. Un remplacement écrit une nouvelle copie et conserve les affectations sur le même navire. Un changement de navire clôt les anciens liens. Une suppression confirmée retire le document du catalogue actif et conserve la source et l’historique.

### Déploiement et reprise initiale

Appliquer `20261231134821_technical_document_library.sql` avant le client. Si tous les profils ont masqué l’ancien écran vide, seuls ceux qui disposent déjà de l’accueil et de la flotte retrouvent l’entrée de menu. La racine autorisée par la fonction de périmètre correspond au dossier BBTM. Les autres sociétés nécessitent une configuration distincte.

Pour la reprise, rapprocher chaque copie par société, navire, empreinte SHA-256, taille et identifiant Drive d’origine. Modifier uniquement la référence Drive du plan existant et conserver les affectations. Inscrire les compléments à partir des copies vérifiées. Garder les manifestes contenant des références privées hors Git. Les imports manuels ne doivent jamais réactiver de ligne désactivée. Les tests de droits et de concurrence sont dans `supabase/tests/vessel_plan_catalog_test.sql` et les contrôles du lanceur dans `scripts/drive/Test-SeaPilotDrive.ps1`.

## Plans des navires dans SeaPilot – beta

### Consulter la bibliothèque

Dans la fenêtre d’un navire, ouvrir **Plans**. Chaque branche indique sa catégorie et le nombre de plans. Cliquer sur la flèche ou utiliser Entrée ou Espace pour replier une branche indépendamment des autres. **Sans catégorie** se trouve en fin d’arborescence.

Rechercher une référence, une révision, un intitulé ou un équipement. **Filtres** permet de choisir une catégorie ou un élément du navire. Le titre d’un plan importé ouvre Google Drive avec les droits du compte Google connecté. Le titre d’un fichier ajouté dans SeaPilot permet de le télécharger.

Sélectionner un élément identifié sur le modèle ou dans le sélecteur. Les fiches de machine, treuil et cuve permettent aussi d’ouvrir les plans associés. Pour ajouter un lien, afficher les autres plans du navire puis choisir **Affecter**. Un plan peut concerner plusieurs éléments et un élément peut avoir plusieurs plans. **Désaffecter** clôt le lien et conserve l’historique.

Lorsqu’un matériel documenté ne figure pas sur la maquette, choisir **Schématiser** sur le plan, indiquer son nom ou son repère et choisir le type. La vue orientable se retrouve dans **Schémas** et depuis son plan source. Elle est indicative, sans cote ni implantation déduite. Vérifier le cartouche et la révision avant toute utilisation technique. Un schéma sans lien actif disparaît de la consultation, son historique est conservé.

### Ajouter des plans

Dans **Plans → Catalogue**, choisir **Ajouter des plans**, même si la bibliothèque est vide. Choisir la catégorie du lot, saisir une nouvelle catégorie ou garder **Sans catégorie**. Sélectionner un ou plusieurs fichiers PDF, JPEG, PNG ou WebP de 80 Mo maximum chacun, puis confirmer l’ajout. Chaque titre reprend le nom du fichier sans son extension. Si un fichier échoue, les autres ajouts confirmés restent disponibles. Les nouveaux plans peuvent être affectés et schématisés comme les plans importés.

## Historique du stockage avant la version 3.181.0

Le fonds initial est rangé dans Google Drive sous SeaPilot / Flotte / Plans navires - Bibliothèque 3D. Le catalogue SQLite et son index HTML sont une photographie de l’import. Les liens modifiés ensuite dans l’application sont enregistrés en base par les RPC. Les instantanés Drive ne sont pas synchronisés automatiquement.

Appliquer `20261229135201_vessel_plan_files.sql` après la migration du catalogue et avant la publication du client 3.174.0. Les fichiers ajoutés depuis la maquette sont conservés dans le stockage privé `vessel-plan-files`, indépendamment de la fiche Certificats Flotte. L’ajout est réservé aux rôles administration, direction et armement ayant accès au navire. La lecture exige un plan actif et les droits sur les équipements du navire. La procédure `add_vessel_plan` vérifie le propriétaire, le chemin, la taille et le format du fichier. Un nouvel appel pour le même objet renvoie la même clé. Le client ne peut pas écraser ou supprimer un fichier déjà enregistré.

Appliquer la migration `20261228160000_vessel_plan_catalog.sql` avant d’activer l’interface. Les tables privées à RLS ne sont pas directement accessibles au client. Les RPC vérifient l’accès au navire et au module flotte. Les liens treuils et LSA sont également filtrés suivant leurs droits propres. Seuls administration, direction et armement gèrent les liens. Les démonstrations n’interrogent pas les plans réels.

### Import contrôlé

- Conserver les originaux. Vérifier la concordance du navire avec le cartouche, les métadonnées et le répertoire du chantier. Isoler les cas douteux, les archives et les navires hors flotte dans Drive.
- Calculer le SHA-256 du contenu. Utiliser `pl_` suivi de son empreinte hexadécimale comme `plan_key` dans le périmètre société et navire. Conserver les variantes dont les contenus diffèrent. Comparer le nom, le dossier et la taille de chaque copie au résultat de la synchronisation Drive.
- Depuis une session SQL d’administration, importer dans `private.vessel_plan_catalog` avec un identifiant Drive permanent, une référence et une révision si connues. Ne jamais importer de lien signé, de chemins personnels ni d’identifiants de boîte mail. Ajouter une ligne par navire et contenu, sans écraser une ligne existante.
- Pour chaque repère vérifié, reprendre la section et la clé de `planElements`. Pour les schémas, inscrire d’abord le type et le nom sourcé dans `private.vessel_plan_schematics`. Inscrire les liens dans `private.vessel_plan_assignments` uniquement en l’absence de tout historique sur la même clé. Les imports initiaux n’ont pas d’auteur applicatif. Ne jamais réactiver automatiquement un lien retiré par un gestionnaire.
- Contrôler les totaux par navire, les références Drive et les liens. Exécuter `supabase/tests/vessel_plan_catalog_test.sql` sur la base de test et `pnpm test src/features/home/vessels/plans` pour les parcours de consultation et d’affectation.
