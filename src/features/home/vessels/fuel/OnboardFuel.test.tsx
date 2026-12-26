import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SeaOperationFleetFuelLevel } from '../../../seaOperations/seaOperationFleetFuelQuery';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeVessel } from '../crew/roster';
import OnboardFuel from './OnboardFuel';
import { previewFuelRpc } from './previewFuel';
import { fuelSummary, useVesselFuel } from './useVesselFuel';

const vessel: HomeVessel = { id: 8, name: 'GOURY', lengthOverall: 30.62, crew: [] };
const other: HomeVessel = { ...vessel, id: 9, name: 'LANDEMER' };
const level: SeaOperationFleetFuelLevel = {
  vesselId: 8, vesselName: 'GOURY', lengthOverall: '30.62', maxSpeedKnots: null, capacityLiters: 2000, fuelLiters: 750,
  measuredAt: null, source: 'baseline', baselineDate: '2026-12-24', baselineFuelLiters: 750, deductedFuelLiters: null,
  refuelLiters: null, canSetBaseline: false, rateLitersPerHour: null, rateSampleCount: 0,
};
const day = '2026-12-26';
const admin: ManagerHomeViewer = { roles: ['admin'], personId: null };
const clientWith = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient;

afterEach(() => vi.useRealTimers());

describe('Soutes à bord', () => {
  it('ne lit que si le module est autorisé et conserve le périmètre commun de la carte et du registre', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [level, { ...level, vesselId: 7 }], error: null });
    const client = clientWith(rpc);
    const { result, rerender } = renderHook(({ viewer }: { viewer: ManagerHomeViewer }) =>
      useVesselFuel(client, viewer, day, [vessel, other]), { initialProps: { viewer: { ...admin, moduleKeys: [] } as ManagerHomeViewer } });
    expect(rpc).not.toHaveBeenCalled();
    expect(result.current.forVessel(vessel)).toBeUndefined();
    rerender({ viewer: admin });
    await waitFor(() => expect(result.current.forVessel(vessel)?.level?.fuelLiters).toBe(750));
    expect(result.current.forVessel(other)).toBeUndefined();
    expect(result.current.forVessel({ ...vessel, id: 7 })).toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
    rerender({ viewer: { ...admin, moduleKeys: [] } });
    expect(result.current.forVessel(vessel)).toBeUndefined();
  });

  it.each([
    { role: 'marin', canSetBaseline: false, canEdit: false },
    { role: 'capitaine', canSetBaseline: false, canEdit: false },
    { role: 'capitaine', canSetBaseline: true, canEdit: true },
    { role: 'armement', canSetBaseline: true, canEdit: true },
    { role: 'direction', canSetBaseline: true, canEdit: true },
  ] as const)('respecte le droit de saisie du profil $role · $canSetBaseline', async ({ role, canSetBaseline, canEdit }) => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...level, canSetBaseline }], error: null });
    const client = clientWith(rpc);
    const { result } = renderHook(() => useVesselFuel(client, { roles: [role], personId: 2 }, day, [vessel]));
    await waitFor(() => expect(result.current.forVessel(vessel)?.level).toBeDefined());
    render(<OnboardFuel client={client} vessel={vessel} fuel={result.current.forVessel(vessel)!} />);
    expect(screen.getByRole('meter', { name: 'Stock de carburant' })).toHaveAttribute('aria-valuenow', '37.5');
    expect(Boolean(screen.queryByRole('button', { name: 'Relevé complet des soutes' }))).toBe(canEdit);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('distingue une soute vide, une mesure absente, une capacité inconnue et une erreur réseau', () => {
    const refresh = vi.fn();
    expect(fuelSummary({ refresh, level: { ...level, fuelLiters: 0 } })).toMatch(/^0 L · 0\s%$/);
    expect(fuelSummary({ refresh, level: { ...level, fuelLiters: null } })).toBe('Non renseigné');
    expect(fuelSummary({ refresh, level: { ...level, capacityLiters: null } })).toBe('750 L');
    expect(fuelSummary({ refresh, error: true })).toBe('Indisponible');
  });

  it('enregistre dans le même volet, recharge la flotte et respecte le contrôle de version', async () => {
    vi.setSystemTime(new Date('2026-12-26T14:30:00Z'));
    const rpc = vi.fn(async (name: string, args: Record<string, unknown> = {}) => previewFuelRpc(name, args, [{ ...vessel, name: 'NAVIRE TEST' }, other]));
    const client = clientWith(rpc);
    function Panel() {
      const fuel = useVesselFuel(client, admin, day, [vessel, other]);
      return <OnboardFuel client={client} vessel={vessel} fuel={fuel.forVessel(vessel)!} />;
    }
    render(<Panel />);
    const edit = () => screen.getByRole('button', { name: 'Relevé complet des soutes' });
    await screen.findByRole('region', { name: 'Dernier relevé Soutes' });
    fireEvent.click(edit());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText('Navire')).toBeNull();
    const fields = await screen.findAllByLabelText('Niveau');
    fireEvent.change(fields[0], { target: { value: '8000' } });
    fireEvent.change(fields[1], { target: { value: '2000' } });
    const save = screen.getByRole('button', { name: 'Enregistrer les niveaux' });
    expect(save).toBeDisabled();
    fireEvent.change(fields[0], { target: { value: '1000' } });
    fireEvent.click(save);
    await screen.findByText('Relevé de soutes enregistré.');
    await waitFor(() => expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '25'));
    expect(rpc).toHaveBeenCalledWith('sea_operation_save_fuel_tanks', expect.objectContaining({
      p_vessel_id: vessel.id, p_date: day, p_time: '15:30', p_expected_version: null,
    }));
    fireEvent.click(edit());
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier le relevé de 15:30' }));
    expect((await screen.findAllByLabelText('Niveau'))[0]).toHaveValue(1000);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les niveaux' }));
    await screen.findByText('Relevé de soutes enregistré.');
    expect(rpc).toHaveBeenCalledWith('sea_operation_save_fuel_tanks', expect.objectContaining({ p_expected_version: 1 }));
    expect(rpc.mock.calls.filter(([name]) => name === 'sea_operation_fleet_fuel')).toHaveLength(3);
  });
});
