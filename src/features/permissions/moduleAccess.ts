import type { RoleKey } from './roles';

export type ModuleKey =
  | 'home'
  | 'kpi'
  | 'qhse'
  | 'qhsePolicy'
  | 'workPermits'
  | 'chemicals'
  | 'emergencyExercises'
  | 'lsa'
  | 'medicalLogbook'
  | 'pharmacy'
  | 'certificates'
  | 'procedures'
  | 'serviceNotes'
  | 'actionPlan'
  | 'ovid'
  | 'ecmid'
  | 'externalIsmAudits'
  | 'internalAudits'
  | 'clientAudits'
  | 'dpr'
  | 'seaOperations'
  | 'portCalls'
  | 'purchaseRequests'
  | 'expenseNotes'
  | 'serviceProviders'
  | 'billingElements'
  | 'planning'
  | 'fleet'
  | 'humanResources'
  | 'organigramme'
  | 'annualReviews'
  | 'disciplinary'
  | 'workingTime'
  | 'projects'
  | 'marad'
  | 'technicalDocuments'
  | 'lifting'
  | 'regulatoryLibrary'
  | 'regulatorySafety'
  | 'regulatoryTransport'
  | 'usefulLinks'
  | 'admin';

export type ModuleFamily =
  | 'Accueil'
  | 'QHSE'
  | 'Registres'
  | 'Audits'
  | 'Opérations'
  | 'Achats'
  | 'Facturation'
  | 'Planning'
  | 'Ressources Humaines'
  | 'Maintenance'
  | 'Bibliothèque Réglementaire'
  | 'Administration';

export interface AppModule {
  key: ModuleKey;
  label: string;
  family: ModuleFamily;
  navigationKind: 'direct' | 'submenu' | 'hidden';
  allowedRoles: RoleKey[];
}

const ALL_ROLES: RoleKey[] = ['admin', 'direction', 'armement', 'capitaine', 'marin'];

// Administrators also need the existing Opération en Mer permission.
export const TOWING_PLAN_ROUTE = {
  path: '/modules/towingPlan',
  label: 'Plan de remorquage',
  permission: 'seaOperations',
} as const;

