import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { parseFleetCapacitySections } from '../../../fleet/fleetCapacityModel';
import type { ManagerHomeViewer } from '../../managerHomeData';
import { searchVessel } from '../searchVessel';
import { tankActivities, visibleActivities, visibleLayers, withTankAlerts } from '../vesselActivity';
import OnboardFuel from './OnboardFuel';
import { previewFuelRpc, previewWaterSections } from './previewFuel';
import { fetchTankHistory } from './tankHistoryQuery';
import { buildTankLevels } from './tankLocations';
import { tankFluid } from './tankFluid';
import { useVesselTanks } from './useVesselTanks';
import { fuelSummary, vesselStock } from './useVesselFuel';
import { fetchVesselTanks, saveVesselTank, type VesselTankStatus } from './vesselTanks';

const vessel = { id: 8, name: 'GOURY', lengthOverall: 30, crew: [] };
const tank: VesselTankStatus = {
  vesselId: 8, key: 'main-1', name: 'Caisse 1 - 25-P', capacityLiters: 13280, liters: 1000, alert: 'none',
  comment: '', updatedAt: null, levelUpdatedAt: null, individualLevel: false, coversMain: true, version: 'v1',
};
const day = { ...tank, key: 'day', name: 'Journalière', liters: 900 };
const other = { ...tank, vesselId: 9, name: 'Autre navire', alert: 'danger' as const };

