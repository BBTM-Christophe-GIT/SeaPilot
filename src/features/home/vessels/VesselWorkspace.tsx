import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, ArrowUpRight, Bell, Book, BookOpen, ClipboardCheck, Crosshair, FileText, FolderClosed, HeartPulse, LifeBuoy,
  MapPin, Minus, Plus, RotateCcw, Search, Ship, UserRound, Users, Warehouse, Wrench } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useVesselLsaObjects } from '../../lsa/useVesselLsaObjects';
import { isSeaPilotLocalPreview } from '../../preview/previewMode';
import { createShipScene } from '../../workPermits/shipScene';
import { loadPermitLocations } from '../../workPermits/workPermitQueries';
import { qhseLocationChoices } from '../../workPermits/qhseLocations';
import { useShipContextMenu } from '../../workPermits/useShipContextMenu';
import { shipLoader, type ShipHit } from '../../workPermits/vesselPlans';
import type { ManagerHomeItem, ManagerHomeViewer } from '../managerHomeData';
import { CrewMemberDetails, type HomeVessel } from './crew';
import type { CrewActions } from './crew/useCrewActions';
import { equipmentSection, type EquipmentSection } from './equipment/equipmentModel';
import { fetchWinchPositions } from './equipment/equipmentQueries';
import { EquipmentPanel } from './equipment/EquipmentPanel';
import { IncidentDetail } from './incidents/IncidentDetail';
import type { Incident } from './incidents/incidentQueries';
import { chartMarkers, markerHits, positionLabels, type Chart, type Marker } from './chartMarkers';
import { buildOnboardObjects } from './onboardObjects';
import { searchVessel } from './searchVessel';
import { ModuleFilters, type Filters } from './VesselCard';
import { illustration, layers, registerLink, registers, type Activity, type Layer, type OpenPermit, type Register } from './vesselActivity';

const icons = { pharmacy: Book, emergencyExercises: BookOpen, medicalLogbook: HeartPulse, procedures: FolderClosed,
  chemicals: Warehouse, certificates: FileText, lsa: LifeBuoy, crew: UserRound, winch: Wrench, machinery: Wrench };
const sections = { activity: 'Activité', crew: 'Équipage', resources: 'Registres et matériel' };
type Tab = keyof typeof sections;
function tabForFilters(keys: Layer[]): Tab {
  if (!keys.length) return 'activity';
  if (keys.every(key => key === 'crew')) return 'crew';
  return keys.every(key => key === 'machinery' || key === 'winch' || registers.some(reg => reg === key)) ? 'resources' : 'activity';
}
type Selection = { activity: string } | { group: string[] } | { person: number } | { section: EquipmentSection; name?: string };
interface Props {
  client: SupabaseClient;
  viewer: ManagerHomeViewer;
  crewActions: CrewActions;
  vessel: HomeVessel;
  items: ManagerHomeItem[];
  activity: Activity[];
  filters: Filters;
  incomplete: boolean;
  onChange: (report: Incident) => void;
  permits: OpenPermit[];
}

function registerUrl(layer: Register, vessel: HomeVessel) {
  return registerLink('/modules/' + layer + (layer === 'procedures' ? '' : '?vessel=' + vessel.id), vessel);
}

