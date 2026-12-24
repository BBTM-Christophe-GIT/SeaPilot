import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchQhsePolicySnapshot, setQhsePolicyObjectiveArchived } from '../qhsePolicy/qhsePolicyQueries';
import { defaultKpiOrganization } from './kpiOrganization';
import { fetchKpiOrganization, saveKpiOrganization } from './kpiOrganizationQueries';

function fake(data: unknown, code?: string) {
  const rpc = vi.fn().mockResolvedValue({ data, error: code ? { code } : null });
  return { rpc, client: { rpc } as unknown as SupabaseClient };
}

describe('shared KPI organization', () => {
  it('uses the server edit permission and restores the missing keys of a previous catalogue', async () => {
    const config = defaultKpiOrganization();
    config.processes[0].label = 'Personnel';
    const omitted = config.indicatorOrder.pop()!;
    delete config.indicatorCategories[omitted];
    const db = fake({ can_edit: false, revision: 3, config });
    const value = await fetchKpiOrganization(db.client);
    expect(value.canEdit).toBe(false);
    expect(value.revision).toBe(3);
    expect(value.config?.processes[0].label).toBe('Personnel');
    expect(value.config?.indicatorOrder).toContain(omitted);
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('kpi_organization_snapshot');
  });

  it('rejects invalid snapshots, drafts and unexpected revisions without retrying a write', async () => {
    await expect(fetchKpiOrganization(fake({ revision: 3, config: null, can_edit: true }).client)).rejects.toThrow('incomplète');
    await expect(fetchKpiOrganization(fake(null, 'PGRST202').client)).rejects.toThrow('mise à jour de la base');
    await expect(fetchKpiOrganization(fake(null, '42501').client)).rejects.toThrow('profil');
    const db = fake(1);
    const config = defaultKpiOrganization();
    await expect(saveKpiOrganization(db.client, config, -1)).rejects.toThrow('Actualisez');
    await expect(saveKpiOrganization(db.client, { ...config, indicatorOrder: [] }, 0)).rejects.toThrow('Vérifiez');
    await expect(saveKpiOrganization(db.client, {
      ...config, targets: { 'safety.tf': { target: 7, weight: -1, direction: 'max' } },
    }, 0)).rejects.toThrow('cibles');
    expect(db.rpc).not.toHaveBeenCalled();
    await expect(saveKpiOrganization(db.client, config, 2)).rejects.toThrow('Révision');
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith('kpi_save_organization', { p_config: config, p_expected_revision: 2 });
  });

  it('stores edits in the demo module only, rejects conflicts and protects archived objectives', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    expect(await fetchKpiOrganization(client)).toEqual({ config: null, revision: 0, canEdit: true });
    const objective = (await fetchQhsePolicySnapshot(client)).objectives[0];
    const config = defaultKpiOrganization();
    config.processes.unshift({ id: 'custom-01', label: 'Formation' });
    config.categories.unshift({ id: 'custom-02', processId: 'custom-01', label: 'Revalidation' });
    config.indicatorCategories['brevet.revalidation'] = 'custom-02';
    config.indicatorOrder.reverse();
    config.objectiveProcesses[objective.id] = 'custom-01';
    config.targets['radar.humanResources.medical'].target = null;
    config.targets['brevet.revalidation'] = { target: 4.25, weight: 0.5, direction: 'max' };
    expect(await saveKpiOrganization(client, config, 0)).toBe(1);
    config.processes[0].label = 'Modification locale';
    const saved = await fetchKpiOrganization(client);
    expect(saved.config?.processes[0].label).toBe('Formation');
    expect(saved.config?.indicatorOrder).toEqual(config.indicatorOrder);
    expect(saved.config?.indicatorCategories['brevet.revalidation']).toBe('custom-02');
    expect(saved.config?.targets).toEqual(config.targets);
    await expect(saveKpiOrganization(client, config, 0)).rejects.toThrow('modifiée entre-temps');
    await setQhsePolicyObjectiveArchived(client, objective.id, true, objective.revision);
    expect(await saveKpiOrganization(client, config, 1)).toBe(2);
    const changed = { ...config, objectiveProcesses: { [objective.id]: 'humanResources' } };
    await expect(saveKpiOrganization(client, changed, 2)).rejects.toThrow('objectifs actifs');
    expect(await fetchKpiOrganization(client)).toEqual({ config, revision: 2, canEdit: true });
  });
});