it.each(['marin', 'capitaine', 'direction', 'armement', 'admin'] as const)('le profil %s peut renseigner une cuve du bord sans accès au registre complet', async role => {
  const viewer: ManagerHomeViewer = { roles: [role], personId: 1, moduleKeys: ['home'] };
  const saved = { ...tank, version: 'v2', liters: 6500, alert: 'warning' as const, comment: 'À vérifier', individualLevel: true };
  let current = tank;
  const rpc = vi.fn(async (name: string) => {
    if (name === 'home_vessel_tanks') return { data: [other, current, day] };
    if (name === 'home_vessel_tank_history') return { data: [] };
    if (name !== 'home_save_vessel_tank') throw new Error('RPC inattendue');
    current = saved;
    return { data: saved };
  });
  const client = { rpc } as unknown as SupabaseClient;
  function View() {
    const [key, select] = useState<string>();
    const fuel = useVesselTanks(client, viewer, '2026-12-26', [vessel]).forVessel(vessel)!;
    return <><output>{fuelSummary(fuel)}</output>
      <OnboardFuel client={client} vessel={vessel} fuel={fuel} tankKey={key} selectTank={select} /></>;
  }
  render(<View />);
  const label = /Caisse 1 - 25-P/;
  fireEvent.click(await screen.findByRole('button', { name: label }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('home_vessel_tank_history', expect.objectContaining({
    p_vessel_id: vessel.id, p_key: tank.key,
  })));
  expect(screen.queryByText('Autre navire')).toBeNull();
  expect(screen.queryByText('Relevé complet des soutes')).toBeNull();
  fireEvent.change(screen.getByLabelText('Niveau'), { target: { value: '6500' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Orange' }));
  fireEvent.change(screen.getByLabelText('Commentaire'), { target: { value: 'À vérifier' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  expect(await screen.findByRole('button', { name: label })).toHaveAttribute('data-alert', 'warning');
  expect(rpc).toHaveBeenCalledWith('home_save_vessel_tank', {
    p_vessel_id: 8, p_key: 'main-1', p_liters: 6500, p_alert: 'warning', p_comment: 'À vérifier', p_expected_version: 'v1',
  });
  await waitFor(() => expect(document.querySelector('output')).toHaveTextContent('6,5 m³'));
  const items = tankActivities(vessel, [current, day, other]);
  const alerts = withTankAlerts([], items, false);
  expect(alerts).toMatchObject([{ layer: 'tanks', tone: 'warning', title: tank.name }]);
  expect(withTankAlerts([], items, true)).toHaveLength(2);
  expect(visibleActivities(alerts, ['crew'])).toEqual([]);
  expect(searchVessel('tank verifier', alerts, [], visibleLayers(viewer), []).results).toEqual(alerts);
  expect(vesselStock({ tanks: [saved, day], refresh: vi.fn() })).toMatchObject({ fuelLiters: 6500, capacityLiters: 13280 });
});

it('distingue les caisses à gasoil, les réserves d’eau et les autres fluides', () => {
  expect([tank, day].map(tankFluid)).toEqual(['diesel', 'diesel']);
  const fluid = (sectionName: string) => tankFluid({ key: 'capacity-1', sectionName, name: 'Tank 6' });
  expect(fluid('Eau Douce')).toBe('water');
  expect(fluid('Fresh water')).toBe('water');
  expect(fluid('Gasoil')).toBe('diesel');
  expect(fluid('Sludges - Eau huileuse')).toBe('other');
  expect(fluid('Eaux usées')).toBe('other');
  expect(fluid('Réserve d’huile')).toBe('other');
});

it('partage les huit cuves et la réserve globale du KROKDUR entre Navires et la vue 3D en démonstration', async () => {
  const names = ['GOURY', 'LE ROZEL', 'LANDEMER', 'SUROIT', "L'ILE DE FRANCE", 'KROKDUR', 'HOLENN EUSA',
    'HIRONDELLE DE LA MANCHE', 'BBTM TENDER 1'];
  const fleet = names.map((name, i) => ({ name, id: 920 + i }));
  const client = { rpc: (name: string) => previewFuelRpc(name, {}, fleet) } as unknown as SupabaseClient;
  const rows = (await fetchVesselTanks(client)).filter(row => tankFluid(row) === 'water');
  expect(rows).toHaveLength(9);
  for (const { name, id } of fleet) {
    const { sections, error } = parseFleetCapacitySections(previewWaterSections(name));
    expect(error).toBeNull();
    const tanks = rows.filter(row => row.vesselId === id);
    expect(sections?.flatMap(section => section.tanks)).toEqual(tanks.map(row => ({
      id: row.key.slice('capacity-'.length), name: row.name, capacityLiters: row.capacityLiters, showInSoutes: true,
    })));
    if (name === 'KROKDUR') expect(tanks).toMatchObject([{ name: 'Réserve totale d’eau douce', capacityLiters: 150 }]);
    expect(buildTankLevels(name, tanks).filter(level => level.liters !== null)).toHaveLength(name === 'KROKDUR' ? 0 : tanks.length);
  }
});

it('actualise le remplissage et l’historique de l’eau sans modifier le total de gasoil en démonstration', async () => {
  const demo = { ...vessel, id: 901 };
  const client = { rpc: (name: string, args: Record<string, unknown> = {}) => previewFuelRpc(name, args, [demo]) } as unknown as SupabaseClient;
  const before = await fetchVesselTanks(client);
  const water = before.find(row => row.name.endsWith('50-P'))!;
  const full = await saveVesselTank(client, water, { liters: 8090, alert: 'warning', comment: 'Plein' });
  await saveVesselTank(client, full, { liters: 8090, alert: 'none', comment: 'Vérifié' });
  const after = await fetchVesselTanks(client);
  expect(buildTankLevels(vessel.name, after).find(level => level.code === '50-P')).toMatchObject({ fluid: 'water', fraction: 1 });
  const rows = await fetchTankHistory(client, demo.id, water.key, 0);
  expect(rows).toMatchObject([
    { source: 'individual', alert: 'none', liters: null, levelChanged: false, comment: 'Vérifié' },
    { source: 'individual', alert: 'warning', liters: 8090, levelChanged: true, comment: 'Plein' },
    { source: 'register', alert: null, levelChanged: true },
  ]);
  expect((await fetchTankHistory(client, demo.id, water.key, 2))).toEqual(rows.slice(-1));
  expect(vesselStock({ tanks: after, refresh: vi.fn() })).toEqual(vesselStock({ tanks: before, refresh: vi.fn() }));
  expect(vesselStock({ tanks: after, refresh: vi.fn() }).capacityLiters).toBe(116030);
});

it('n’invente aucun niveau si une cuve principale est inconnue ou masquée', () => {
  const first = { ...tank, liters: 0, individualLevel: true };
  const second = { ...tank, key: 'main-2', liters: null };
  expect(fuelSummary({ tanks: [first, second], refresh: vi.fn() })).toBe('Relevé partiel');
  expect(fuelSummary({ tanks: [{ ...first, coversMain: false }], refresh: vi.fn() })).toBe('Relevé partiel');
  expect(fuelSummary({ tanks: [first, day], refresh: vi.fn() })).toMatch(/0 m³ · 0\s%/);
});

it('refuse les doublons, les réponses hors cible et les conflits de version', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: [tank, tank] }).mockResolvedValueOnce({ data: other })
    .mockResolvedValueOnce({ error: { code: '40001' } });
  const client = { rpc } as unknown as SupabaseClient;
  await expect(fetchVesselTanks(client)).rejects.toThrow('invalides');
  await expect(saveVesselTank(client, tank, tank)).rejects.toThrow('invalides');
  await expect(saveVesselTank(client, tank, tank)).rejects.toThrow('modifiée');
});
