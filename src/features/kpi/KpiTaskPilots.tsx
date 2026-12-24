import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { QhsePolicyAdditionalOwner as Pilot, QhsePolicyOwnerOptions } from '../qhsePolicy/qhsePolicyModel';
import { matchingPilotGroups, pilotGroups, pilotKey, pilotPositions, pilotSearch } from './kpiPilotDirectory';
import './kpiTaskPilots.css';

type Props = {
  client: SupabaseClient;
  options: QhsePolicyOwnerOptions | null;
  suggestions: string[];
  value: Pilot[];
  onChange: (value: Pilot[]) => void;
};

export function KpiTaskPilots({ client, options, suggestions, value, onChange }: Props) {
  const listId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<{
    client: SupabaseClient; options: QhsePolicyOwnerOptions; positions: Awaited<ReturnType<typeof pilotPositions>>;
  }>();
  const positions = directory?.client === client && directory.options === options ? directory.positions : undefined;
  useEffect(() => {
    if (!open || !options || positions) return;
    let active = true;
    void pilotPositions(client, options).then((positions) => {
      if (active) setDirectory({ client, options, positions });
    });
    return () => { active = false; };
  }, [client, open, options, positions]);
  const groups = useMemo(() => options && positions ? pilotGroups(options, positions, suggestions) : [],
    [options, positions, suggestions]);
  const matches = matchingPilotGroups(groups, query);
  const custom = query.trim();
  const allowCustom = custom && positions && ![...value, ...groups.flatMap(({ choices }) => choices.map(({ pilot }) => pilot))]
    .some((pilot) => pilotSearch(pilot.label) === pilotSearch(custom));

  function remove(index: number) {
    onChange(value.filter((_, position) => position !== index));
  }
  function close() {
    setQuery('');
    setOpen(false);
    toggle.current?.focus();
  }
  return <div className="kpi-task-pilots" role="group" aria-label="Pilotes" onKeyDown={(event) => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }}>
    <div className="kpi-task-pilots-heading">
      <strong>Pilotes{value.length > 0 && ` (${value.length})`}</strong>
      <button type="button" ref={toggle} aria-expanded={open} aria-controls={listId} disabled={!options}
        onClick={() => open ? close() : setOpen(true)}>
        {open ? 'Replier la liste' : 'Choisir les pilotes'} <ChevronDown size={15} aria-hidden="true" />
      </button>
    </div>
    {!!value.length && <div className="kpi-task-pilot-chips">
      {value.map((pilot, index) => <button key={pilotKey(pilot)} type="button" aria-label={'Retirer ' + pilot.label}
        onClick={() => remove(index)}>
        <span>{pilot.label}</span><X size={14} aria-hidden="true" />
      </button>)}
    </div>}
    <div id={listId} hidden={!open}>
      {open && <div className="kpi-task-pilot-panel">
        <input type="search" autoFocus ref={search} maxLength={200} aria-label="Rechercher un pilote ou saisir un bureau"
          placeholder="Nom, fonction, navire ou bureau" value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
        {allowCustom && <button className="kpi-task-pilot-add" type="button" onClick={() => {
          onChange([...value, { kind: 'office', id: null, label: custom }]);
          setQuery('');
          search.current?.focus();
        }}><Plus size={15} aria-hidden="true" />Ajouter « {custom} » comme bureau</button>}
        {!positions ? <p role="status">Chargement des pilotes…</p> : !matches.length ? <p role="status">Aucun pilote trouvé.</p>
          : <div className="kpi-task-pilot-list">{matches.map(({ name, choices }) =>
            <div key={name} role="group" aria-label={name}>
              <strong>{name}</strong>
              {choices.map(({ pilot, role }) => {
                const index = value.findIndex((selected) => pilotKey(selected) === pilotKey(pilot)
                  || selected.label.toLocaleLowerCase('fr') === pilot.label.toLocaleLowerCase('fr'));
                return <label key={pilotKey(pilot)}>
                  <input type="checkbox" checked={index >= 0} aria-label={pilot.label}
                    onChange={() => index >= 0 ? remove(index) : onChange([...value, pilot])} />
                  <span>{pilot.label}</span>
                  {role && <small>{role}</small>}
                </label>;
              })}
            </div>)}</div>}
      </div>}
    </div>
  </div>;
}