export const APP_MODULES: AppModule[] = [
  { key: 'home', label: 'Accueil', family: 'Accueil', navigationKind: 'direct', allowedRoles: ALL_ROLES },
  { key: 'qhsePolicy', label: 'Politique QHSE', family: 'QHSE', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'workPermits', label: 'Evènements QHSE', family: 'QHSE', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'kpi', label: 'KPI', family: 'QHSE', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'chemicals', label: 'Produits Chimiques', family: 'Registres', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'emergencyExercises', label: 'Registre des Exercices', family: 'Registres', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'lsa', label: 'Registre LSA', family: 'Registres', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'medicalLogbook', label: 'Registre médical', family: 'Registres', navigationKind: 'submenu', allowedRoles: ['admin', 'capitaine'] },
  { key: 'pharmacy', label: 'Inventaire Pharmacie', family: 'Registres', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  {
    key: 'certificates',
    label: 'Certificats flotte',
    family: 'QHSE',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'technicalDocuments',
    label: 'Plans & Documentation Technique',
    family: 'QHSE',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'procedures',
    label: 'Procédures QHSE',
    family: 'QHSE',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'serviceNotes',
    label: 'Notes de Service',
    family: 'QHSE',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'actionPlan',
    label: "Plan d'Action",
    family: 'QHSE',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'qhse',
    label: 'QHSE documentaire',
    family: 'QHSE',
    navigationKind: 'hidden',
    allowedRoles: ALL_ROLES,
  },
  { key: 'ovid', label: 'OVID', family: 'Audits', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'ecmid', label: 'eCMID', family: 'Audits', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'externalIsmAudits', label: 'Audit ISM Externe', family: 'Audits', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'internalAudits', label: 'Audit ISM Interne', family: 'Audits', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'clientAudits', label: 'Audit Client', family: 'Audits', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  {
    key: 'seaOperations',
    label: 'Opération en Mer',
    family: 'Opérations',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  { key: 'portCalls', label: 'Demande d’escale', family: 'Opérations', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  {
    key: 'dpr',
    label: 'Daily Progress Report',
    family: 'Opérations',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'projects',
    label: 'Projets',
    family: 'Opérations',
    navigationKind: 'submenu',
    allowedRoles: ['admin', 'direction'],
  },
  { key: 'fleet', label: 'Certificats flotte · Référentiel des navires', family: 'QHSE', navigationKind: 'hidden', allowedRoles: ALL_ROLES },
  {
    key: 'purchaseRequests',
    label: "Demande d'Achat",
    family: 'Achats',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'serviceProviders',
    label: 'Gestion des Sous-Traitants',
    family: 'Achats',
    navigationKind: 'submenu',
    allowedRoles: ['admin', 'direction'],
  },
  { key: 'expenseNotes', label: 'Notes de frais', family: 'Achats', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  {
    key: 'billingElements',
    label: 'Éléments de facturation',
    family: 'Facturation',
    navigationKind: 'hidden',
    allowedRoles: ['admin', 'direction'],
  },
  { key: 'planning', label: 'Planning', family: 'Planning', navigationKind: 'direct', allowedRoles: ALL_ROLES },
  {
    key: 'humanResources',
    label: 'RH / Brevets',
    family: 'Ressources Humaines',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'organigramme',
    label: 'Organigramme',
    family: 'Ressources Humaines',
    navigationKind: 'submenu',
    allowedRoles: ['admin', 'direction'],
  },
  {
    key: 'annualReviews',
    label: 'Entretien Professionnel et d’Evaluation',
    family: 'Ressources Humaines',
    navigationKind: 'submenu',
    allowedRoles: ['admin', 'direction', 'armement', 'capitaine'],
  },
  {
    key: 'workingTime',
    label: 'Suivi du Temps de travail',
    family: 'Ressources Humaines',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  {
    key: 'disciplinary', label: 'Sanctions Disciplinaires', family: 'Ressources Humaines',
    navigationKind: 'submenu', allowedRoles: ['admin', 'direction'],
  },
  {
    key: 'marad',
    label: 'Marad',
    family: 'Maintenance',
    navigationKind: 'submenu',
    allowedRoles: ALL_ROLES,
  },
  { key: 'lifting', label: 'Levage', family: 'Registres', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'regulatoryLibrary', label: 'Bibliothèque Réglementaire', family: 'Bibliothèque Réglementaire', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'regulatorySafety', label: 'Sécurité Maritime', family: 'Bibliothèque Réglementaire', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'regulatoryTransport', label: 'Code des Transports', family: 'Bibliothèque Réglementaire', navigationKind: 'submenu', allowedRoles: ALL_ROLES },
  { key: 'usefulLinks', label: 'Liens utiles', family: 'Accueil', navigationKind: 'direct', allowedRoles: ALL_ROLES },
  {
    key: 'admin',
    label: 'Administration',
    family: 'Administration',
    navigationKind: 'direct',
    allowedRoles: ['admin'],
  },
];

export const NAVIGATION_MODULES = APP_MODULES.filter((module) => module.navigationKind !== 'hidden');

// The two historical grants stay independent. Only the navigation destination is shared.
export function fleetWorkspaceNavigation(grantedModules: AppModule[]): AppModule[] {
  if (!grantedModules.some((module) => module.key === 'fleet')) return grantedModules;
  const keys = new Set(grantedModules.map((module) => module.key));
  keys.delete('fleet');
  keys.add('certificates');
  return APP_MODULES.filter((module) => keys.has(module.key));
}

export function canAccessModule(roles: RoleKey[], moduleKey: ModuleKey): boolean {
  const module = APP_MODULES.find((item) => item.key === moduleKey);

  if (!module) {
    return false;
  }

  return module.allowedRoles.some((role) => roles.includes(role));
}

export function getVisibleModules(roles: RoleKey[]): AppModule[] {
  return NAVIGATION_MODULES.filter((module) => canAccessModule(roles, module.key));
}
