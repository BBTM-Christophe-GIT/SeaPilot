import { lazy, Suspense, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { VesselPlan } from '../workPermits/VesselPlan';
import { shipLoader } from '../workPermits/vesselPlans';
import type { LiftingVessel } from '../lifting/liftingModel';
import type { LsaCatalog, LsaItem } from './lsaModel';
import type { PlanEntry } from './lsaCabinets';
import { rozelExtinguishers } from '../workPermits/models/rozelSafety';
import { itemModel, lsaObjects } from './lsaEquipment';
import { lsaModels, modelKeys, type LsaModel } from './lsaModels';
import type { LsaLocation } from './lsaLocations';

const Viewer = lazy(() => import('./LsaObjectViewer'));

interface Props {
  vessels: LiftingVessel[];
  vessel?: LiftingVessel;
  catalog: LsaCatalog;
  items: PlanEntry[];
  locations: Map<number, LsaLocation>;
  item?: LsaItem;
  onClose: () => void;
  onVessel: (id: number) => void;
  onPlan?: (index: number) => void;
}

export function LsaGallery({ vessels, vessel, items, locations, catalog, item, onClose, onPlan, onVessel }: Props) {
  const [ships, setShips] = useState(false);
  const [index, setIndex] = useState(0);
  const slots = item && locations.get(item.id)?.extinguisherSlots;
  const models: LsaModel[] = !item ? modelKeys : slots ? slots.map(slot => itemModel(item, catalog, slot)) : [itemModel(item, catalog)];
  const kind = models[index] ?? models[0];
  const choices = vessels.filter(v => shipLoader(v.name));
  const objects = useMemo(() => lsaObjects(items, locations, catalog), [items, locations, catalog]);
  const step = (direction: number) => setIndex(i => (i + direction + models.length) % models.length);
  return <AppDialog size="xl" title={item ? item.document_title || item.title : 'Modèles 3D'} onClose={onClose}
    footer={<>
      <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
      {onPlan && item && <button type="button" className="primary-button" onClick={() => onPlan(index)}>
        {locations.has(item.id) ? 'Voir sur le navire' : 'Placer sur le navire'}
      </button>}
    </>}>
    <div className="lsa-plan">
      {!item && <div className="lsa-plan-actions">
        <button type="button" className={ships ? 'secondary-button' : 'primary-button'} aria-pressed={!ships} onClick={() => setShips(false)}>Équipements</button>
        {!!choices.length && <button type="button" className={ships ? 'primary-button' : 'secondary-button'} aria-pressed={ships} onClick={() => {
          if (!choices.some(v => v.id === vessel?.id)) onVessel(choices[0].id);
          setShips(true);
        }}>Navires</button>}
      </div>}
      {ships ? <>
        <label>Maquette du navire
          <select value={vessel?.id} onChange={event => onVessel(Number(event.target.value))}>
            {choices.map(v => <option value={v.id} key={v.id}>{v.name}</option>)}
          </select>
        </label>
        {vessel && <VesselPlan key={vessel.id} name={vessel.name} equipment={objects} pins={[]} zones={[]} identify />}
      </> : <>
        {models.length > 1 ? <div className="lsa-model-picker">
          <button type="button" aria-label="Modèle précédent" className="secondary-button" onClick={() => step(-1)}><ChevronLeft size={18}/></button>
          <select aria-label="Modèle de matériel" value={index} onChange={event => setIndex(Number(event.target.value))}>
            {models.map((key,i) => <option key={i} value={i}>
              {i+1} / {models.length} · {slots ? rozelExtinguishers[slots[i]].name : lsaModels[key]}
            </option>)}
          </select>
          <button type="button" aria-label="Modèle suivant" className="secondary-button" onClick={() => step(1)}><ChevronRight size={18}/></button>
        </div> : <strong>{lsaModels[kind]}</strong>}
        {models.length > 1 && <strong className="lsa-model-name" aria-live="polite">{lsaModels[kind]}</strong>}
        <Suspense fallback={<p role="status">Chargement du modèle…</p>}><Viewer kind={kind} /></Suspense>
        <small>Faites glisser ou utilisez les flèches gauche et droite pour pivoter. Les couleurs et les proportions sont indicatives.</small>
        {item && <div className="lsa-plan-caption">{item.vessel_name} · Fiche #{item.id}
          {item.model && <p>{item.brand} {item.model}</p>}
          {kind === 'unknown' && <p>La désignation ne permet pas de reconnaître le matériel. Seul un repère générique est disponible.</p>}
        </div>}
      </>}
    </div>
  </AppDialog>;
}
