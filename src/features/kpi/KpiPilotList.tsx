import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { fetchQhsePolicyOwnerOptions } from '../qhsePolicy/qhsePolicyQueries';
import { matchingPilotGroups, pilotGroups, pilotKey, pilotPositions } from './kpiPilotDirectory';

export function KpiPilotList({ client, search }: { client: SupabaseClient; search: string }) {
  const [directory, setDirectory] = useState<{ client: SupabaseClient; groups: ReturnType<typeof pilotGroups> | null }>();
  useEffect(() => {
    let active = true;
    void fetchQhsePolicyOwnerOptions(client).then(async (options) => {
      if (!active) return;
      const positions = await pilotPositions(client, options);
      if (active) setDirectory({ client, groups: pilotGroups(options, positions, []) });
    }).catch(() => { if (active) setDirectory({ client, groups: null }); });
    return () => { active = false; };
  }, [client]);
  if (directory?.client !== client) return <p role="status">Chargement des pilotes…</p>;
  if (!directory.groups) return <p role="status">La liste des pilotes est indisponible.</p>;
  const groups = matchingPilotGroups(directory.groups, search);
  if (!groups.length) return <p role="status">Aucun pilote trouvé.</p>;
  return <>{groups.map(({ name, choices }) =>
    <section key={name} className="kpi-maturity-directory" aria-label={name}>
      <h3>{name} <span>({choices.length})</span></h3>
      <ul>{choices.map(({ pilot, role }) => <li key={pilotKey(pilot)}>
        <span>{pilot.label}</span>{role && <small> · {role}</small>}
      </li>)}</ul>
    </section>)}</>;
}
