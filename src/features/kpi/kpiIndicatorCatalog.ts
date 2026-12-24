import type { QhseReportId } from './qhseReportCatalog';

export const KPI_PROCESS_LABELS = {
  emergencyExercises: 'Sécurité',
  humanResources: 'Ressources humaines',
  purchases: 'Demandes d’achats',
  internalAudits: 'Audits ISM internes',
  fleet: 'Suivi des Certificats',
  procedures: 'SMS',
  lifting: 'Levage et remorques',
  maintenance: 'Maintenance',
  environment: 'Environnement',
  operations: 'Opérations',
  governance: 'Social et gouvernance',
} as const;

export type KpiProcessKey = keyof typeof KPI_PROCESS_LABELS;

export interface KpiIndicatorOption {
  id: string;
  label: string;
  group: string;
  processKey: KpiProcessKey;
  reportId: QhseReportId;
}

function indicators(processKey: KpiProcessKey, reportId: QhseReportId, prefix: string, labels: Record<string, string>) {
  return Object.entries(labels).map(([key, label]) => ({
    id: prefix + '.' + key, label, group: KPI_PROCESS_LABELS[processKey], processKey, reportId,
  }));
}

function radar(processKey: KpiProcessKey, labels: Record<string, string>) {
  return indicators(processKey, 'home-radar', 'radar.' + processKey, labels);
}

// IDs are stored on policy objectives. Keep them independent of display names, report order and year.
export const KPI_INDICATOR_OPTIONS: readonly KpiIndicatorOption[] = [
  ...indicators('emergencyExercises', 'social-safety-1', 'safety', {
    tf: 'TF / LTIFR', tg: 'Taux de gravité', trir: 'TRIR', far: 'FAR',
    hours: 'Heures d’exposition', personDays: 'Journées de travail', lostDays: 'Jours perdus',
  }),
  ...indicators('emergencyExercises', 'social-safety-2', 'safety', {
    tri: 'Accidents enregistrables', lti: 'Accidents avec arrêt, décès inclus',
    fat: 'Accidents mortels', lwdc: 'Accidents avec arrêt hors décès',
    rwc: 'Postes aménagés après accident', mtc: 'Soins médicaux', fac: 'Premiers soins',
    nearMiss: 'Presqu’accidents', observations: 'Observations de sécurité', commuting: 'Accidents de trajet',
  }),
  ...indicators('emergencyExercises', 'social-safety-vessel', 'safety', {
    exercises: 'Exercices déclarés', tbt: 'TBT / DPR renseignés',
    open: 'Actions ouvertes', overdue: 'Actions en retard',
  }),
  ...radar('emergencyExercises', {
    tf: 'Score de fréquence (TF)', tg: 'Score de gravité (TG)',
    emergencyExercises: 'Exercices d’urgence', lsa: 'Registre LSA',
    'lsa:validity': 'LSA · Validité et présence des registres', 'lsa:dates': 'LSA · Traçabilité des échéances',
    pharmacy: 'Pharmacie', 'pharmacy:expiry': 'Pharmacie · Péremption des articles datés',
    'pharmacy:stock': 'Pharmacie · Stocks au-dessus du seuil', 'pharmacy:data': 'Pharmacie · Données vérifiables',
    'pharmacy:controls': 'Pharmacie · Justificatifs de contrôle valides',
    chemicals: 'Produits chimiques', 'chemicals:fds': 'Chimie · FDS référencées', 'chemicals:storage': 'Chimie · Stockage renseigné',
  }),
  ...indicators('humanResources', 'hr-brevets', 'brevet', {
    effectif: 'Effectif RH', revalidation: 'À revalider', urgent: 'Urgent', conformite: 'Conformité médicale',
    turnover: 'Turnover CDI', anciennete: 'Ancienneté moyenne', evolution: 'Évolution des effectifs',
    fonctions: 'Effectifs par fonction', ages: 'Pyramide des âges et répartition hommes-femmes',
    sorties: 'Sorties tous contrats',
  }),
  ...indicators('humanResources', 'training-plan', 'training', {
    month: 'Renouvellements RH du mois', renewals: 'Renouvellements à anticiper', people: 'Collaborateurs concernés',
    medical: 'Visites médicales à échéance', undated: 'Titres sans date d’échéance',
  }),
  ...indicators('humanResources', 'hr-management', 'hr', {
    headcount: 'Effectif en fin de période', hires: 'Entrées', departures: 'Sorties', roles: 'Fonctions distinctes',
  }),
  ...indicators('humanResources', 'hr-age-pyramid', 'hr', {
    knownAge: 'Âge renseigné', averageAge: 'Âge moyen', missingGender: 'Genre non renseigné',
  }),
  ...radar('humanResources', {
    medical: 'Score de conformité médicale', certificates: 'Brevets et certificats',
    planning: 'Actions prises en charge', reviews: 'Entretiens annuels',
  }),
  ...radar('purchases', { workflow: 'Avancement des demandes' }),
  ...radar('internalAudits', { cycles: 'Campagne annuelle', findings: 'Traitement des écarts' }),
  ...radar('fleet', { documents: 'Validité et anticipation' }),
  ...radar('procedures', { reviews: 'Actualisation documentaire' }),
  ...radar('lifting', { 'lifting-controls': 'Accessoires de levage', 'towing-controls': 'Remorques' }),
  ...radar('maintenance', { jobs: 'Tâches de maintenance', parts: 'Pièces en stock' }),
  ...indicators('environment', 'environment', 'environment', {
    water: 'Eau avitaillée', fuel: 'Fuel consommé', solid: 'Déchets solides collectés',
    liquid: 'Déchets liquides collectés', emitted: 'GES avec xBee',
  }),
  ...indicators('environment', 'consumption', 'environment', {
    baseline: 'GES sans xBee', avoided: 'Réduction estimée avec xBee',
  }),
  ...indicators('operations', 'port-call-tracking-v2', 'operations', {
    calls: 'Escales renseignées', duration: 'Durée cumulée', average: 'Durée moyenne', incomplete: 'Escales incomplètes',
    call14: 'Durée moyenne des escales 14 h', call24: 'Durée moyenne des escales 24 h',
    standby: 'Durée moyenne du stand-by météo',
  }),
  ...indicators('governance', 'social-governance', 'governance', {
    reviews: 'Entretiens réalisés', respondents: 'Répondants au radar', proposals: 'Propositions retenues',
    discrimination: 'Discrimination / droits humains', presence: 'Satisfaction dans l’entreprise',
    missions: 'Satisfaction · mission', crew: 'Satisfaction · équipage', position: 'Satisfaction · poste',
    recognition: 'Satisfaction · reconnaissance',
  }),
];
