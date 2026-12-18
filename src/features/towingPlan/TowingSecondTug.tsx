import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetAssets, normalizeFleetName } from '../fleet/fleetDisplay';
import { fetchVesselGear } from '../fleet/vesselGear';
import type { TowingDraft } from './towingPlanModel';
import { towingVesselLength, type LiftingVessel } from './towingPlanQueries';
import { Measure } from './TowingMeasure';
import type { SecondTug } from './towingSecondTugModel';

interface Props {
  client: SupabaseClient;
  vessels: LiftingVessel[];
  vesselId: number;
  plan: TowingDraft;
  hasDrawing?: boolean;
  disabled: boolean;
  onChange: (secondTug?: SecondTug) => void;
  onTrain?: () => void;
}

type Views = Pick<Awaited<ReturnType<typeof fetchVesselGear>>, 'planPath' | 'profilePath'>;

const fallbackBeam = (lengthM: number) => Math.min(lengthM, Math.max(.001, Math.round(lengthM * 360) / 1000));

export function TowingSecondTug({ client, vessels, vesselId, plan, hasDrawing, disabled, onChange, onTrain }: Props) {
  const company = vessels.find(v => v.id === vesselId)?.company_id;
  const fleet = useMemo(() => vessels.filter(v => v.company_id === company && v.id !== vesselId && v.active !== false)
    .sort(compareFleetAssets), [company, vessels, vesselId]);
  const [request, setRequest] = useState(0);
  const [catalog, setCatalog] = useState<Map<number, Views | undefined>>();
  const [missingLength, setMissingLength] = useState<LiftingVessel>();
  const [length, setLength] = useState('');
  const [name, setName] = useState<string>();

  // Only metadata is read when the section opens. The chosen revisions are
  // then stored in the plan and their private images loaded with its sources.
  useEffect(() => {
    if (!request) return;
    let active = true;
    void Promise.all(fleet.map(async ({ id }) => {
      try {
        const { planPath, profilePath } = await fetchVesselGear(client, id);
        return [id, { planPath, profilePath }] as const;
      } catch {
        return [id, undefined] as const;
      }
    })).then(entries => { if (active) setCatalog(new Map(entries)); });
    return () => { active = false; };
  }, [client, fleet, request]);

  const tug = plan.secondTug;
  const selected = missingLength?.id ?? tug?.id ?? tug?.kind ?? '';
  const position = { side: tug?.side ?? (plan.layout?.alongside === 'port' ? 'starboard' : 'port'), offset: tug?.offset ?? 0 } as const;
  const schematic = tug?.kind === 'generic' || !hasDrawing;
  const current = tug?.kind === 'fleet' ? catalog?.get(tug.id) : undefined;

  function chooseVessel(vessel: LiftingVessel, lengthM: number) {
    const views = catalog?.get(vessel.id);
    if (!views) return;
    const vesselName = normalizeFleetName(vessel.name);
    setMissingLength(undefined);
    onChange({ ...position, ...views, kind: 'fleet', id: vessel.id, name: vesselName, lengthM,
      beamM: fallbackBeam(lengthM), orientation: vesselName === 'SUROIT' ? 180 : 0 });
  }

  function select(key: string) {
    setMissingLength(undefined);
    setName(undefined);
    if (!key) return onChange(undefined);
    if (key === 'generic') {
      onChange({ ...position, kind: 'generic', name: 'Remorqueur générique', lengthM: 28, beamM: 11, orientation: 0 });
      return;
    }
    const vessel = fleet.find(v => String(v.id) === key);
    if (!vessel) return;
    const metres = towingVesselLength(vessel);
    if (metres) chooseVessel(vessel, metres);
    else {
      setMissingLength(vessel);
      setLength('');
    }
  }

  return <details className="tp-tool-section" onToggle={event => {
    if (event.currentTarget.open && !request) setRequest(1);
  }}>
    <summary>Deuxième remorqueur</summary>
    <fieldset className="tp-fields tp-tool-body tp-dock-fields" disabled={disabled}>
      <label>Deuxième remorqueur
        <select value={selected} onChange={event => select(event.target.value)}>
          <option value="">Aucun</option>
          <option value="generic">Générique · Remorqueur portuaire</option>
          <optgroup label="Flotte BBTM">
            {tug?.kind === 'fleet' && !fleet.some(v => v.id === tug.id) &&
              <option value={tug.id} disabled>{tug.name} · Indisponible</option>}
            {fleet.map(v => <option key={v.id} value={v.id} disabled={!catalog?.get(v.id)}>{v.name}</option>)}
          </optgroup>
        </select>
      </label>
      {!catalog && fleet.length > 0 && <small role="status">Chargement des fiches de la flotte…</small>}
      {catalog && fleet.some(v => !catalog.get(v.id)) && <>
        <small role="alert">Certaines fiches de la flotte sont indisponibles.</small>
        <button type="button" className="sp-button sp-button--secondary" onClick={() => {
          setCatalog(undefined);
          setRequest(request + 1);
        }}>Réessayer</button>
      </>}
      {missingLength ? <>
        <small>La longueur de {missingLength.name} manque dans sa fiche. Renseignez-la pour l’ajouter au plan.</small>
        <label>Longueur du deuxième remorqueur (m)
          <input type="number" min={.001} max={10000} step="any" inputMode="decimal" value={length}
            onChange={event => setLength(event.target.value)}/>
        </label>
        <button type="button" className="sp-button sp-button--secondary" onClick={() => chooseVessel(missingLength, Number(length))}
          disabled={!catalog?.get(missingLength.id) || !(Number(length) >= .001 && Number(length) <= 10000)}>Ajouter {missingLength.name}</button>
      </> : tug && <>
        {onTrain && <button className="sp-button sp-button--secondary" type="button" onClick={onTrain}>
          {plan.secondTrain ? 'Modifier le train du deuxième remorqueur' : 'Créer le train du deuxième remorqueur'}
        </button>}
        {tug.kind === 'generic' ? <>
          <label>Nom du deuxième remorqueur
            <input maxLength={54} value={name ?? tug.name} onBlur={() => setName(undefined)}
              onChange={e => {
                const text = e.target.value;
                setName(text);
                if (text.trim()) onChange({ ...tug, name: text.trim() });
              }}/>
          </label>
          <small>Silhouette de remorqueur portuaire. Adaptez les dimensions indicatives au navire choisi.</small>
        </> : <>
          {current && (current.planPath !== tug.planPath || current.profilePath !== tug.profilePath) &&
            <button type="button" className="sp-button sp-button--secondary" onClick={() => onChange({ ...tug, ...current })}>
              Actualiser les dessins de {tug.name}
            </button>}
          {!hasDrawing && <small>Vue en plan schématique. Vérifiez la largeur indicative.</small>}
          {!tug.profilePath && plan.view && plan.view !== 'plan' && <small>Profil schématique pour {tug.name}.</small>}
        </>}
        <div className="tp-dock-pair" key={tug.id ?? tug.kind}>
          <Measure label="Longueur du deuxième remorqueur (m)" value={tug.lengthM} min={schematic ? tug.beamM : .001}
            change={lengthM => onChange({ ...tug, lengthM, beamM: schematic ? tug.beamM : fallbackBeam(lengthM) })}/>
          {schematic && <Measure label="Largeur du deuxième remorqueur (m)" value={tug.beamM}
            max={tug.lengthM} change={beamM => onChange({ ...tug, beamM })}/>}
        </div>
        {!plan.layout?.tugLengthM && <small className="tp-caution">Pour une échelle commune, indiquez la longueur du remorqueur principal dans « {plan.target?.kind !== 'towed' && plan.layout?.quay && !plan.layout.quay.hidden ? 'Quai' : 'Remorqué'} ».</small>}
        <label>Côté du deuxième remorqueur
          <select value={tug.side} onChange={event => onChange({ ...tug, side: event.target.value === 'port' ? 'port' : 'starboard' })}>
            <option value="port">Bâbord</option>
            <option value="starboard">Tribord</option>
          </select>
        </label>
        <label>Orientation du deuxième remorqueur
          <select value={tug.orientation ?? 0} onChange={e => onChange({ ...tug, orientation: e.target.value === '180' ? 180 : 0 })}>
            <option value={0}>Sens d’origine · 0°</option>
            <option value={180}>Sens retourné · 180°</option>
          </select>
        </label>
        <label>Décalage longitudinal · {tug.offset} %
          <input aria-label="Décalage du deuxième remorqueur" type="range" min={-100} max={100} value={tug.offset}
            onChange={e => onChange({ ...tug, offset: e.target.valueAsNumber })}/>
        </label>
        <small>En plan, le côté est relatif au {plan.target?.kind === 'towed' ? 'remorqué' : 'remorqueur principal'}.
          Le deuxième remorqueur est représenté séparément en profil.</small>
      </>}
    </fieldset>
  </details>;
}
