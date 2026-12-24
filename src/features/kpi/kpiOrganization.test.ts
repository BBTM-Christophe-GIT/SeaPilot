import { describe, expect, it } from 'vitest';
import type { QhsePolicyObjective, QhsePolicyProcess } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import { defaultKpiOrganization, isKpiOrganization, isKpiOrganizationStructure, normalizeKpiOrganization, resolveObjectiveProcess } from './kpiOrganization';

const objective: QhsePolicyObjective = {
  id: '00000000-0000-4000-8000-000000000001', title: 'Former les équipages', processId: 'axis', progress: 10, revision: 1,
  indicatorId: 'training.month', archived: false, description: '', createdAt: '', updatedAt: '', ownerKind: null,
  ownerLabel: '', ownerPersonId: null, ownerVesselId: null, dueOn: null,
};
const axis = (name: string, iconKey?: QhsePolicyProcess['iconKey']): QhsePolicyProcess =>
  ({ id: 'axis', name, iconKey, position: 0, archived: false, description: '', revision: 1, updatedAt: '' });

describe('Organisation des KPI', () => {
  it('répartit exactement une fois chaque indicateur parmi les sept processus', () => {
    const organization = defaultKpiOrganization();
    expect(organization.processes).toEqual([
      { id: 'humanResources', label: 'Ressources humaines' },
      { id: 'quality', label: 'Qualité' },
      { id: 'safety', label: 'Sécurité' },
      { id: 'environment', label: 'Environnement' },
      { id: 'health', label: 'Santé' },
      { id: 'maintenance', label: 'Maintenance' },
      { id: 'operations', label: 'Opérations' },
    ]);
    const ids = KPI_INDICATOR_OPTIONS.map(({ id }) => id).sort();
    expect([...organization.indicatorOrder].sort()).toEqual(ids);
    expect(Object.keys(organization.indicatorCategories).sort()).toEqual(ids);
    expect(isKpiOrganization(organization)).toBe(true);
    const process = (key: string) => organization.categories.find(({ id }) => id === organization.indicatorCategories[key])?.processId;
    expect(process('brevet.revalidation')).toBe('humanResources');
    expect(process('radar.procedures.reviews')).toBe('quality');
    expect(process('radar.internalAudits.findings')).toBe('quality');
    expect(process('governance.proposals')).toBe('quality');
    expect(process('safety.tf')).toBe('safety');
    expect(process('environment.solid')).toBe('environment');
    expect(process('brevet.conformite')).toBe('health');
    expect(process('training.medical')).toBe('health');
    expect(process('radar.emergencyExercises.pharmacy:stock')).toBe('health');
    expect(process('radar.fleet.documents')).toBe('maintenance');
    expect(process('radar.lifting.lifting-controls')).toBe('maintenance');
    expect(process('radar.purchases.workflow')).toBe('operations');
  });

  it('conserve les ordres et les affectations personnalisés sans modifier les valeurs par défaut', () => {
    const custom = defaultKpiOrganization();
    custom.processes.reverse();
    custom.processes.unshift({ id: 'custom:1', label: 'Armement' });
    custom.categories.reverse();
    custom.categories.unshift({ id: 'custom:2', label: 'Dossiers', processId: 'custom:1' });
    custom.indicatorCategories['brevet.effectif'] = 'custom:2';
    custom.indicatorOrder.reverse();
    custom.objectiveProcesses[objective.id] = 'custom:1';
    expect(isKpiOrganization(custom)).toBe(true);
    const loaded = normalizeKpiOrganization(JSON.parse(JSON.stringify(custom)));
    expect(loaded).toEqual(custom);
    expect(defaultKpiOrganization().processes[0].id).toBe('humanResources');
    expect(resolveObjectiveProcess(loaded, objective, axis('Sécurité'))).toBe('custom:1');
  });

  it('initialise uniquement les critères principaux du radar et accepte les anciens classements', () => {
    const config = defaultKpiOrganization();
    const { targets, ...legacy } = config;
    expect(Object.keys(targets)).toEqual(config.indicatorOrder);
    for (const { id, reportId } of KPI_INDICATOR_OPTIONS) {
      expect(targets[id]).toEqual({
        target: reportId === 'home-radar' && !id.includes(':') ? 100 : null, weight: 1, direction: 'min',
      });
    }
    expect(targets['radar.humanResources.medical'].target).toBe(100);
    expect(targets['radar.emergencyExercises.pharmacy:stock'].target).toBeNull();
    expect(targets['safety.tf'].target).toBeNull();
    expect(isKpiOrganization(legacy)).toBe(true);
    expect(normalizeKpiOrganization(legacy)).toEqual(config);
  });

  it('conserve les cibles désactivées, les zéros, les limites et les valeurs décimales', () => {
    const targets = {
      'radar.humanResources.medical': { target: null, weight: 0.5, direction: 'min' },
      'radar.emergencyExercises.pharmacy:stock': { target: 99.75, weight: 2.25, direction: 'min' },
      'safety.tf': { target: 0, weight: 0, direction: 'max' },
      'environment.water': { target: 1e12, weight: 1000, direction: 'max' },
    };
    const custom = { ...defaultKpiOrganization(), targets };
    expect(isKpiOrganization(custom)).toBe(true);
    const loaded = normalizeKpiOrganization(custom);
    expect(loaded.targets).toMatchObject(targets);
    expect(loaded.targets['radar.humanResources.reviews'].target).toBe(100);
    expect(normalizeKpiOrganization(JSON.parse(JSON.stringify(loaded)))).toEqual(loaded);
    loaded.targets['safety.tf'].target = 12;
    expect(targets['safety.tf'].target).toBe(0);
    expect(defaultKpiOrganization().targets['radar.humanResources.medical'].target).toBe(100);
  });

  it('rejette les cibles mal formées avant écriture et écarte les données invalides à la lecture', () => {
    const config = defaultKpiOrganization();
    const id = 'radar.humanResources.medical';
    const valid = config.targets[id];
    for (const targets of [null, [], new Map(), 10, { unknown: valid }]) {
      expect(isKpiOrganization({ ...config, targets })).toBe(false);
    }
    for (const entry of [
      null, [], {}, { weight: 1, direction: 'min' }, { target: 0, direction: 'min' }, { target: null, weight: 1 },
      { ...valid, direction: 'MAX' }, { ...valid, direction: null }, { ...valid, extra: true },
      ...[true, '0', NaN, Infinity, -1, 1e12 + 0.1].map((target) => ({ ...valid, target })),
      ...[null, false, '1', NaN, Infinity, -0.5, 1000.1].map((weight) => ({ ...valid, weight })),
    ]) {
      const bad = { ...config, targets: { [id]: entry } };
      expect(isKpiOrganization(bad)).toBe(false);
      expect(normalizeKpiOrganization(bad).targets[id]).toEqual({ target: null, weight: 1, direction: 'min' });
    }
    expect(normalizeKpiOrganization({ ...config, targets: { unknown: valid } }).targets).toEqual(config.targets);
  });

  it('restaure les sélections incomplètes ou dépassées à la lecture et les refuse avant enregistrement', () => {
    const original = defaultKpiOrganization();
    const legacy = {
      ...original, indicatorOrder: ['safety.tf', 'old.value', 'safety.tf', 'brevet.urgent'],
      indicatorCategories: { 'safety.tf': 'waste', 'brevet.effectif': 'missing' },
      objectiveProcesses: { [objective.id]: 'missing', invalid: 'safety' },
    };
    expect(isKpiOrganizationStructure(legacy)).toBe(true);
    expect(isKpiOrganization(legacy)).toBe(false);
    const loaded = normalizeKpiOrganization(legacy);
    expect(isKpiOrganization(loaded)).toBe(true);
    expect(loaded.indicatorOrder.slice(0, 2)).toEqual(['safety.tf', 'brevet.urgent']);
    expect(loaded.indicatorCategories).toEqual({ ...original.indicatorCategories, 'safety.tf': 'waste' });
    expect(loaded.objectiveProcesses).toEqual({});
    expect(normalizeKpiOrganization(loaded)).toEqual(loaded);
    expect(normalizeKpiOrganization(null)).toEqual(original);
    expect(normalizeKpiOrganization({ ...original, categories: [] })).toEqual(original);
  });

  it('refuse les doublons, les libellés vides et les références orphelines', () => {
    const initial = defaultKpiOrganization();
    expect(isKpiOrganization({ ...initial, processes: [...initial.processes, initial.processes[0]] })).toBe(false);
    expect(isKpiOrganization({ ...initial, categories: [...initial.categories, initial.categories[0]] })).toBe(false);
    expect(isKpiOrganization({ ...initial, indicatorOrder: initial.indicatorOrder.map(() => 'safety.tf') })).toBe(false);
    expect(isKpiOrganization({ ...initial, objectiveProcesses: { [objective.id]: 'missing' } })).toBe(false);
    expect(isKpiOrganization({ ...initial, objectiveProcesses: { invalid: 'health' } })).toBe(false);
    initial.categories[0].processId = 'removed';
    expect(isKpiOrganizationStructure(initial)).toBe(false);
    expect(isKpiOrganization(initial)).toBe(false);
    initial.categories[0].processId = 'health';
    initial.categories[0].label = '  ';
    expect(isKpiOrganization(initial)).toBe(false);
  });

  it('privilégie le choix explicite puis l’axe, le classement de l’indicateur et enfin la qualité', () => {
    const organization = defaultKpiOrganization();
    organization.objectiveProcesses[objective.id] = 'health';
    expect(resolveObjectiveProcess(organization, objective, axis('Achats'))).toBe('health');
    delete organization.objectiveProcesses[objective.id];
    expect(resolveObjectiveProcess(organization, objective, axis('Achats'))).toBe('operations');
    expect(resolveObjectiveProcess(organization, objective, axis(' SÉCURITÉ '))).toBe('safety');
    expect(resolveObjectiveProcess(organization, objective, axis('Suivi des unités', 'technical'))).toBe('maintenance');
    expect(resolveObjectiveProcess(organization, objective, axis('Équipages', 'health'))).toBe('health');
    expect(resolveObjectiveProcess(organization, objective, axis('Autre'))).toBe('humanResources');
    organization.indicatorCategories['training.month'] = 'emissions';
    expect(resolveObjectiveProcess(organization, objective)).toBe('environment');
    expect(resolveObjectiveProcess(organization, { ...objective, indicatorId: null })).toBe('quality');
  });

  it('ne recrée pas les processus supprimés quand tous les indicateurs ont été déplacés', () => {
    const custom = normalizeKpiOrganization({
      processes: [{ id: 'custom', label: 'Missions' }], categories: [{ id: 'goals', label: 'Engagements', processId: 'custom' }],
    });
    expect(isKpiOrganization(custom)).toBe(true);
    expect(new Set(Object.values(custom.indicatorCategories))).toEqual(new Set(['goals']));
    expect(resolveObjectiveProcess(custom, { ...objective, indicatorId: null }, axis('Qualité'))).toBe('custom');
  });
});
