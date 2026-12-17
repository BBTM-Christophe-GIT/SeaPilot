# Charge de rupture minimale dans les inventaires

Appliquer la migration `20261217080001_lifting_minimum_breaking_load.sql` avant la mise à jour de l’application. Les fiches de matériel des deux registres proposent le champ **Charge de rupture minimale (MBL, tf)** à côté de la CMU. Seules les valeurs positives sont admises. Utiliser la valeur documentée par le fabricant pour le matériel concerné, en tonnes-force. Laisser le champ vide en l’absence de justificatif.

La CMU et la MBL sont indépendantes. Les matériels existants conservent leur CMU et commencent avec une MBL inconnue. Une modification depuis un ancien client qui omet ce champ conserve la valeur. Un remplacement archive l’ancienne MBL et attend celle du nouveau matériel. En l’absence de valeur, la nouvelle fiche indique « — ».

Les fiches papier utilisent l’inventaire courant. Les contrôles annuels conservent la MBL enregistrée au début du contrôle. Le nouveau champ reprend les droits existants sur les registres. Les modifications et remplacements restent réservés aux profils administrateur, direction et armement.

Le test `supabase/tests/lifting_minimum_breaking_load_test.sql` exerce les deux registres avec de vrais comptes de test et annule les données à la fin.
