# Charge de rupture minimale dans les inventaires

Appliquer la migration `20261217080001_lifting_minimum_breaking_load.sql` avant la mise à jour de l’application. Les fiches de matériel des deux registres proposent le champ **Charge de rupture minimale (MBL, tf)** à côté de la CMU. Seules les valeurs positives sont admises. Utiliser la valeur documentée par le fabricant pour le matériel concerné, en tonnes-force. Laisser le champ vide en l’absence de justificatif.

La CMU et la MBL sont indépendantes. Les matériels existants conservent leur CMU et commencent avec une MBL inconnue. Une modification depuis un ancien client qui omet ce champ conserve la valeur. Un remplacement archive l’ancienne MBL et attend celle du nouveau matériel. En l’absence de valeur, la nouvelle fiche indique « — ».

Les fiches papier utilisent l’inventaire courant. Les contrôles annuels conservent la MBL enregistrée au début du contrôle. Le nouveau champ reprend les droits existants sur les registres. Les modifications et remplacements restent réservés aux profils administrateur, direction et armement.

Le test `supabase/tests/lifting_minimum_breaking_load_test.sql` exerce les deux registres avec de vrais comptes de test et annule les données à la fin.

## Manille de jonction

Appliquer `20261218111618_lifting_bridle_breaking_load.sql` avant la version 3.152.0. Les deux champs sont facultatifs et restent vides sur les anciennes fiches. Aucun calcul à partir de la CMU ou de la MBL axiale ne les remplit.

Dans **Registre des accessoires de levage → Manilles → Manille de jonction · Patte d’oie**, renseigner la **charge de rupture à deux brins (tf)**. Pour une catégorie personnalisée, déployer ce même volet. Reporter uniquement la force résultante que le fabricant documente pour le montage concerné. Une charge par brin ou une charge admissible ne convient pas.

Si le fabricant définit une plage avec une limite supérieure, saisir l’**angle maximal entre les brins** en degrés, strictement entre 0 et 180. Laisser cet angle vide uniquement si la valeur s’applique sans restriction angulaire. En cas de doute, de plusieurs valeurs selon l’angle ou de documentation insuffisante, laisser la charge vide. L’application ne déduit aucune courbe de résistance.

La valeur et l’angle sont conservés dans les instantanés de contrôle et l’historique de remplacement. Le matériel de remplacement doit avoir ses propres valeurs. Un ancien client qui omet ces champs lors d’une modification conserve les données du matériel en service.

Exécuter `supabase/tests/lifting_bridle_breaking_load_test.sql` sur une base de test après la migration. Contrôler aussi les tests du registre et du [plan de remorquage](plan-remorquage.md).
