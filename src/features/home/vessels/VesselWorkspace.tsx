import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, ArrowUpRight, Bell, Book, BookOpen, ClipboardCheck, Crosshair, FileText, FolderClosed, Fuel, HeartPulse, LifeBuoy,
  MapPin, Minus, Plus, RotateCcw, Search, Ship, UserRound, Users, Warehouse, Wrench } from 'lucide-react';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useVesselLsaObjects } from '../../lsa/useVesselLsaObjects';
import { createShipScene } from '../../workPermits/shipScene';
import { loadPermitLocations } from '../../workPermits/workPermitQueries';
import { qhseLocationChoices } from '../../workPermits/qhseLocations';
import { useShipContextMenu } from '../../workPermits/useShipContextMenu';
import { shipLoader, type ShipHit, type ShipModel } from '../../workPermits/vesselPlans';
import type { ManagerHomeItem, ManagerHomeViewer } from '../managerHomeData';
import { CrewMemberDetails, type HomeVessel } from './crew';
import type { CrewActions } from './crew/useCrewActions';
import type { VesselFuel } from './fuel/useVesselFuel';
import { buildTankLevels, tankPart } from './fuel/tankLocations';
import { FuelButton } from './FuelButton';
import { VesselWeather } from './weather/VesselWeather';
import { BmsButtons, BmsPanel } from './weather/Bms';
import { equipmentLabel, equipmentSection, type EquipmentData, type EquipmentSection } from './equipment/equipmentModel';
import { fetchEquipment, fetchWinchPositions } from './equipment/equipmentQueries';
import { EquipmentPanel } from './equipment/EquipmentPanel';
import { EquipmentTree } from './equipment/EquipmentTree';
import { VesselPlansButton } from './plans/VesselPlansButton';
import { partElement, planElements, type PlanElement } from './plans/planElements';
import { useSfiCatalogue } from './equipment/useSfiCatalogue';
import { IncidentDetail } from './incidents/IncidentDetail';
import { useVesselDraft } from './incidents/useVesselDraft';
import type { Incident } from './incidents/incidentQueries';
import { chartMarkers, markerHits, positionLabels, type Chart, type Marker } from './chartMarkers';
import { buildOnboardObjects } from './onboardObjects';
import { searchVessel } from './searchVessel';
import { ActivityCategories, ResourceRow, activityCategory, categoryLabels, groupActivities, type Category, type ResourceFilter } from './ActivityCategories';
import { ModuleFilters, type Filters } from './VesselCard';
import { illustration, layers, registerLink, registers, tankActivities, type Activity, type Layer, type OpenPermit, type Register } from './vesselActivity';

const VesselDeclaration = lazy(() => import('./incidents/VesselDeclaration'));
const OnboardExercises = lazy(() => import('./crew/OnboardExercises'));
const OnboardFuel = lazy(() => import('./fuel/OnboardFuel'));
const VesselPlansPanel = lazy(() => import('./plans/VesselPlansDialog').then(module => ({ default: module.VesselPlansPanel })));
const fillPercent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const icons = { tanks: Fuel, pharmacy: Book, emergencyExercises: BookOpen, medicalLogbook: HeartPulse, procedures: FolderClosed,
  chemicals: Warehouse, certificates: FileText, lsa: LifeBuoy, crew: UserRound, winch: Wrench, machinery: Wrench };
const sections = { activity: 'Activité', crew: 'Équipage', resources: 'Registres', equipment: 'Équipements', plans: 'Plans' };
type Tab = keyof typeof sections;
function tabForFilters(keys: Layer[]): Tab {
  if (!keys.length) return 'activity';
  if (keys.every(key => key === 'crew')) return 'crew';
  if (keys.every(key => key === 'machinery')) return 'equipment';
  return keys.every(key => key === 'machinery' || key === 'winch' || registers.some(reg => reg === key)) ? 'resources' : 'activity';
}
type Selection = { activity: string } | { group: string[] } | { person: number } | { section: EquipmentSection; name?: string }
  | { fuel: true; tankKey?: string } | { bms: string } | { part: PlanElement };
