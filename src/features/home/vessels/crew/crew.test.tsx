import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildManagerHomeItems } from '../../managerHomeData';
import { performanceToday } from '../../processPerformance';
import { CrewMemberDetails, crewMemberAlerts, fetchHomeVessels } from './index';

const crew = ['Capitaine', '2nd Capitaine', 'Chef mécanicien', 'Matelot'].map((functionLabel, index) => ({
  personId: index + 1, name: 'Marin ' + (index + 1), functionLabel,
}));
const fleet = [
  { id: 4, name: 'BR71', length_overall: null, crew },
  { id: 2, name: 'KROKDUR', length_overall: null, crew: [] },
  { id: 1, name: 'GOURY', length_overall: '30,62 m', crew },
  { id: 3, name: 'Autre', length_overall: '35 m', crew: [] },
];
function rosterClient() {
  const rpc = vi.fn(async () => ({ data: fleet, error: null }));
  let signOut: () => void = () => undefined;
  const auth = { onAuthStateChange: (listener: (event: string) => void) => { signOut = () => listener('SIGNED_OUT'); } };
  return { client: { rpc, auth } as unknown as SupabaseClient, rpc, signOut: () => signOut() };
}
const items = buildManagerHomeItems({
  purchases: [], procedures: [], fleetCertificates: [], people: [],
  hrDocuments: [1, 4].map(person_id => ({ id: person_id, person_id, person_name: 'Homonyme', title: 'Brevet ' + person_id,
    expires_on: null, medical_unfit: false, category_key: 'deck', status: 'missing' })),
  workingTimeCalculations: [{ id: 7, person_id: 4, local_window_end_date: performanceToday(),
    calculated_at: null, is_compliant: false, rest_24h_seconds: 10, longest_rest_24h_seconds: 10, violation_codes: ['rest_24h'] }],
}, new Date());

describe('Accueil · équipage au poste du jour', () => {
  it('uses the nine model IDs from the local fleet demo, ordered by length', async () => {
    const { previewSupabaseClient } = await import('../../../preview/previewSupabaseClient');
    const vessels = await fetchHomeVessels(previewSupabaseClient, { roles: ['admin'], personId: 9301 });
    expect(vessels.map(v => [v.id, v.name])).toEqual([
      [1, 'GOURY'], [349, "L'ILE DE FRANCE"], [5, 'LANDEMER'], [9210, 'LE ROZEL'], [9211, 'SUROIT'],
      [9212, 'KROKDUR'], [350, 'HIRONDELLE DE LA MANCHE'], [351, 'HOLENN EUSA'], [14, 'BBTM TENDER 1'],
    ]);
    expect(vessels[0].crew.map(m => m.station)).toEqual(['bridge', 'engine', 'aft', 'aft']);
  });

  it.each(['admin', 'direction', 'armement'] as const)('shows all vessels for %s and places all four duties', async role => {
    const { client, rpc } = rosterClient();
    const vessels = await fetchHomeVessels(client, { roles: [role], personId: null });
    expect(rpc).toHaveBeenCalledWith('home_vessel_roster');
    expect(vessels.map(v => v.id)).toEqual([3, 1, 2]);
    expect(vessels[1].lengthOverall).toBe(30.62);
    expect(vessels[1].crew.map(m => [m.functionLabel, m.station])).toEqual([
      ['Capitaine', 'bridge'], ['Chef mécanicien', 'engine'], ['2nd Capitaine', 'aft'], ['Matelot', 'aft'],
    ]);
  });

  it.each(['marin', 'capitaine'] as const)('never broadens a %s profile without assignment or linked identity', async role => {
    const { client, rpc, signOut } = rosterClient();
    expect(await fetchHomeVessels(client, { roles: [role], personId: null })).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    expect(await fetchHomeVessels(client, { roles: [role], personId: 99 })).toEqual([]);
    const profile = { roles: [role], personId: 1 };
    const [a, b] = await Promise.all([fetchHomeVessels(client, profile), fetchHomeVessels(client, profile)]);
    expect(a.map(v => v.id)).toEqual([1]);
    expect(a).toBe(b);
    expect(rpc).toHaveBeenCalledTimes(2);
    const stale = fetchHomeVessels(client, { roles: [role], personId: 4 });
    signOut();
    await expect(stale).rejects.toThrow('contexte');
  });

  it('links only the signed-in Marin’s own alerts, personnel file and daily entry', async () => {
    const { client } = rosterClient();
    const [vessel] = await fetchHomeVessels(client, { roles: ['marin'], personId: 4 });
    const self = vessel.crew.find(m => m.personId === 4)!;
    expect(crewMemberAlerts(self, items).map(alert => alert.id).sort()).toEqual(['hr-document-4', 'working-time-7']);
    const onOpen = vi.fn();
    const view = (member: typeof self) => <CrewMemberDetails member={member} items={items} roles={['marin']} personId={4} onOpen={onOpen} />;
    const { rerender } = render(view(self));
    fireEvent.click(screen.getByRole('button', { name: 'Suivi du temps de travail' }));
    expect(onOpen).toHaveBeenLastCalledWith(self, 'workingTime');
    fireEvent.click(screen.getByRole('button', { name: 'Fiche RH' }));
    expect(onOpen).toHaveBeenLastCalledWith(self, 'humanResources');
    fireEvent.click(screen.getByRole('button', { name: /Brevet 4/ }));
    expect(onOpen).toHaveBeenLastCalledWith(self, 'humanResources', '/modules/humanResources?person=4&document=4');
    fireEvent.click(screen.getByRole('button', { name: /Repos insuffisant/ }));
    expect(onOpen).toHaveBeenLastCalledWith(self, 'workingTime', '/modules/workingTime?person=4&date=' + performanceToday());
    rerender(view(vessel.crew[0]));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('Marin 1')).toBeVisible();
  });

  it('requires both the captain day permission and module access for another sailor', () => {
    const member = { ...crew[3], station: 'aft' as const, canOpenHr: true, canOpenHours: false };
    const view = (canOpenHours: boolean) => <CrewMemberDetails member={{ ...member, canOpenHours }} items={items}
      roles={['capitaine']} personId={1} moduleKeys={['workingTime']} onOpen={vi.fn()} />;
    const { rerender } = render(view(false));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    rerender(view(true));
    expect(screen.getByRole('button', { name: 'Suivi du temps de travail' })).toBeVisible();
    expect(screen.queryByText(/Brevet 4/)).not.toBeInTheDocument();
  });
});