export default function VesselWorkspace({ client, viewer, vessel, activity, permits, items, filters, crewActions, incomplete, onChange }: Props) {
  const navigate = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const scroll = useRef<HTMLDivElement>(null);
  const [chart, setChart] = useState<Chart>();
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState('');
  const [lines, setLines] = useState<Map<number, string> | null>();
  const [revision, refresh] = useState(0);
  const [tab, setTab] = useState<Tab>(() => tabForFilters(filters.selected));
  const [selection, setSelection] = useState<Selection>();
  const [closed, setClosed] = useState(false);
  const [limit, setLimit] = useState(35);
  const [query, setQuery] = useState('');
  const [station] = useState(filters.available);
  const [permitSite, setPermitSite] = useState<number>();
  const permitId = vessel.demoRegisterIds?.workPermits ?? vessel.id;
  const canDeclare = station.includes('permits') && permitSite === permitId;
  const context = useShipContextMenu(canDeclare ? draft => {
    const preview = isSeaPilotLocalPreview(window.location.hostname, window.location.search) ? '&preview=1' : '';
    void navigate('/modules/workPermits?vessel=' + permitId + preview, { state: { shipDraft: { ...draft, vesselId: permitId } } });
  } : undefined, chart?.scene.hitTest, chart?.decks ?? []);
  const [localPart, locatePart] = useState<string>();
  const lsa = useVesselLsaObjects(vessel.id, vessel.name);
  const selected = selection && 'activity' in selection ? activity.find(item => item.id === selection.activity) : undefined;
  const alertMember = selected?.layer === 'crew' && vessel.crew.find(member => member.personId === selected.personId);
  const person = selection && 'person' in selection ? vessel.crew.find(member => member.personId === selection.person) : undefined;
  const equipment = selection && 'section' in selection ? selection : undefined;
  const visible = (layer: Layer) => station.includes(layer) && (!filters.selected.length || filters.selected.includes(layer));
  const modelNames = [...(chart?.modelNames.keys() || [])];
  const search = !selection && query.trim() ? searchVessel(query, activity, vessel.crew, station.filter(visible), modelNames) : null;
  const visibleRegisters = search?.books ?? registers.filter(visible);
  const mapped: Layer[] = search ? station.filter(visible) : person ? ['crew'] : filters.selected.length || selected ? filters.selected
    : tab === 'crew' ? ['crew'] : tab === 'resources' ? visibleRegisters : [];
  const grouped = selection && 'group' in selection ? selection.group : undefined;
  const rows = grouped ? activity.filter(item => grouped.includes(item.id)) : search?.results ?? activity;
  const markers = chart ? chartMarkers(chart, vessel, rows, mapped, level, selected?.id, lsa?.locations, lines ?? undefined, localPart)
    .filter(pin => {
      if (person) return pin.personId === person.personId;
      if (!search || pin.alert) return true;
      if (pin.personId) return search.people.some(member => member.personId === pin.personId);
      if (pin.equipment) return search.machinery.has(pin.label);
      return search.books.includes(pin.layer as Register);
    }) : [];

  function inspect(value?: Selection) {
    locatePart(value && 'section' in value ? value.name : undefined);
    setSelection(value);
    setClosed(false);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function changeDeck(key: string) {
    setLevel(key);
    chart?.scene.setLevel(key);
  }
  function focus(hit: ShipHit, close = false) {
    const deck = chart?.decks.find(d => '3d-' + d.key === hit.key);
    if (!deck || !chart) return;
    changeDeck(hit.height <= deck.cut ? deck.key : '');
    if (close) chart.scene.frameEquipment(hit);
    else chart.scene.framePoint(hit, Math.min(12, Math.max(4, (vessel.lengthOverall || 16) / 2)));
  }
  function showActivity(item: Activity) {
    inspect({ activity: item.id });
    const targets = chart && markerHits(chart, item, lsa?.locations, lines ?? undefined);
    if (targets?.length) focus(targets[0], item.layer === 'lsa');
    else changeDeck('');
  }
  function clickMarker(pin: Marker, element: HTMLElement) {
    if (pin.personId) {
      inspect({ person: pin.personId });
      focus(pin.hit);
      const member = vessel.crew.find(person => person.personId === pin.personId);
      if (member) crewActions.showMenu(element, member);
      return;
    }
    if (pin.related) {
      inspect({ group: pin.related });
      focus(pin.hit, pin.layer === 'lsa');
      return;
    }
    if (pin.alert) return showActivity(pin.alert);
    if (pin.equipment && (pin.layer === 'winch' || pin.layer === 'machinery')) {
      inspect({ section: pin.layer, name: pin.equipment });
      focus(pin.hit);
    } else navigate(registerUrl(pin.layer as Register, vessel));
  }
  const picked = useEffectEvent((hit: ShipHit) => {
    if (hit.name.startsWith('home/')) {
      const key = hit.name.slice(5);
      if (key.startsWith('person-') && visible('crew')) return inspect({ person: Number(key.slice(7)) });
      const layer = registers.find(value => value === key && visible(value));
      if (layer) navigate(registerUrl(layer, vessel));
      return;
    }
    if (visible('lsa') && hit.equipment && hit.equipment.id > 0) {
      navigate(registerUrl('lsa', vessel) + '&item=' + hit.equipment.id);
      return;
    }
    const section = equipmentSection(hit.name);
    if (section && visible(section)) inspect({ section, name: hit.name });
  });

  useEffect(() => {
    const load = shipLoader(vessel.name);
    if (!canvas.current) return;
    const node = canvas.current;
    let active = true;
    let scene: ReturnType<typeof createShipScene> | undefined;
    const pending = load ? load() : Promise.reject(new Error('Plan indisponible.'));
    void pending.then(model => {
      if (!active) return;
      const { ship, anchors, modelNames } = buildOnboardObjects(model, vessel, station);
      scene = createShipScene(node, { ...model, buildShip: () => ship }, hit => picked(hit), () => {}, positionLabels);
      setChart({ scene, anchors, modelNames, decks: model.levels });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; scene?.dispose(); };
  }, [station, vessel]);

  useEffect(() => {
    if (!station.includes('permits')) return;
    let active = true;
    // Office access to the fleet does not necessarily grant QHSE access to every vessel.
    void loadPermitLocations(client).then(locations => {
      if (active && qhseLocationChoices(locations).some(site => site.ids.includes(permitId))) setPermitSite(permitId);
    }).catch(() => { if (active) setPermitSite(undefined); });
    return () => { active = false; };
  }, [client, permitId, station]);

  useEffect(() => {
    if (!station.includes('winch')) return;
    let active = true;
    void fetchWinchPositions(client, vessel.id).then(result => { if (active) setLines(result); })
      .catch(() => { if (active) setLines(null); });
    return () => { active = false; };
  }, [client, station, vessel.id, revision]);

  useEffect(() => { chart?.scene.setEquipment(lsa?.items || [], false); }, [chart, lsa?.items]);
  useEffect(() => {
    chart?.scene.update(markers.map(pin => ({ ...pin.hit, id: pin.id, label: pin.label })), elements.current,
      selected?.layer === 'permits' || mapped.includes('permits')
        ? permits.filter(permit => selected ? selected.id === permit.id : !search || rows.some(item => item.id === permit.id))
          .flatMap(permit => permit.exclusion_zones || []) : [], []);
  });

  function changeFilters(next: Layer[]) {
    filters.onSelect(next);
    inspect();
    setTab(tabForFilters(next));
    changeDeck('');
  }
  const target = selected && chart ? markerHits(chart, selected, lsa?.locations, lines ?? undefined) : [];
  const visibleCrew = search?.people ?? (visible('crew') ? vessel.crew : []);
  const image = illustration(vessel.name);
  return <div className="hv-workspace">
    <ModuleFilters {...filters} available={station} onSelect={changeFilters} />
    <div className="hv-split">
      <section className="hv-scene" aria-label="Plan interactif du navire">
        {failed ? <div className="hv-offline">{image ? <img src={image} alt={vessel.name} /> : <Ship size={54} />}
          <span>Plan interactif indisponible. Les fiches restent accessibles.</span></div> :
          <canvas ref={canvas} aria-label={'Maquette 3D de ' + vessel.name} {...context.bindings()}
            tabIndex={canDeclare ? 0 : undefined} title={canDeclare ? 'Clic droit ou Maj + F10 pour déclarer un évènement ou des travaux' : undefined} />}
        {!chart && !failed && <p className="hv-wait" role="status">Chargement de la maquette…</p>}
        {chart && <div className="hv-tools">
          <select aria-label="Pont affiché" value={level} onChange={event => changeDeck(event.target.value)}>
            <option value="">Navire entier</option>
            {chart.decks.map(deck => <option value={deck.key} key={deck.key}>{deck.label}</option>)}
          </select>
          <button type="button" aria-label="Zoom avant" onClick={() => chart.scene.zoom(.78)}><Plus size={18} /></button>
          <button type="button" aria-label="Zoom arrière" onClick={() => chart.scene.zoom(1.28)}><Minus size={18} /></button>
          <button type="button" aria-label="Recentrer" onClick={() => changeDeck('')}><RotateCcw size={16} /></button>
        </div>}
        {markers.map((pin, index) => {
          const Icon = icons[pin.layer as keyof typeof icons] || MapPin;
          const compact = !pin.personId && (pin.alert ? !selected && index >= 4 :
            !localPart && (search ? index >= 4 : !filters.selected.length || pin.layer === 'machinery'));
          const half = compact ? 16 : Math.min(96, 23 + pin.label.length * 3.5 + (pin.related ? 13 : 0));
          return <div className={'hv-marker layer-' + pin.layer + (pin.alert ? ' is-' + pin.alert.tone : '')}
            key={pin.id} data-half={half} ref={node => { if (node) elements.current.set(pin.id, node); else elements.current.delete(pin.id); }}>
            <button type="button" title={pin.label} aria-label={pin.label} className={compact ? 'is-icon' : ''} {...context.bindings(pin.hit)}
              style={{ width: half * 2 }} onClick={event => clickMarker(pin, event.currentTarget)}>
              <Icon size={16} />{!compact && <span>{pin.label}</span>}{!compact && pin.related && <b>×{pin.related.length}</b>}
            </button>
          </div>;
        })}
        {context.menu}
        {chart && <small className="hv-caption">Postes et mobilier indicatifs</small>}
      </section>
      <aside className="hv-panel" aria-label="Détail du navire">
        {selection ? <button className="hv-text hv-back" type="button" onClick={() => { inspect(); changeDeck(''); }}><ArrowLeft size={16} />Retour au navire</button>
          : <div>
            <label className="hv-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Rechercher sur le navire" placeholder="Rechercher par mot-clé" value={query}
                onChange={event => { setQuery(event.target.value); setLimit(35); if (scroll.current) scroll.current.scrollTop = 0; }} />
            </label>
            {search ? <div className="hv-result" role="status">{search.total} résultat{search.total > 1 ? 's' : ''}</div>
              : <div className="hv-tabs" role="group" aria-label="Vue du navire">
            {(Object.keys(sections) as Tab[]).map(key => <button key={key} type="button" aria-pressed={tab === key}
              onClick={() => { setTab(key); setLimit(35); if (scroll.current) scroll.current.scrollTop = 0; }}>{sections[key]}</button>)}
            </div>}
          </div>}
        <div className="hv-list" ref={scroll}>
          {closed && <p role="status">Déclaration soldée. L’historique reste disponible dans Évènements QHSE.</p>}
          {person && <CrewMemberDetails member={person} {...viewer} items={items} onOpen={crewActions.open} />}
          {equipment && <EquipmentPanel client={client} vesselId={vessel.id} section={equipment.section} onLocate={part => {
            locatePart(part);
            const deck = chart?.modelNames.get(part);
            const hit = deck && chart?.scene.locate({ deck, part });
            if (hit) focus(hit);
          }}
            pickedName={equipment.name} modelNames={modelNames} onChangeWinch={() => refresh(value => value + 1)} />}
          {selected && <>
            {target.length > 0 ? <div className="hv-locate">{target.map((hit, index) =>
              <button type="button" className="hv-text" key={index} onClick={() => focus(hit, selected.layer === 'lsa')}>
                <Crosshair size={16} />{hit.name.startsWith('home/') ? layers[selected.layer] : hit.name || 'Localiser'}
              </button>)}</div> : <small>Aucun repère identifié sur la maquette.</small>}
            {selected.incident ? <IncidentDetail client={client} roles={viewer.roles} incident={selected.incident} onChange={event => {
              onChange(event);
              if (event.treatment_status === 'closed') { setClosed(true); changeDeck(''); }
            }} /> : <div className="hv-details"><small>{layers[selected.layer]}</small><h3>{selected.title}</h3>
              <p>{selected.detail}</p>{alertMember && selected.crewAction
                ? <button type="button" className="sp-button sp-button--primary" onClick={() => crewActions.open(alertMember,
                    selected.crewAction!, selected.to)}>Ouvrir la fiche</button>
                : <Link className="sp-button sp-button--primary" to={selected.to}>Ouvrir la fiche <ArrowUpRight size={16} /></Link>}</div>}
          </>}
          {(grouped || (!selection && (search || tab === 'activity'))) && <>
            {incomplete && <p role="status">Certaines alertes sont indisponibles ou en cours de chargement.</p>}
            {(lines === null || (lsa && !lsa.items)) && <p role="status">Certains emplacements sont indisponibles.</p>}
            {!search && !grouped && visible('permits') && <Link className="hv-text" to={registerLink('/modules/workPermits?vessel=' + vessel.id, vessel)}>Permis et déclarations QHSE <ArrowUpRight size={15} /></Link>}
            {!search && !activity.length && !incomplete && <p>Aucune alerte ni permis pour cette sélection.</p>}
            {rows.slice(0, limit).map(item => <button type="button" key={item.id} className={'hv-row is-' + item.tone} onClick={() => showActivity(item)}>
              {item.layer === 'permits' ? <ClipboardCheck size={17} /> : <Bell size={16} />}
              <span><strong>{item.title}</strong><small>{layers[item.layer]} · {item.detail}</small></span>
              {!!(chart && markerHits(chart, item, lsa?.locations, lines ?? undefined).length) && <MapPin size={15} />}
            </button>)}
            {rows.length > limit && <button className="hv-text" type="button" onClick={() => setLimit(limit + 35)}>Afficher plus ({rows.length - limit})</button>}
          </>}
          {!selection && (search || tab === 'crew') && <>
            {!search && !visibleCrew.length && <p>Aucun marin visible pour cette sélection.</p>}
            {visibleCrew.map(member => <button type="button" className="hv-row" key={member.personId} onClick={event => {
              crewActions.showMenu(event.currentTarget, member);
              inspect({ person: member.personId });
              const anchor = chart?.anchors.get('person-' + member.personId);
              if (anchor) focus(anchor);
            }}><Users size={17} /><span><strong>{member.name}</strong><small>{member.functionLabel}</small></span></button>)}
          </>}
          {!selection && (search || tab === 'resources') && <>
            {search ? [...search.machinery].map(([label, name]) =>
              <button className="hv-row" type="button" key={name} onClick={() => {
                inspect({ section: equipmentSection(name)!, name });
                const deck = chart?.modelNames.get(name);
                const hit = deck && chart?.scene.locate({ deck, part: name });
                if (hit) focus(hit);
              }}><Wrench size={17} />{label}</button>) : (['machinery','winch'] as const).filter(visible).map(section =>
              <button className="hv-row" type="button" key={section} onClick={() => inspect({ section })}><Wrench size={17} />{layers[section]}</button>)}
            {visibleRegisters.map(layer => {
              const Icon = icons[layer];
              const hit = chart?.anchors.get(layer);
              return <div key={layer} className="hv-resource">
                <Link className={'hv-row layer-' + layer} to={registerUrl(layer, vessel)}><Icon size={17} />{layers[layer]}</Link>
                {hit && <button type="button" aria-label={'Localiser · ' + layers[layer]} onClick={() => focus(hit, true)}><Crosshair size={17} /></button>}
              </div>;
            })}
            {!search && !visibleRegisters.length && !visible('machinery') && !visible('winch') && <p>Aucun registre pour cette sélection.</p>}
          </>}
        </div>
      </aside>
    </div>
  </div>;
}
