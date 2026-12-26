import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetAssets, fleetLength } from '../../../fleet/fleetDisplay';
import { crewFunctionRank } from '../../../planning/planningCrewPreferences';
import { assertHomeReadRevision, cachedHomeRead, discardHomeRead, homeReadContext, homeReadRevision } from '../../homeReadCache';
import type { ManagerHomeItem, ManagerHomeViewer } from '../../managerHomeData';
import { performanceToday } from '../../processPerformance';

export interface HomeCrewMember {
  personId: number;
  name: string;
  functionLabel: string;
  station: 'bridge' | 'engine' | 'aft';
  canOpenHr?: boolean;
  canOpenHours?: boolean;
}

export interface HomeVessel {
  id: number;
  name: string;
  lengthOverall: number | null;
  demoRegisterIds?: Record<string, number>;
  crew: HomeCrewMember[];
}

interface VesselRow {
  id: number;
  name: string;
  length_overall: string | null;
  demoRegisterIds?: Record<string, number>;
  crew: Omit<HomeCrewMember, 'station'>[];
}

function crewStation(label: string): HomeCrewMember['station'] {
  const role = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  if (/\b(meca\w*|machine\w*|engine\w*|motoriste)\b/.test(role)) return 'engine';
  // A second captain joins the deck team, even when "capitaine" is in the title.
  if (/^(capitaine|captain|commandant|patron|master)\b/.test(role)) return 'bridge';
  return 'aft';
}

function mapVessels(rows: VesselRow[], viewer: ManagerHomeViewer): HomeVessel[] {
  const office = viewer.roles.some(role => role === 'admin' || role === 'direction' || role === 'armement');
  return rows.filter(vessel => !/^BR[\s-]*71$/i.test(vessel.name.trim())
      && (office || vessel.crew.some(person => person.personId === viewer.personId)))
    .map(vessel => ({
      id: vessel.id,
      name: vessel.name,
      lengthOverall: fleetLength(vessel) || null,
      ...(vessel.demoRegisterIds ? { demoRegisterIds: vessel.demoRegisterIds } : {}),
      crew: vessel.crew.map(person => ({
        ...person,
        name: person.name.trim() || 'Marin ' + person.personId,
        station: crewStation(person.functionLabel),
      })).sort((a, b) => crewFunctionRank(a.functionLabel) - crewFunctionRank(b.functionLabel)
        || a.name.localeCompare(b.name, 'fr')),
    }))
    .sort(compareFleetAssets);
}

/** Client identity only partitions the home cache. PostgreSQL determines the actual scope. */
export async function fetchHomeVessels(client: SupabaseClient, viewer: ManagerHomeViewer, today = new Date()): Promise<HomeVessel[]> {
  if (!viewer.roles.length || (!viewer.personId && viewer.roles.every(role => role === 'marin' || role === 'capitaine'))) return [];
  const key = homeReadContext('home-vessel-roster', viewer.roles, viewer.personId, viewer.moduleKeys, performanceToday(today));
  const pending = cachedHomeRead(client, key, async () => {
    const revision = homeReadRevision(client);
    const { data, error } = await client.rpc('home_vessel_roster');
    assertHomeReadRevision(client, revision);
    if (error || !Array.isArray(data)) throw new Error('Équipages et navires indisponibles.');
    return mapVessels(data, viewer);
  });
  void pending.catch(() => discardHomeRead(client, key, pending));
  return pending;
}

export function crewMemberAlerts(member: HomeCrewMember, items: readonly ManagerHomeItem[]): ManagerHomeItem[] {
  return items.filter(item => item.personId === member.personId && (item.group === 'humanResources' || item.group === 'workingTime'));
}
