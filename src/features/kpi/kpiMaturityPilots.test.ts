import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchActionPlanData } from '../actionPlan/actionPlanQueries';
import { fetchKpiMaturityPeople, kpiMaturityGroups } from './kpiMaturityPilots';

function directory(rows: Record<string, unknown>[], error: unknown = null) {
  const select = vi.fn().mockReturnThis();
  const range = vi.fn(async (start: number, end: number) => ({ data: rows.slice(start, end + 1), error }));
  const query = { select, range, or: vi.fn().mockReturnThis(), gt: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis() };
  const from = vi.fn(() => query);
  return { client: { from } as unknown as SupabaseClient, from, ...query };
}

describe('Pilotes de maturité des processus', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('retrouve les pilotes de la préversion depuis la flotte KPI et les collaborateurs en poste', async () => {
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { vessels } = await fetchActionPlanData(client);
    const groups = kpiMaturityGroups(vessels);
    expect(groups).toContain('Capitaines GOURY');
    expect(groups.some((label) => /ARMEMENT|YARD/.test(label))).toBe(false);
    vi.useFakeTimers().setSystemTime(new Date('2026-12-24T09:00:00Z'));
    const people = await fetchKpiMaturityPeople(client);
    expect(people).toEqual(expect.arrayContaining(['Camille DURAND', 'Luc MARTIN']));
    expect(people).not.toContain('Ancien MARIN');
  });

  it('propose les trois collectifs de chaque navire actif dans l’ordre de la flotte, hors bureaux et quais', () => {
    expect(kpiMaturityGroups([
      { id: 1, name: 'Le Rozel', assetKind: 'vessel' },
      { id: 2, name: 'Yard - LE HAVRE', assetKind: 'quay' },
      { id: 3, name: 'Cherbourg', assetKind: 'office' },
      { id: 4, name: 'GOURY', assetKind: 'vessel' },
      { id: 5, name: 'Armement - Cherbourg' },
    ])).toEqual([
      'Capitaines GOURY', 'Chefs Mécaniciens GOURY', 'Équipages GOURY',
      'Capitaines LE ROZEL', 'Chefs Mécaniciens LE ROZEL', 'Équipages LE ROZEL',
    ]);
  });

  it('retient le personnel à terre et embarqué en poste à Paris, y compris avant une réembauche déjà prévue', async () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-23T23:30:00Z'));
    const data = directory([
      { id: 1, first_name: 'Luc', last_name: 'MARTIN', hired_on: '2026-12-24', active: false, role_label: 'Navigant' },
      { id: 2, first_name: ' Camille ', last_name: 'DURAND', hired_on: '2024-06-11', departed_on: '2026-12-25', role_label: 'Sédentaire' },
      { id: 3, first_name: 'Ancien', last_name: 'MARIN', hired_on: '2022-05-01', departed_on: '2026-12-24', active: true },
      { id: 4, first_name: 'Embauche', last_name: 'FUTURE', hired_on: '2026-12-25' },
      { id: 5, first_name: 'Élodie', last_name: 'LE ROY', hired_on: '2027-01-15', employment_periods: [
        { hiredOn: '2025-03-01', departedOn: '2026-12-30' }, { hiredOn: '2027-01-15', departedOn: '' },
      ] },
      { id: 6, first_name: 'Entre', last_name: 'CONTRATS', hired_on: '2027-01-15', employment_periods: [
        { hiredOn: '2025-03-01', departedOn: '2026-12-22' }, { hiredOn: '2027-01-15', departedOn: '' },
      ] },
    ]);
    await expect(fetchKpiMaturityPeople(data.client)).resolves.toEqual(['Camille DURAND', 'Élodie LE ROY', 'Luc MARTIN']);
    expect(data.or).toHaveBeenCalledWith('departed_on.is.null,departed_on.gt.2026-12-24');
    expect(data.gt).toHaveBeenCalledWith('hired_on', '2026-12-24');
  });

  it('lit toutes les pages du répertoire sans charger les historiques en l’absence de contrat futur', async () => {
    const data = directory(Array.from({ length: 501 }, (_, id) => ({
      id, first_name: 'Personne', last_name: String(id), hired_on: '2020-01-01', departed_on: null,
    })));
    await expect(fetchKpiMaturityPeople(data.client)).resolves.toHaveLength(501);
    expect(data.from.mock.calls).toEqual([['people'], ['people']]);
    expect(data.range).toHaveBeenLastCalledWith(500, 999);
    expect(data.select.mock.calls).toEqual(Array(2).fill(['id,first_name,last_name,hired_on,departed_on']));
  });

  it('remonte une erreur de droits au lieu d’afficher un annuaire vide', async () => {
    const data = directory([], { code: '42501' });
    await expect(fetchKpiMaturityPeople(data.client)).rejects.toMatchObject({ code: '42501' });
    expect(data.from).toHaveBeenCalledExactlyOnceWith('people');
  });
});
