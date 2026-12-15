# Audit des calculs KPI du 15 décembre 2026

**Résultat sur le périmètre contrôlé** — Les calculs corrigés ont été vérifiés sur des jeux d’essai reproductibles. L’audit porte sur les formules de la synthèse et des modèles existants, les requêtes applicatives et les règles décrites dans les migrations. Il ne valide ni la saisie des événements en production ni l’exhaustivité des remontées de chaque navire.

## Sécurité et prévention

| Indicateur | Calcul contrôlé |
| --- | --- |
| Heures | Somme des secondes d’exposition divisée par 3 600. Une référence annuelle officielle de l’entreprise prime pour l’année entière, sans ventilation arbitraire par projet ou navire. |
| TF / LTIFR | (Décès + accidents avec arrêt) × 1 000 000 ÷ heures exposées. Un événement lié à une action est compté une seule fois. |
| TG | Jours perdus des décès et accidents avec arrêt × 1 000 ÷ heures exposées. |
| TRIR | (Décès + accidents avec arrêt + travail restreint + traitement médical) × 1 000 000 ÷ heures exposées. Les trajets, premiers soins et presqu’accidents sont exclus. |
| FAR | Décès × 100 000 000 ÷ heures exposées. |
| Couverture TBT | DPR avec causerie sécurité ÷ DPR dont la rubrique HSE est renseignée × 100. |

Deux accidents avec arrêt et six jours perdus sur 1 000 h puis 2 000 h donnent un TF agrégé de 666,67 et un TG de 2. La synthèse additionne les numérateurs et les heures avant division. Elle laisse désormais les taux indisponibles si une année retenue présente zéro heure ou des heures manquantes. La courbe cumulative laisse également vides les mois sans exposition positive. Le PDF montre le taux du mois.

Les actions « Écart soldé » étaient parfois comptées ouvertes faute de date de clôture. La synthèse et le PDF reprennent maintenant le statut du plan d’action et tiennent compte de la date d’arrêté. Une date de survenue horodatée suit le jour de Paris comme dans la [synchronisation HSE](../../supabase/migrations/20260827152812_action_event_approval_workflow.sql).

## Environnement et opérations

- **Émissions estimées.** La page Consommations appliquait le dernier facteur annuel à tous les DPR. Les deux pages utilisent maintenant le facteur direct MDO et la réduction xBee en vigueur à chaque date. Avec 1 000 L à 2 tCO₂e/m³ sans réduction puis 2 000 L à 3 tCO₂e/m³ avec 20 % de réduction, on obtient 8 tCO₂e de référence, 6,8 tCO₂e estimées et 1,2 tCO₂e évitées. Un facteur manquant laisse le résultat carbone indisponible. Le volume de fuel reste visible.
- **Tendances et projections.** Le contrôle de couverture à 80 % des jours s’applique désormais à chaque navire. Pour l’eau, il faut des DPR et au moins un volume déclaré par navire et par mois. Pour le fuel, il faut des consommations déclarées. Deux navires documentés chacun un jour sur deux ne permettent plus de projeter la flotte. La tendance exige trois mois terminés et documentés. Les prévisions quotidiennes partent des trois mois immédiatement précédents et conservent le réalisé. Les dates futures utilisent le facteur carbone qui leur est applicable.
- **Escales.** Les durées complètes sont des heures écoulées entre accostage et appareillage, classées au mois d’accostage à Paris. Les objectifs contractuels retiennent désormais seulement les accostages de l’année jusqu’à la date de validité incluse. Le total opérationnel reste indépendant de cette échéance. Une durée incomplète ne vaut pas zéro heure.

## RH et gouvernance

Les effectifs datés de la pyramide des âges et du rapport Management utilisent les périodes d’emploi, du jour d’entrée inclus au jour de sortie exclu. Une réembauche ultérieure ne fait plus disparaître le contrat historique. L’ancienneté du contrat est exprimée en années révolues à l’arrêté. Un contrat commencé le 1er décembre 2025 compte zéro année révolue au 5 septembre 2026. La fonction et le grade restent ceux de la fiche accessible. Les échéances de formation dépendent des titres actuellement connus. En cas d’indisponibilité des agrégats de gouvernance, le rapport ne conclut plus à l’absence de signalements.

## Composer le rapport

- Dans **Rapports**, cocher **RH — brevets et indicateurs** puis choisir les éléments à conserver. Les dix choix tiennent sur une page A4 avec un commentaire général facultatif de 600 caractères. Cette page respecte les droits du module RH et la visibilité des fonctions et des types de documents. Les fiches et échéances reflètent la situation du jour sur le périmètre RH autorisé. L’évolution des effectifs reprend les années retenues.
- Cocher **Radar de l’accueil** pour obtenir une page par année. Le chapitre 1 présente le radar. Les chapitres suivants reprennent les scores mensuels des composantes en histogrammes ou en courbes. Déplier l’année pour annoter le radar (240 caractères) ou chaque axe (120 caractères). La sélection des navires s’applique à tous les projets, comme à l’accueil. Les [règles du radar et les références TF/TG](process-radar-entity-scopes.md) détaillent le calcul de Sécurité.
- Dans **Pages à exporter**, cocher les pages puis saisir leurs titres. Vider le champ rétablit le titre d’origine. La pagination et le sommaire suivent la sélection. Si le sommaire détaillé déborde, il regroupe les pages par rapport. Les notes et titres sont propres au périmètre en cours. Les commentaires vides ne réservent aucun espace dans le PDF.

Les fins de mois sont reconstituées à partir des informations datées encore présentes. Les suppressions, les versions précédentes écrasées et les anciennes affectations non conservées ne peuvent pas être restituées intégralement. Le mois en cours est arrêté à la date du rapport. Les données de maintenance dépendent des relevés MARAD archivés. Le radar présente des **scores** de TF et TG cumulés depuis janvier. Un taux annuel sans répartition mensuelle fiable ne fournit un point qu’au 31 décembre. Un tiret indique une valeur inconnue ou inapplicable. Pour figer les résultats de chaque clôture, archiver les scores et les périmètres chaque mois.

## Contrôle reproductible

Les [cas de régression](../../src/features/kpi/kpiAudit.test.ts) complètent les tests du module. Exécuter `pnpm test src/features/kpi` avec pnpm 10.34.5. Voir aussi les [règles maritimes](qhse-maritime-report-composer-v3-31-0.md), la [méthode de projection](qhse-consumption-design-forecast-v3-30-0.md), les [références annuelles, contrats et paramètres](../../supabase/migrations/20260903201520_qhse_report_reference_metrics.sql) et le [facteur direct MDO](../../supabase/migrations/20260904051736_qhse_direct_combustion_factor.sql).

Pour une revue métier, rapprocher les DPR multiples, les heures planifiées de remplacement et les périodes sans déclaration du registre de bord. Un zéro enregistré reste distinct d’une certification d’absence d’accident. Les contrôles effectués ici portent sur des cas de calcul et n’impliquent aucune écriture en base.
