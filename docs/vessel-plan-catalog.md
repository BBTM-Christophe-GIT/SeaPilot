# Plans des navires dans SeaPilot – beta

## Consulter la bibliothèque

Dans la maquette d’un navire, ouvrir **Plans** pour rechercher une référence, une révision, un intitulé ou le nom d’un équipement. Le filtre de catégorie se combine avec la recherche. Un clic sur le titre ouvre la copie Google Drive avec les droits du compte Google connecté.

Sélectionner un élément identifié sur le modèle ou dans le sélecteur. Les fiches de machine, treuil et cuve permettent aussi d’ouvrir les plans associés. Pour ajouter un lien, afficher les autres plans du navire puis choisir **Affecter**. Un plan peut concerner plusieurs éléments et un élément peut avoir plusieurs plans. **Désaffecter** clôt le lien et conserve l’historique.

Lorsqu’un matériel documenté ne figure pas sur la maquette, choisir **Schématiser** sur le plan, indiquer son nom ou son repère et choisir le type. La vue orientable se retrouve dans **Schémas** et depuis son plan source. Elle est indicative, sans cote ni implantation déduite. Vérifier le cartouche et la révision avant toute utilisation technique. Un schéma sans lien actif disparaît de la consultation, son historique est conservé.

## Données et droits

Le fonds de documents est rangé dans Google Drive sous SeaPilot / Flotte / Plans navires - Bibliothèque 3D. Le catalogue SQLite et son index HTML sont une photographie de l’import. Les liens modifiés ensuite dans l’application sont enregistrés en base par les RPC. Les instantanés Drive ne sont pas synchronisés automatiquement.

Appliquer la migration `20261228160000_vessel_plan_catalog.sql` avant d’activer l’interface. Les tables privées à RLS ne sont pas directement accessibles au client. Les RPC vérifient l’accès au navire et au module flotte. Les liens treuils et LSA sont également filtrés suivant leurs droits propres. Seuls administration, direction et armement gèrent les liens. Les démonstrations n’interrogent pas les plans réels.

### Import contrôlé

- Conserver les originaux. Vérifier la concordance du navire avec le cartouche, les métadonnées et le répertoire du chantier. Isoler les cas douteux, les archives et les navires hors flotte dans Drive.
- Calculer le SHA-256 du contenu. Utiliser `pl_` suivi de son empreinte hexadécimale comme `plan_key` dans le périmètre société et navire. Conserver les variantes dont les contenus diffèrent. Comparer le nom, le dossier et la taille de chaque copie au résultat de la synchronisation Drive.
- Depuis une session SQL d’administration, importer dans `private.vessel_plan_catalog` avec un identifiant Drive permanent, une référence et une révision si connues. Ne jamais importer de lien signé, de chemins personnels ni d’identifiants de boîte mail. Ajouter une ligne par navire et contenu, sans écraser une ligne existante.
- Pour chaque repère vérifié, reprendre la section et la clé de `planElements`. Pour les schémas, inscrire d’abord le type et le nom sourcé dans `private.vessel_plan_schematics`. Inscrire les liens dans `private.vessel_plan_assignments` uniquement en l’absence de tout historique sur la même clé. Les imports initiaux n’ont pas d’auteur applicatif. Ne jamais réactiver automatiquement un lien retiré par un gestionnaire.
- Contrôler les totaux par navire, les références Drive et les liens. Exécuter `supabase/tests/vessel_plan_catalog_test.sql` sur la base de test et `pnpm test src/features/home/vessels/plans` pour les parcours de consultation et d’affectation.