interface Props {
  client: SupabaseClient;
  viewer: ManagerHomeViewer;
  crewActions: CrewActions;
  vessel: HomeVessel;
  items: ManagerHomeItem[];
  activity: Activity[];
  initialExercise?: string;
  initialBms?: string;
  fuel?: VesselFuel;
  initialFuel?: boolean;
  filters: Filters;
  incomplete: boolean;
  onChange: (report: Incident) => void;
  permits: OpenPermit[];
}

function registerUrl(layer: Register, vessel: HomeVessel) {
  return registerLink('/modules/' + layer + (layer === 'procedures' ? '' : '?vessel=' + vessel.id), vessel);
}

export default function VesselWorkspace({ client, viewer, vessel, activity, initialExercise, initialBms, fuel, initialFuel,
  permits, items, filters, crewActions, incomplete, onChange }: Props) {
  const navigate = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const scroll = useRef<HTMLDivElement>(null);
  // Keep the camera and WebGL context across midnight unless the actual model changes.
  const modelKey = JSON.stringify([vessel.name, vessel.crew.map(member => [member.personId, member.functionLabel, member.station])]);
  const [loaded, setChart] = useState<Chart & { modelKey: string }>();
  const chart = loaded?.modelKey === modelKey ? loaded : undefined;
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState('');
  const [lines, setLines] = useState<Map<number, string> | null>();
  const [revision, refresh] = useState(0);
  const [tab, setTab] = useState<Tab>(() => tabForFilters(filters.selected));
  const [requested, setSelection] = useState<Selection | undefined>(() => initialFuel ? { fuel: true }
    : initialExercise ? { activity: initialExercise } : initialBms ? { bms: initialBms } : undefined);
  const [closed, setClosed] = useState(false);
  const [limit, setLimit] = useState(35);
  const [expanded, setExpanded] = useState<Category | null>();
  const [resourceFilter, setResourceFilter] = useState<ResourceFilter>();
  const [folded, setFolded] = useState<string[]>([]);
  const [returnTo, setReturnTo] = useState<string>();
  const [query, setQuery] = useState('');
  const [station] = useState(filters.available);
  const showPlans = station.includes('machinery') && !vessel.demoRegisterIds;
  const [permitSite, setPermitSite] = useState<ReturnType<typeof qhseLocationChoices>[number]>();
  const [notice, setNotice] = useState('');
  const permitId = vessel.demoRegisterIds?.workPermits ?? vessel.id;
  const site = station.includes('permits') && permitSite?.ids.includes(permitId) ? permitSite : undefined;
  const editor = useVesselDraft(chart?.decks ?? [], level, changeDeck);
  const draft = site && editor.draft;
  const canDeclare = !!site && !draft;
  const context = useShipContextMenu(canDeclare ? draft => {
    setNotice('');
    editor.reset(draft);
  } : undefined, chart?.scene.hitTest, chart?.decks ?? []);
  const [localPart, locatePart] = useState<string>();
  const lsa = useVesselLsaObjects(vessel.id, vessel.name);
  const selected = requested && 'activity' in requested ? activity.find(item => item.id === requested.activity) : undefined;
  const person = requested && 'person' in requested ? vessel.crew.find(member => member.personId === requested.person) : undefined;
  // Return to the list when the watch or the exercise year changes.
  const selection = requested && (('activity' in requested && !selected && !closed)
    || ('person' in requested && !person)
    || ('fuel' in requested && !fuel)
    || ('group' in requested && !activity.some(item => requested.group.includes(item.id)))) ? undefined : requested;
  const alertMember = selected?.personId ? vessel.crew.find(member => member.personId === selected.personId) : undefined;
  const showFuel = selection && 'fuel' in selection;
  const bmsZone = selection && 'bms' in selection ? selection.bms : undefined;
  const tankKey = showFuel ? selection.tankKey : undefined;
  const tanks = fuel?.tanks ?? [];
  const tankRows = tankActivities(vessel, tanks);
  const currentTank = tankRows.find(item => item.tank?.row.key === tankKey);
  const tankMode = !!(showFuel || filters.selected.includes('tanks'));
  const tankDeck = tankMode && tanks.map(row => tankPart(vessel.name, row)?.deck).find(Boolean);
  const equipment = selection && 'section' in selection ? selection : undefined;
  const visible = (layer: Layer) => station.includes(layer) && (!filters.selected.length || filters.selected.includes(layer));
  const modelNames = [...(chart?.modelNames.keys() || [])];
  // Use one vessel-scoped index for all keystrokes, fetched only on demand.
  const [inventory, setInventory] = useState<{ vesselId: number; client: SupabaseClient; data: EquipmentData | null }>();
  const machinery = inventory?.vesselId === vessel.id && inventory.client === client ? inventory.data : undefined;
  const searchEquipment = !selection && !!query.trim() && visible('machinery');
  const showTree = tab === 'equipment' && visible('machinery');
  const needInventory = searchEquipment || (!selection && !query.trim() && showTree);
  const loadInventory = needInventory && machinery === undefined;
  const sfiLabels = useSfiCatalogue(searchEquipment)?.labels;
  useEffect(() => {
    if (!loadInventory) return;
    let active = true;
    void fetchEquipment(client, vessel.id, 'machinery')
      .then(data => { if (active) setInventory({ vesselId: vessel.id, client, data }); })
      .catch(() => { if (active) setInventory({ vesselId: vessel.id, client, data: null }); });
    return () => { active = false; };
  }, [client, vessel.id, loadInventory]);
  const search = !selection && query.trim() ? searchVessel(query, [...activity.filter(item => !item.tank), ...tankRows],
    vessel.crew, station.filter(visible), modelNames, machinery ?? undefined, sfiLabels) : null;
  const visibleRegisters = search?.books ?? registers.filter(visible);
  const mapped: Layer[] = search ? station.filter(visible) : person ? ['crew'] : filters.selected.length || selected ? filters.selected
    : tab === 'crew' ? ['crew'] : showTree ? ['machinery'] : tab === 'resources' ? visibleRegisters : [];
  const grouped = selection && 'group' in selection ? selection.group : undefined;
  const rows = grouped ? activity.filter(item => grouped.includes(item.id)) : search?.results ?? activity;
  const markers = draft ? (editor.marker ? [editor.marker] : []) : chart && showFuel
    ? chartMarkers(chart, vessel, tankRows.filter(item => currentTank || item.tone !== 'info'), ['tanks'], level, currentTank?.id)
    : chart ? chartMarkers(chart, vessel, rows, mapped, level, selected?.id, lsa?.locations, lines ?? undefined, localPart)
    .filter(pin => {
      // The plates already identify each unselected tank on a cutaway.
      if (level && !search && pin.alert?.tank && pin.alert.tone === 'info') return false;
      if (person) return pin.personId === person.personId;
      if (!search || pin.alert) return true;
      if (pin.personId) return search.people.some(member => member.personId === pin.personId);
      if (pin.equipment) return search.machinery.has(pin.label);
      return search.books.includes(pin.layer as Register);
    }) : [];

  function inspect(value?: Selection) {
    setNotice('');
    locatePart(value && 'section' in value ? value.name : undefined);
    setSelection(value);
    setClosed(false);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function openEquipment(section: EquipmentSection, name: string) {
    const part = modelNames.find(part => equipmentLabel(part) === name) ?? name;
    inspect({ section, name: part });
    const deck = chart?.modelNames.get(part);
    const hit = deck && chart?.scene.locate({ deck, part });
    if (hit) focus(hit);
  }
  function closeDraft() {
    editor.reset();
    canvas.current?.focus({ preventScroll: true });
  }
  function saved(message: string, event?: Incident) {
    closeDraft();
    if (event) onChange({ ...event, vessel_id: vessel.id });
    inspect(event ? { activity: event.id } : undefined);
    setTab('activity');
    setQuery('');
    setNotice(message);
  }
  function changeDeck(key: string) {
    setLevel(key);
    chart?.scene.setLevel(key, !!key && !!fuel?.tanks?.length);
    if (key && tankMode) chart?.scene.view(true);
  }
  const showTankDeck = useEffectEvent((deck: string) => changeDeck(deck));
  const tankFocus = currentTank?.tank && tankPart(vessel.name, currentTank.tank.row);
  const targetDeck = tankKey ? tankFocus?.deck : showFuel || filters.selected.length === 1 ? tankDeck : undefined;
  useEffect(() => {
    if (chart && targetDeck) showTankDeck(targetDeck);
  }, [chart, targetDeck, tankKey]);
  function focus(hit: ShipHit, close = false) {
    const deck = chart?.decks.find(d => '3d-' + d.key === hit.key);
    if (!deck || !chart) return;
    changeDeck(hit.height <= deck.cut ? deck.key : '');
    if (close) chart.scene.frameEquipment(hit);
    else chart.scene.framePoint(hit, Math.min(12, Math.max(4, (vessel.lengthOverall || 16) / 2)));
  }
  function showActivity(item: Activity) {
    if (item.tank) return inspect({ fuel: true, tankKey: item.tank.row.key });
    inspect({ activity: item.id });
    if (item.layer === 'emergencyExercises') return;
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
    if (draft) return editor.pick(hit);
    const matches = tanks.filter(tank => tankPart(vessel.name, tank)?.part === hit.name);
    if (matches.length === 1) return inspect({ fuel: true, tankKey: matches[0].key });
    if (showFuel) return;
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
    else if (showPlans && !section && !hit.equipment && !matches.length && chart) {
      const part = partElement(hit, chart.modelParts, chart.decks);
      if (part) inspect({ part });
    }
  });

  const onboard = useEffectEvent((model: ShipModel) => ({ ...buildOnboardObjects(model, vessel, station), level }));
  useEffect(() => {
    const load = shipLoader(vessel.name);
    if (!canvas.current) return;
    const node = canvas.current;
    let active = true;
    let scene: ReturnType<typeof createShipScene> | undefined;
    const pending = load ? load() : Promise.reject(new Error('Plan indisponible.'));
    void pending.then(model => {
      if (!active) return;
      const { ship, anchors, modelNames, modelParts, level } = onboard(model);
      scene = createShipScene(node, { ...model, buildShip: () => ship }, hit => picked(hit), () => {}, positionLabels);
      if (level) scene.setLevel(level);
      setChart({ modelKey, scene, anchors, modelNames, modelParts, decks: model.levels });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; scene?.dispose(); };
  }, [modelKey, vessel.name]);

  useEffect(() => {
    if (!station.includes('permits')) return;
    let active = true;
    // Office access to the fleet does not necessarily grant QHSE access to every vessel.
    void loadPermitLocations(client).then(locations => {
      if (active) setPermitSite(qhseLocationChoices(locations).find(site => site.ids.includes(permitId)));
    }).catch(() => { if (active) setPermitSite(undefined); });
    return () => { active = false; };
  }, [client, permitId, station, vessel]);

  useEffect(() => {
    if (!station.includes('winch')) return;
    let active = true;
    void fetchWinchPositions(client, vessel.id).then(result => { if (active) setLines(result); })
      .catch(() => { if (active) setLines(null); });
    return () => { active = false; };
  }, [client, station, vessel.id, revision]);

  useEffect(() => { chart?.scene.setEquipment(lsa?.items || [], false); }, [chart, lsa?.items]);
  const displayTanks = level && !draft ? fuel?.tanks : undefined;
  useEffect(() => {
    chart?.scene.setTankLevels(displayTanks?.length ? buildTankLevels(vessel.name, displayTanks) : undefined, tankMode);
  }, [chart, displayTanks, vessel.name, tankMode]);
  useEffect(() => {
    chart?.scene.update(markers.map(pin => ({ ...pin.hit, id: pin.id, label: pin.label })), elements.current,
      draft ? editor.plan.zones : selected?.layer === 'permits' || mapped.includes('permits')
        ? permits.filter(permit => selected ? selected.id === permit.id : !search || rows.some(item => item.id === permit.id))
          .flatMap(permit => permit.exclusion_zones || []) : [], editor.points ?? []);
  });

  function changeFilters(next: Layer[]) {
    filters.onSelect(next);
    inspect();
    setExpanded(undefined);
    setResourceFilter(undefined);
    setReturnTo(undefined);
    setLimit(35);
    setTab(tabForFilters(next));
    changeDeck('');
  }
  const target = selected && chart ? markerHits(chart, selected, lsa?.locations, lines ?? undefined) : [];
  const visibleCrew = search?.people ?? (visible('crew') ? vessel.crew : []);
  const image = illustration(vessel.name);
  const categories = groupActivities(search?.results ?? activity);
  function renderRows(list: Activity[], categoryVisible = false) {
    return <>
      {list.slice(0, limit).map(item => <button type="button" key={item.id} className={'hv-row is-' + item.tone} onClick={() => showActivity(item)}>
        {item.layer === 'permits' ? <ClipboardCheck size={17} /> : item.tank && item.tone === 'info' ? <Fuel size={17} /> : <Bell size={16} />}
        <span><strong>{item.title}</strong><small>{categoryVisible && categoryLabels[activityCategory(item)] + ' · '}{item.detail}</small></span>
        {!!(chart && markerHits(chart, item, lsa?.locations, lines ?? undefined).length) && <MapPin size={15} />}
      </button>)}
      {list.length > limit && <button className="hv-text" type="button" onClick={() => setLimit(limit + 35)}>Afficher plus ({list.length - limit})</button>}
    </>;
  }
  function resourceProps(category: Category) {
    return { category, group: categories.get(category), renderRows, filter: search ? undefined : resourceFilter,
      onFilter: (filter?: ResourceFilter) => {
        if (search) { setQuery(''); setTab('resources'); }
        setResourceFilter(filter);
        setLimit(35);
      } };
  }
  return <div className="hv-workspace" onKeyDown={event => {
    if (event.key === 'Escape' && draft) {
      event.stopPropagation();
      if (!editor.busy) closeDraft();
    }
  }}>
    {draft ? <div className="hv-filter hv-placement"><MapPin size={16} />
      {editor.points ? 'Cliquez sur le pont pour placer les sommets de la zone.'
        : draft.hit ? 'Cliquez sur la maquette pour déplacer le repère.' : 'Cliquez sur la maquette pour préciser le lieu.'}
    </div> : <div className="hv-actions">
      <ModuleFilters {...filters} available={station} onSelect={changeFilters} />
      <BmsButtons name={vessel.name} selected={bmsZone} onOpen={bms => inspect({ bms })} />
      {fuel && <FuelButton vessel={vessel} fuel={fuel} disabled={showFuel} onClick={() => inspect({ fuel: true })} />}
    </div>}
    <div className="hv-split">
      <section className="hv-scene" aria-label="Plan interactif du navire" data-placing={!!draft} data-levels={!!displayTanks?.length}>
        <VesselWeather />
        {failed ? <div className="hv-offline">{image ? <img src={image} alt={vessel.name} /> : <Ship size={54} />}
          <span>Plan interactif indisponible. Les fiches restent accessibles.</span></div> :
          <canvas key={modelKey} ref={canvas} aria-label={'Maquette 3D de ' + vessel.name} {...context.bindings()}
            tabIndex={site ? 0 : undefined} title={canDeclare ? 'Clic droit ou Maj + F10 pour déclarer un évènement ou des travaux' : undefined} />}
        {!chart && !failed && <p className="hv-wait" role="status">Chargement de la maquette…</p>}
        {chart && <div className="hv-tools">
          <select aria-label="Pont affiché" value={level} disabled={editor.plan.drawing} onChange={event => changeDeck(event.target.value)}>
            <option value="">Navire entier</option>
            {chart.decks.map(deck => <option value={deck.key} key={deck.key}>{deck.label}</option>)}
          </select>
          <button type="button" aria-label="Zoom avant" onClick={() => chart.scene.zoom(.78)}><Plus size={18} /></button>
          <button type="button" aria-label="Zoom arrière" onClick={() => chart.scene.zoom(1.28)}><Minus size={18} /></button>
          <button type="button" aria-label="Recentrer" disabled={editor.plan.drawing} onClick={() => changeDeck('')}><RotateCcw size={16} /></button>
        </div>}
        {markers.map((pin, index) => {
          const Icon = icons[pin.layer as keyof typeof icons] || MapPin;
          const compact = !draft && !pin.personId && (pin.alert ? !selected && index >= 4 :
            !localPart && (search ? index >= 4 : !filters.selected.length || pin.layer === 'machinery'));
          const exercise = pin.personId && rows.find(row => row.layer === 'emergencyExercises' && row.personId === pin.personId);
          const tank = pin.alert?.tank?.row;
          const fill = tank && !pin.related && tank.liters !== null && tank.capacityLiters
            ? fillPercent.format(tank.liters / tank.capacityLiters) : undefined;
          const label = fill ? pin.label + ' · ' + fill : pin.label;
          const half = compact ? 16 : Math.min(fill ? 125 : 96, 23 + label.length * 3.5 + (pin.related ? 13 : 0)) + (exercise ? 15 : 0);
          return <div className={'hv-marker layer-' + pin.layer + (pin.alert ? ' is-' + pin.alert.tone : '')}
            key={pin.id} data-half={half} ref={node => { if (node) elements.current.set(pin.id, node); else elements.current.delete(pin.id); }}>
            <div className="hv-pin" style={{ width: half * 2 }}>
              <button type="button" disabled={!!draft} title={label} aria-label={label} className={compact ? 'is-icon' : ''} {...context.bindings(pin.hit)}
                onClick={event => clickMarker(pin, event.currentTarget)}>
                <Icon size={16} />{!compact && <span>{pin.label}</span>}{!compact && fill && <b>{fill}</b>}{!compact && pin.related && <b>×{pin.related.length}</b>}
              </button>
              {exercise && <button type="button" className={'hv-count is-' + exercise.tone} title={exercise.title}
                aria-label={'Alerte d’exercices de ' + pin.label} onClick={() => showActivity(exercise)}><Bell size={15} /></button>}
            </div>
          </div>;
        })}
        {context.menu}
        {chart && <small className="hv-caption">Postes et mobilier indicatifs</small>}
      </section>
      <aside className="hv-panel" aria-label="Détail du navire">
        {draft && site ? <Suspense fallback={<p role="status">Ouverture du formulaire…</p>}>
          <VesselDeclaration client={client} site={site} kind={draft.kind} plan={editor.plan} busy={editor.busy}
            setBusy={editor.setBusy} onCancel={closeDraft} onSaved={saved} />
        </Suspense> : <>
        {selection ? <button className="hv-text hv-back" type="button" autoFocus={!!equipment} onClick={event => {
          if (bmsZone) {
            const toolbar = event.currentTarget.closest('.hv-workspace')?.querySelector('.hv-actions');
            (toolbar?.querySelector<HTMLButtonElement>('.hv-bms[aria-pressed=true]') ?? toolbar?.querySelector('button'))?.focus();
          } else changeDeck('');
          inspect();
        }}><ArrowLeft size={16} />Retour au navire</button>
          : <div>
            <label className="hv-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label="Rechercher sur le navire" placeholder="Rechercher par mot-clé" value={query}
                onChange={event => { setQuery(event.target.value); setReturnTo(undefined); setLimit(35); if (scroll.current) scroll.current.scrollTop = 0; }} />
            </label>
            {search ? <div className="hv-result" role="status">{search.total} résultat{search.total > 1 ? 's' : ''}</div>
              : <div className="hv-tabs" role="group" aria-label="Vue du navire">
            {(Object.keys(sections) as Tab[]).filter(key => (key !== 'plans' || showPlans)
              && (key !== 'equipment' || visible('machinery'))).map(key =>
              <button key={key} type="button" aria-pressed={tab === key}
                onClick={() => { setTab(key); setReturnTo(undefined); setLimit(35); if (scroll.current) scroll.current.scrollTop = 0; }}>{sections[key]}</button>)}
            </div>}
          </div>}
        <div className="hv-list" ref={scroll}>
          {!selection && !search && showPlans && tab === 'plans' && <Suspense fallback={<p role="status">Lecture des plans…</p>}>
            <VesselPlansPanel client={client} vesselId={vessel.id} vesselName={vessel.name}
              elements={planElements(vessel.name, chart?.modelParts ?? new Map(), chart?.decks ?? [], tanks, lsa?.items ?? [])
                .filter(item => item.section !== 'winch' || station.includes('winch'))} />
          </Suspense>}
          {selection && 'part' in selection && <div className="hv-details">
            <small>Élément de la maquette</small>
            <h3>{selection.part.element_name}</h3>
            <VesselPlansButton client={client} vesselId={vessel.id} element={selection.part} />
          </div>}
          {bmsZone && <BmsPanel id={bmsZone} vesselName={vessel.name} />}
          {showFuel && fuel && <Suspense fallback={<p role="status">Lecture des soutes…</p>}>
            <OnboardFuel client={client} vessel={vessel} fuel={fuel} tankKey={tankKey} showPlans={showPlans}
              selectTank={key => inspect({ fuel: true, tankKey: key })} />
          </Suspense>}
          {notice && <p className="hv-saved" role="status">{notice}</p>}
          {closed && <p role="status">Déclaration soldée. L’historique reste disponible dans Évènements QHSE.</p>}
          {person && <CrewMemberDetails member={person} {...viewer} items={items} onOpen={crewActions.open}
            exercises={activity.filter(item => item.layer === 'emergencyExercises' && item.personId === person.personId)}
            onExercise={showActivity} />}
          {equipment && <EquipmentPanel client={client} vesselId={vessel.id} section={equipment.section} showPlans={showPlans} onLocate={part => {
            locatePart(part);
            const deck = chart?.modelNames.get(part);
            const hit = deck && chart?.scene.locate({ deck, part });
            if (hit) focus(hit);
          }}
            pickedName={equipment.name} modelNames={modelNames} onChangeWinch={() => refresh(value => value + 1)}
            onChangeMachinery={data => setInventory({ vesselId: vessel.id, client, data })} />}
          {selected?.layer === 'emergencyExercises' ? alertMember
            ? <Suspense fallback={<p role="status">Lecture du registre des exercices…</p>}>
              <OnboardExercises client={client} member={alertMember} alert={selected} />
            </Suspense> : <p role="alert">Ce marin ne figure plus dans l’équipage.</p>
            : selected && <>
            {target.length > 0 ? <div className="hv-locate">{target.map((hit, index) =>
              <button type="button" className="hv-text" key={index} onClick={() => focus(hit, selected.layer === 'lsa')}>
                <Crosshair size={16} />{hit.name.startsWith('home/') ? layers[selected.layer] : hit.name || 'Localiser'}
              </button>)}</div> : <small>Aucun repère identifié sur la maquette.</small>}
            {selected.incident ? <IncidentDetail client={client} roles={viewer.roles} incident={selected.incident} onChange={event => {
              onChange(event);
              if (event.treatment_status === 'closed') { setClosed(true); changeDeck(''); }
            }} /> : <div className="hv-details"><small>{categoryLabels[activityCategory(selected)]}</small><h3>{selected.title}</h3>
              <p>{selected.detail}</p>{alertMember && selected.crewAction
                ? <button type="button" className="sp-button sp-button--primary" onClick={() => crewActions.open(alertMember,
                    selected.crewAction!, selected.to)}>Ouvrir la fiche</button>
                : <Link className="sp-button sp-button--primary" to={selected.to}>Ouvrir la fiche <ArrowUpRight size={16} /></Link>}</div>}
          </>}
          {incomplete && (grouped || (!selection && (search || tab === 'activity' || tab === 'resources' || showTree))) &&
            <p role="status">Certaines alertes sont indisponibles ou en cours de chargement.</p>}
          {(grouped || (!selection && (search || tab === 'activity'))) && <>
            {(lines === null || (lsa && !lsa.items)) && <p role="status">Certains emplacements sont indisponibles.</p>}
            {!search && !grouped && visible('permits') && <Link className="hv-text" to={registerLink('/modules/workPermits?vessel=' + vessel.id, vessel)}>Permis et déclarations QHSE <ArrowUpRight size={15} /></Link>}
            {!search && !activity.length && !incomplete && <p>Aucune alerte ni permis pour cette sélection.</p>}
            {grouped || search ? renderRows(rows, true) : <ActivityCategories groups={categories} expanded={expanded}
              onToggle={value => { setExpanded(value); setLimit(35); }} renderRows={renderRows} />}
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
          {!selection && !search && showTree && <>
            {categories.has('machinery') && <ResourceRow {...resourceProps('machinery')}>
              <strong>Alertes équipements</strong>
            </ResourceRow>}
            {machinery && <EquipmentTree data={machinery} modelNames={modelNames}
              folded={folded} onFold={setFolded} returnTo={returnTo}
              onOpen={id => { setReturnTo(id); openEquipment('machinery', id); }} />}
          </>}
          {loadInventory && <p role="status">Lecture des équipements…</p>}
          {needInventory && machinery === null && <p role="alert">Inventaire des équipements indisponible.
            <button type="button" className="hv-text" onClick={() => setInventory(undefined)}>Réessayer</button>
          </p>}
          {!selection && (search || tab === 'resources') && <>
            {search ? [...search.machinery].map(([id, { name, label, section, code }]) => {
              return <button className="hv-row" type="button" key={id} onClick={() => openEquipment(section, name)}>
                <Wrench size={17} /><span>{label}{code && <small>
                {code}{sfiLabels && ' · ' + (sfiLabels[code] ?? 'Code personnalisé')}
              </small>}</span></button>;
            }) : visible('winch') && <ResourceRow {...resourceProps('winch')}>
              <button className="hv-row" type="button" onClick={() => inspect({ section: 'winch' })}><Wrench size={17} />{layers.winch}</button>
            </ResourceRow>}
            {!search && visible('winch') && categories.has('liftingGear') && <ResourceRow {...resourceProps('liftingGear')}>
              <Link className="hv-row" to={registerLink('/modules/lifting/apparaux?vessel=' + vessel.id, vessel)}>
                <Wrench size={17} />{categoryLabels.liftingGear}
              </Link>
            </ResourceRow>}
            {visibleRegisters.map(layer => {
              const Icon = icons[layer];
              const hit = chart?.anchors.get(layer);
              return <ResourceRow key={layer} {...resourceProps(layer)} locate={hit &&
                <button type="button" aria-label={'Localiser · ' + layers[layer]} onClick={() => focus(hit, true)}><Crosshair size={17} /></button>}>
                <Link className={'hv-row layer-' + layer} to={registerUrl(layer, vessel)}><Icon size={17} />{layers[layer]}</Link>
              </ResourceRow>;
            })}
            {!search && !visibleRegisters.length && !visible('winch') && <p>Aucun registre pour cette sélection.</p>}
          </>}
        </div>
        </>}
      </aside>
    </div>
  </div>;
}
