import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { Archive, CircleCheck, Copy, FileDown, FilePlus2, History, Maximize2, Pencil, Save, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { downloadBlob } from '../../lib/elementPng';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { FleetCertificatePdfPreview } from '../fleetCertificates/FleetCertificatePdfPreview';
import type { AppShellOutletContext } from '../shell/AppShell';
import { rep } from './TowingMarkerDialog';
import { fetchVesselGear } from '../fleet/vesselGear';
import { TowingSymbolDialog } from './TowingSymbolDialog';
import { fetchSymbolCatalog, SymbolDesignContext, type SymbolCatalog } from './towingSymbolCatalog';
import { useSecondInventory } from './useSecondInventory';
import { TowingSecondTug } from './TowingSecondTug';
import { TowingStrengthPanel } from './TowingStrengthPanel';
import { TowingPositionTools, TowingQuayTools } from './TowingDockTools';
import { TowingTargetTools } from './TowingTargetDialog';
import { TowingLayoutEditor, type Connections } from './TowingLayoutEditor';
import { groupPlans } from './towingPlanGroups';
import { TowingPlanHistory } from './TowingPlanHistory';
import { TowingGearTools } from './TowingGearDialog';
import { TowingTrain } from './TowingTrain';
import { fetchSymbols, type SymbolMap } from './towingSymbols';
import { drawingKey, needsDrawingFiles, planFiles, type DrawingSources as Sources, type VesselGear } from './towingDrawingSources';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { planLines, matchEquipment, newTowingPlan, readTowingPlan, todayInParis, towedViewLabel, type TowingDraft } from './towingPlanModel';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, towingVesselLength, type LiftingVessel, type TowingPlanInventory } from './towingPlanQueries';
import { loadPlanHistory, managePlanVersion, storePlanVersion, type PlanAction, type TowingPlanVersion } from './towingPlanVersions';
import './towingPlan.css';

type Session = Required<Pick<AppShellOutletContext, 'client' | 'userId'>>;
type Loaded = { gear?: VesselGear; settings?: SymbolMap; catalog: SymbolCatalog; inventory: TowingPlanInventory; assets: Sources; versions: TowingPlanVersion[]; local: boolean };
type Modal = 'history' | 'preview' | 'pdf' | 'zip' | 'symbols' | 'rename' | 'duplicate' | 'restore' | 'update';
type Selection = { vessel: LiftingVessel; version?: TowingPlanVersion; history?: TowingPlanVersion[] };

function errorText(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Chargement impossible. Vérifiez votre connexion et vos droits.';
}

async function logoBytes() {
  const logo = await fetch('/bbtm-report-logo.png');
  if (logo.ok && logo.headers.get('content-type')?.startsWith('image/')) return new Uint8Array(await logo.arrayBuffer());
}

function Drawing({ plan, assets }: { plan: TowingDraft; assets: Sources }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      void makeTowingDrawing(plan, assets.drawing, assets.logo, assets.targetImage, assets.profileImage, assets.catalog?.designs, assets.targetProfileImage, assets.secondDrawing, assets.secondProfileImage).then(bytes => {
        if (!active) return;
        setUrl(URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })));
        setError('');
      }).catch(() => { if (active) setError('Impossible de dessiner le plan. Vérifiez la vue de pont.'); });
    }, 175);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [plan, assets]);
  // PDF.js cancels its pending reads asynchronously when a drawing is replaced.
  useEffect(() => () => {
    if (url) window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [url]);
  return <div className="tp-paper">{error ? <p role="alert">{error}</p> : url
    ? <FleetCertificatePdfPreview key={url} url={url} title={plan.title}/>
    : <p role="status">Préparation du dessin…</p>}</div>;
}

function savedDraft(record: TowingPlanVersion, name: string) {
  return { ...readTowingPlan(record.payload, name), title: record.title, version: record.version, date: record.created_on };
}

export function TowingPlanPage() {
  const { client, userId, previewMode, roles } = useOutletContext<AppShellOutletContext>();
  if (previewMode || !userId || !roles.includes('admin')) return <p role="alert">Accès réservé aux administrateurs.</p>;
  return <Workspace key={userId} client={client} userId={userId}/>;
}

function Workspace({ client, userId }: Session) {
  const [params] = useSearchParams();
  const requestedVessel = Number(params.get('navire'));
  const requestedPlan = params.get('plan');
  const [vessels, setVessels] = useState<LiftingVessel[]>([]);
  const [vessel, setVessel] = useState<LiftingVessel>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<{ vesselId?: number }>();

  useEffect(() => {
    let active = true;
    void fetchTowingPlanVessels(client).then(list => {
      if (!active) return;
      if (!list.length) throw new Error('Aucun remorqueur accessible pour ce compte.');
      setVessels(list);
      const requested = list.find(v => v.id === (retry?.vesselId ?? requestedVessel));
      if (requestedVessel && !requested) throw new Error('Ce remorqueur est indisponible pour ce compte.');
      setVessel(requested ?? list.find(v => normalizeFleetName(v.name) === 'LE ROZEL') ?? list[0]);
    }).catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [client, requestedVessel, retry]);

  useEffect(() => {
    if (!vessel) return;
    let active = true;
    void Promise.all([
      fetchTowingPlanInventory(client, vessel), loadPlanHistory(client, userId, vessel.id),
      loadTowingAssets(client, vessel.id), logoBytes().catch(() => undefined),
      fetchSymbols(client, vessel.company_id).catch(() => undefined),
      fetchVesselGear(client, vessel.id).catch(() => undefined),
      fetchSymbolCatalog(client, vessel.company_id),
    ]).then(([inventory, history, assets, logo, settings, gear, catalog]) => {
      if (active) setLoaded({ inventory, ...history, assets: { ...assets, logo }, settings, gear, catalog });
    }).catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [vessel, client, userId]);

  function switchVessel(next: LiftingVessel) {
    setError('');
    setLoaded(undefined);
    setVessel(next);
  }
  if (error) return <div className="admin-state"><p role="alert">{error}</p>
    <button className="sp-button sp-button--secondary" type="button" onClick={() => {
      setError('');
      setVessel(undefined);
      setRetry({ vesselId: vessel?.id });
    }}>Réessayer</button>
    {vessels.filter(v => v.id !== vessel?.id).map(v => <button key={v.id} className="sp-button sp-button--secondary" type="button" onClick={() => switchVessel(v)}>{v.name}</button>)}
  </div>;
  if (!loaded || loaded.inventory.vessel.id !== vessel?.id) return <p className="admin-state" role="status">Chargement des registres, des versions et des pièces partagées…</p>;
  return <Editor key={vessel.id} initial={loaded} client={client} userId={userId} vessels={vessels} switchVessel={switchVessel}
    requestedPlan={requestedVessel === vessel.id ? requestedPlan : null}/>;
}

interface EditorProps extends Session {
  requestedPlan: string | null;
  initial: Loaded;
  vessels: LiftingVessel[];
  switchVessel: (vessel: LiftingVessel) => void;
}

function Editor({ initial, client, userId, vessels, switchVessel, requestedPlan }: EditorProps) {
  const { inventory, local } = initial;
  const { vessel, items, latestInspection } = inventory;
  const name = normalizeFleetName(vessel.name);
  const [versions, setVersions] = useState(initial.versions);
  const [settings, setSettings] = useState(initial.settings);
  const [catalog, setCatalog] = useState(initial.catalog);
  const [rename, setRename] = useState('');
  const tugLength = towingVesselLength(vessel);
  const freshPlan = () => ({ ...newTowingPlan(name), ...(tugLength && { layout: { tugLengthM: tugLength } }), planPath: initial.gear?.planPath, symbolRevision: catalog.revision || undefined });
  const [entry] = useState(() => {
    const groups = groupPlans(initial.versions);
    const saved = (requestedPlan ? groups.find(({ latest }) => latest.plan_id === requestedPlan) : groups[0])?.preferred;
    if (saved) {
      try { return { draft: savedDraft(saved, name), id: saved.plan_id, saved, error: '' }; }
      catch (reason) { return { draft: freshPlan(), id: crypto.randomUUID(), error: errorText(reason) }; }
    }
    return { draft: freshPlan(), id: crypto.randomUUID(), error: requestedPlan ? 'Plan introuvable pour ce navire.' : '' };
  });
  const [plan, setPlan] = useState<TowingDraft>(entry.draft);
  const [files, setFiles] = useState<{ key: string; sources?: Sources; error?: string }>();
  const fileKey = drawingKey(plan);
  const currentFiles = files?.key === fileKey ? files : undefined;
  const assets = currentFiles?.sources ?? initial.assets;
  const awaitingFiles = needsDrawingFiles(plan) && !currentFiles?.sources;
  useEffect(() => {
    if (!needsDrawingFiles(plan) || currentFiles) return;
    let active = true;
    void planFiles(client, vessel, plan, initial.assets, catalog).then(sources => {
      if (active) setFiles({ key: fileKey, sources });
    }).catch(reason => {
      if (active) setFiles({ key: fileKey, error: errorText(reason) });
    });
    return () => { active = false; };
  }, [catalog, client, currentFiles, fileKey, initial.assets, plan, vessel]);
  const second = useSecondInventory(client, vessels, vessel, plan);
  const connections = useRef<Connections>(null);
  const trainTools = useRef<HTMLDetailsElement>(null);
  const [replacement, setReplacement] = useState<{ tug?: TowingDraft['secondTug'] }>();
  const [planId, setPlanId] = useState<string>(entry.id);
  const [activeGear, setActiveGear] = useState<string>();
  const [showTargets, setShowTargets] = useState(false);
  const [bridleValid, setBridleValid] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [modal, setModal] = useState<Modal>();
  const [pending, setPending] = useState<Selection>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(entry.error);
  const [message, setMessage] = useState('');
  const plans = useMemo(() => groupPlans(versions), [versions]);
  const group = plans.find(({ latest }) => latest.plan_id === planId);
  const current = group?.latest;
  const latest = current?.version ?? 0;
  const [opened, setOpened] = useState<TowingPlanVersion | undefined>(entry.saved);
  const openedVersion = opened?.version;
  const historical = openedVersion !== undefined && openedVersion < latest;
  // Removed versions still reserve their number. Keep the original saved_at
  // on the open draft so an update cannot silently overwrite a concurrent edit.
  const lastNumber = versions.reduce((max, row) => row.plan_id === planId ? Math.max(max, row.version) : max, 0);
  const nextVersion = lastNumber + 1;
  const defaultVersion = plans[0]?.preferred;
  const warnings = towingPlanWarnings(plan, inventory, assets, second.inventory);
  const count = planLines(plan).reduce((total, rows) => {
    const source = rows === plan.secondTrain ? second.inventory?.items ?? [] : items;
    return rows.flatMap(row => row.items).reduce((sum, item) =>
      sum + (matchEquipment(source, item)?.certificates.length ?? 0), total);
  }, 0);
  const disabled = Boolean(busy);
  const untitled = !plan.title.trim();
  const versionLabel = 'V' + rep(plan.version);
  const displayDate = plan.date.split('-').reverse().join('/');

  useEffect(() => {
    if (!dirty) return;
    function leave(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);

  function change(patch: Partial<TowingDraft>) {
    setDirty(true);
    setPlan({ ...plan, ...patch, version: nextVersion });
    setMessage('');
    setError('');
  }

  function changeSecond(tug?: TowingDraft['secondTug'], confirmed = false) {
    const previous = plan.secondTug;
    if (plan.secondTrain && (tug?.kind !== previous?.kind || tug?.id !== previous?.id)) {
      if (!confirmed) { setReplacement({ tug }); return; }
      setReplacement(undefined);
      const layout = plan.layout;
      change({ secondTug: tug, secondTrain: undefined, ...(layout?.lines && {
        layout: { ...layout, lines: layout.lines.slice(0, 1 + (plan.extraLines?.length ?? 0)) },
      }) });
    } else change({ secondTug: tug });
  }

  function editSecondTrain() {
    if (!plan.secondTug) return;
    if (!plan.secondTrain) change({ secondTrain: newTowingPlan(plan.secondTug.name).markers });
    if (trainTools.current) trainTools.current.open = true;
    requestAnimationFrame(() => trainTools.current?.querySelector<HTMLElement>('[data-second] h3')?.focus());
  }

  function changeTarget(target?: TowingDraft['target']) {
    const previous = plan.target;
    const same = previous?.kind === target?.kind && (target?.kind !== 'towed'
      || (previous?.kind === 'towed' && previous.id === target.id));
    const layout = { ...plan.layout, tugLengthM: plan.layout?.tugLengthM ?? tugLength };
    if (!same) {
      layout.targetView = undefined;
      if (target?.kind !== 'towed') {
        layout.push = undefined;
        layout.alongside = undefined;
        layout.alongsideOffset = undefined;
      }
      if (layout.quay) layout.quay = { ...layout.quay, towDeck: undefined };
      layout.targetLengthM = undefined;
      layout.lines = layout.lines?.map(({ angle, plateOffset, divisions, rise, tug, tugSide }) =>
        ({ angle, plateOffset, divisions, rise, tug, tugSide }));
    }
    if (previous?.kind === 'towed' && target?.kind === 'towed'
      && previous.lengthOverallM !== target.lengthOverallM) layout.targetLengthM = undefined;
    if (!same || previous?.x !== target?.x || previous?.y !== target?.y) layout.targetCenter = undefined;
    change({ target: target?.kind === 'towed' && (layout.push || (layout.alongside && target.rotation % 180))
      ? { ...target, rotation: 0 } : target, layout });
  }

  function open(selection: Selection, confirmed = false) {
    setModal(undefined);
    if (dirty && !confirmed) { setPending(selection); return; }
    setPending(undefined);
    if (selection.vessel.id !== vessel.id) { switchVessel(selection.vessel); return; }
    try {
      const row = selection.version;
      setPlan(row ? savedDraft(row, name) : freshPlan());
      if (selection.history) setVersions(selection.history);
      setActiveGear(undefined);
      setOpened(row);
      setPlanId(row?.plan_id ?? crypto.randomUUID());
      setDirty(false);
      setError('');
      setMessage('');
    } catch (reason) { setError(errorText(reason)); }
  }

  async function act(status: string, action: () => Promise<string>) {
    setBusy(status);
    setModal(undefined);
    setError('');
    setMessage('');
    try { setMessage(await action()); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(''); }
  }

  function save(draft: TowingDraft, duplicate = false) {
    void act('Enregistrement…', async () => {
      const saved = await storePlanVersion(client, userId, local, vessel.id, duplicate ? crypto.randomUUID() : planId,
        duplicate ? 0 : lastNumber, draft.title, draft);
      setPlan(savedDraft(saved, name));
      setPlanId(saved.plan_id);
      setOpened(saved);
      setVersions([saved, ...versions]);
      setDirty(false);
      return 'Version ' + rep(saved.version) + ' enregistrée' + (local ? ' sur ce navigateur.' : '.');
    });
  }

  async function manage(row: TowingPlanVersion, action: PlanAction, title?: string, payload?: TowingDraft) {
    const history = await managePlanVersion(client, userId, local, vessel.id, row, action, title, payload);
    const active = history.find(v => !v.deleted_at && v.id === opened?.id);
    const affected = opened && (opened.id === row.id || (opened.plan_id === row.plan_id && action.endsWith('_plan')));
    if (action === 'update' && !active) throw new Error('Mise à jour non confirmée. Actualisez les versions.');
    setVersions(history);
    if (affected && action !== 'default' && (!dirty || action === 'update')) {
      const replacement = active ?? groupPlans(history)[0]?.preferred;
      setOpened(replacement);
      setPlanId(replacement?.plan_id ?? crypto.randomUUID());
      setPlan(replacement ? savedDraft(replacement, name) : freshPlan());
      setActiveGear(undefined);
      setDirty(false);
      setError('');
      setMessage('');
    }
    return history;
  }

  function download(format: 'pdf' | 'zip') {
    void act('Assemblage des pièces…', async () => {
      const result = await exportTowingPlan(client, plan, inventory, assets, format, second.inventory);
      downloadBlob(result.blob, result.fileName);
      return 'Fichier préparé · ' + result.fileName;
    });
  }

  function requestExport(format: 'pdf' | 'zip') {
    if (warnings.length) setModal(format);
    else download(format);
  }

  return <section className="tp-workspace" aria-label="Plan de remorquage">
    <ModuleRibbon singleRow ariaLabel="Commandes du plan de remorquage">
      <ModuleRibbonGroup label="Plan">
        <ModuleRibbonCommand icon={<FilePlus2/>} label="Nouveau plan" disabled={disabled} onClick={() => open({ vessel })}/>
        <ModuleRibbonCommand icon={<Copy/>} label="Dupliquer" disabled={disabled || awaitingFiles || !bridleValid}
          onClick={() => { setRename(('Copie de ' + plan.title.trim()).slice(0, 92)); setModal('duplicate'); }}/>
        <ModuleRibbonCommand icon={<Save/>} label={'Enregistrer V' + rep(nextVersion)} disabled={disabled || !bridleValid || untitled || (!!latest && !dirty)} onClick={() => save(plan)}/>
        {opened && dirty && <ModuleRibbonCommand icon={<Pencil/>} label={'Mettre à jour V' + rep(opened.version)}
          disabled={disabled || !bridleValid || untitled} onClick={() => setModal('update')}/>}
        <ModuleRibbonCommand icon={<History/>} label="Versions" count={versions.filter(v => !v.deleted_at).length} disabled={disabled} onClick={() => setModal('history')}/>
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Exporter">
        <ModuleRibbonCommand icon={<FileDown/>} label="PDF unique" disabled={disabled || !bridleValid || untitled || awaitingFiles || second.pending} onClick={() => requestExport('pdf')}/>
        <ModuleRibbonCommand icon={<Archive/>} label="PDF séparés" title="Télécharger les PDF dans une archive ZIP" disabled={disabled || !bridleValid || untitled || awaitingFiles || second.pending} onClick={() => requestExport('zip')}/>
      </ModuleRibbonGroup>
    </ModuleRibbon>
    <div className="tp-overview sp-panel">
      <label>Remorqueur<select value={vessel.id} disabled={disabled} onChange={event => {
        const next = vessels.find(v => v.id === Number(event.target.value));
        if (next) open({ vessel: next });
      }}>{vessels.map(v => <option key={v.id} value={v.id}>{normalizeFleetName(v.name)}</option>)}</select></label>
      <label>Plans du navire<select value={latest ? planId : ''} disabled={disabled} onChange={event => {
        const version = plans.find(p => p.latest.plan_id === event.target.value)?.preferred;
        if (version) open({ vessel, version });
      }}>
        {!latest && <option value="">Nouveau plan</option>}
        {plans.map(({ latest: p, name: label, preferred }) => <option key={p.plan_id} value={p.plan_id}>
          {label} · V{rep(p.plan_id === planId ? openedVersion ?? preferred.version : preferred.version)}{plans.some(q => q.latest !== p && q.name === label) ? ' · ' + p.plan_id.slice(0, 6) : ''}
        </option>)}
      </select></label>
      <label className="tp-title">Intitulé du plan<input maxLength={92} required disabled={disabled} value={plan.title} onChange={event => change({ title: event.target.value })}/></label>
      <button className="sp-button sp-button--secondary" type="button" disabled={disabled || (!!current && dirty)}
        onClick={() => { setRename(group?.name ?? plan.title); setModal('rename'); }}><Pencil size={15}/> Renommer</button>
      <div className="tp-meta"><strong>{versionLabel} · {displayDate}{dirty ? ' · Non enregistré' : opened && opened.id === defaultVersion?.id ? ' · Par défaut' : historical ? ' · Historique' : latest ? ' · Dernière version' : ' · Nouveau'}</strong>
        <small>{local ? 'Versions locales · ce navigateur uniquement' : 'Versions partagées entre administrateurs'}</small>
      </div>
    </div>
    {defaultVersion && opened?.id !== defaultVersion.id && <div className="tp-revision-note">
      <span>Par défaut · {plans[0].name} · V{rep(defaultVersion.version)}</span>
      <button type="button" className="sp-button sp-button--secondary" disabled={disabled}
        onClick={() => open({ vessel, version: defaultVersion })}>Afficher le plan par défaut</button>
    </div>}
    {historical && current && <div className="tp-revision-note">
      <span>{dirty ? 'Modifications à partir de la version ' : 'Version ouverte '}V{rep(openedVersion)} · Dernière version V{rep(latest)}</span>
      <button type="button" className="sp-button sp-button--secondary" disabled={disabled}
        onClick={() => open({ vessel, version: current })}>Ouvrir V{rep(latest)}</button>
      {!dirty && bridleValid && <button type="button" className="sp-button sp-button--secondary" disabled={disabled || awaitingFiles}
        onClick={() => setModal('restore')}>Restaurer en V{rep(nextVersion)}</button>}
    </div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {(busy || message) && <div role="status">{busy || message}</div>}
    <div className="tp-layout">
      <section className="tp-sidebar sp-panel" aria-label="Outils de conception">
        <h2><SlidersHorizontal size={17} aria-hidden="true"/>Outils de conception</h2>
        <details ref={trainTools} className="tp-tool-section" open>
          <summary>Train de remorque</summary>
          {second.error ? <div role="alert" className="tp-tool-body">{second.error}
            <button type="button" className="sp-button sp-button--secondary" onClick={second.retry}>Réessayer</button>
          </div> : second.pending && <p role="status">Chargement des registres du deuxième remorqueur…</p>}
          <SymbolDesignContext.Provider value={assets.catalog?.designs ?? {}}>
            <TowingTrain plan={plan} items={items} secondItems={second.inventory?.items} addSecond={editSecondTrain}
              onConnections={line => connections.current?.place(line)}
              settings={settings ?? {}} disabled={disabled || awaitingFiles || (second.pending && !second.error)}
              change={change} onSymbols={() => setModal('symbols')}/>
          </SymbolDesignContext.Provider>
          <TowingStrengthPanel plan={plan} disabled={disabled} change={change}/>
        </details>
        <TowingGearTools client={client} vesselId={vessel.id} original={initial.assets.drawing}
          initialGear={initial.gear} plan={plan} onSave={change} disabled={disabled}
          activeGear={activeGear} onSelectGear={setActiveGear}/>
        <details className="tp-tool-section" onToggle={e => setShowTargets(e.currentTarget.open)}>
          <summary>Remorqué</summary>
          {showTargets && <TowingTargetTools key={planId + ':' + openedVersion} client={client} companyId={vessel.company_id}
            target={plan.target} placed={!!plan.layout?.targetCenter} centered={plan.layout?.centered}
            alongside={!!plan.layout?.alongside} pushing={!!plan.layout?.push} disabled={disabled} onSave={changeTarget}/>}
          <TowingPositionTools plan={plan} disabled={disabled} onChange={layout => change({ layout,
            ...(plan.target?.kind === 'towed' && (layout.push || (layout.alongside && plan.target.rotation % 180))
              ? { target: { ...plan.target, rotation: 0 } } : {}) })}/>
        </details>
        <TowingSecondTug key={planId + ':' + openedVersion} client={client} vessels={vessels}
          vesselId={vessel.id} plan={plan} disabled={disabled} hasDrawing={!!assets.secondDrawing}
          onChange={changeSecond} onTrain={editSecondTrain}/>
        <TowingQuayTools plan={plan} disabled={disabled} onChange={layout => change({ layout })}/>
      </section>
      <section className="tp-plan sp-panel" aria-label="Prévisualisation">
        <header>
          <h2>Prévisualisation</h2>
          <button type="button" className="sp-button sp-button--secondary" disabled={disabled || awaitingFiles || !bridleValid}
            title="Agrandir la feuille A3 complète" onClick={() => setModal('preview')}><Maximize2 size={16}/>Agrandir</button>
        </header>
        {awaitingFiles ? currentFiles?.error ? <div role="alert">{currentFiles.error}
          <button type="button" className="sp-button sp-button--secondary" onClick={() => setFiles(undefined)}>Réessayer</button></div>
          : <p role="status">Chargement des dessins…</p> : <TowingLayoutEditor ref={connections}
            key={planId + ':' + openedVersion + ':' + fileKey} plan={plan} assets={assets} disabled={disabled} tugLength={tugLength}
            activeGear={activeGear} onSelectGear={setActiveGear} onChange={change} onValidityChange={setBridleValid}/>}
        <div className="tp-summary">
          {catalog.revision > (plan.symbolRevision ?? 0) && <button type="button" className="sp-button sp-button--secondary"
            disabled={disabled} onClick={() => change({ symbolRevision: catalog.revision })}>Appliquer les symboles actuels</button>}
          <span>{count} certificat{count > 1 ? 's' : ''}</span>
          <span>{latestInspection?.storage_path ? 'Registre LEV-' + latestInspection.id : 'Inventaire'}</span>
          {second.inventory && <span>{plan.secondTug?.name} · {second.inventory.latestInspection?.storage_path
            ? 'Registre LEV-' + second.inventory.latestInspection.id : 'Inventaire'}</span>}
          {plan.view !== 'profile' && <span className={assets.drawing?.length ? 'tp-ok' : 'tp-caution'}>Vue en plan {assets.drawing?.length ? 'disponible' : 'indisponible'}</span>}
          {plan.profilePath && <span>Vue de profil</span>}
          {plan.target && <span>{plan.target.name}
            {plan.target.kind === 'towed' && plan.target.automatic && ' · ' + towedViewLabel(plan.target)}
          </span>}
          <span className={assets.apave?.length ? 'tp-ok' : 'tp-caution'}>APAVE {assets.apave?.length ? 'joint' : 'indisponible'}</span>
        </div>
        {warnings.length ? <details className="tp-review"><summary><TriangleAlert size={16}/>{warnings.length} point{warnings.length > 1 ? 's' : ''} à vérifier avant export</summary>
          <ul>{warnings.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </details> : <span className="tp-ok"><CircleCheck size={16}/> Pièces disponibles</span>}
      </section>
    </div>
    {modal === 'symbols' && (settings ? <TowingSymbolDialog client={client} inventory={inventory} settings={settings} catalog={catalog}
      onCatalog={next => {
        setCatalog(next);
        change({ symbolRevision: next.revision });
        setMessage('Noms et images enregistrés pour la société. Enregistrez le plan pour conserver cette présentation.');
      }}
      onClose={() => setModal(undefined)} onSave={next => { setSettings(next); setModal(undefined); setMessage('Symboles enregistrés pour la société.'); }}/>
      : <AppDialog title="Symboles des registres" onClose={() => setModal(undefined)}>
        <p>Les réglages partagés sont indisponibles. Les symboles par défaut sont utilisés.</p>
        <button type="button" className="sp-button sp-button--secondary" onClick={() => void act('Chargement…', async () => {
          setSettings(await fetchSymbols(client, vessel.company_id));
          setModal('symbols');
          return '';
        })}>Réessayer</button>
      </AppDialog>)}
    {modal === 'rename' && <AppDialog title="Renommer le plan" eyebrow={name} onClose={() => setModal(undefined)}
      description={latest ? 'Le nouveau nom s’affiche dans les listes. Chaque version conserve son titre dans le dessin et le PDF.' : undefined}
      onSubmit={event => {
        event.preventDefault();
        if (!rename.trim()) return;
        const title = rename.trim();
        if (current) void act('Renommage…', async () => {
          await manage(current, 'rename_plan', title);
          return 'Plan renommé.';
        });
        else { change({ title }); setModal(undefined); }
      }} footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" onClick={() => setModal(undefined)}>Annuler</button>
        <button type="submit" className="is-primary" disabled={!rename.trim()}>{latest ? 'Enregistrer le nom' : 'Appliquer'}</button>
      </div>}>
      <div className="tp-fields"><label>Nouveau nom<input maxLength={92} required value={rename} onChange={e => setRename(e.target.value)}/></label></div>
    </AppDialog>}
    {modal === 'preview' && <AppDialog size="fullscreen" variant="preview" title={plan.title || name} onClose={() => setModal(undefined)}>
      <Drawing plan={plan} assets={assets}/>
    </AppDialog>}
    {modal === 'update' && opened && <AppDialog title={'Mettre à jour V' + rep(opened.version) + ' ?'}
      eyebrow={name} onClose={() => setModal(undefined)}
      footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" onClick={() => setModal(undefined)}>Annuler</button>
        <button type="button" className="is-primary" onClick={() => void act('Mise à jour…', async () => {
          await manage(opened, 'update', plan.title, { ...plan, version: opened.version });
          return 'Version ' + rep(opened.version) + ' mise à jour.';
        })}>Confirmer la mise à jour</button>
      </div>}>
      <p>Le contenu de « {opened.title} » sera remplacé pour tous les administrateurs. Pour garder les deux versions, annulez et choisissez « Enregistrer V{rep(nextVersion)} ».</p>
    </AppDialog>}
    {modal === 'history' && <TowingPlanHistory vessel={name} dirty={dirty} manage={manage} currentId={planId} openedVersion={openedVersion}
      versions={versions} onClose={() => setModal(undefined)} onOpen={(version, history) => open({ vessel, version, history })}
      refresh={async () => {
        const result = await loadPlanHistory(client, userId, vessel.id);
        if (result.local !== local) throw new Error('Le stockage des plans a changé. Rechargez la page.');
        return result.versions;
      }}/>}
    {modal === 'duplicate' && <AppDialog title="Dupliquer le plan" eyebrow={name} onClose={() => setModal(undefined)}
      description="La copie inclut les modifications en cours. Elle sera enregistrée en V01 avec son propre historique sur ce navire."
      onSubmit={event => {
        event.preventDefault();
        if (rename.trim()) save({ ...plan, version: 1, title: rename.trim(), date: todayInParis() }, true);
      }} footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" onClick={() => setModal(undefined)}>Annuler</button>
        <button type="submit" className="is-primary" disabled={!rename.trim()}>Créer la copie</button>
      </div>}>
      <div className="tp-fields"><label>Nom du nouveau plan<input maxLength={92} required value={rename} onChange={event => setRename(event.target.value)}/></label></div>
    </AppDialog>}
    {modal === 'restore' && current && <AppDialog title={'Restaurer ' + versionLabel + ' en V' + rep(nextVersion) + ' ?'}
      eyebrow={name} onClose={() => setModal(undefined)}
      footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" onClick={() => setModal(undefined)}>Annuler</button>
        <button type="button" className="is-primary" onClick={() => save({ ...plan, title: current.title, version: nextVersion })}>Confirmer la restauration</button>
      </div>}>
      <p>Le contenu de {versionLabel} deviendra une nouvelle version de « {current.title} ». Le nom actuel et toutes les versions précédentes seront conservés.</p>
    </AppDialog>}
    {replacement && <AppDialog title="Retirer le deuxième train ?" onClose={() => setReplacement(undefined)}
      footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" onClick={() => setReplacement(undefined)}>Annuler</button>
        <button type="button" className="is-danger" onClick={() => changeSecond(replacement.tug, true)}>Retirer le train</button>
      </div>}>
      <p>Cette modification retirera le train de {plan.secondTug?.name} et ses positions sur les deux vues.
        Les registres et les versions enregistrées seront conservés.</p>
    </AppDialog>}
    {pending && <AppDialog title="Quitter le plan en cours ?" onClose={() => setPending(undefined)}
      footer={<div className="app-dialog__actions"><button type="button" className="is-secondary" onClick={() => setPending(undefined)}>Rester</button>
        <button type="button" className="is-danger" onClick={() => open(pending, true)}>Quitter sans enregistrer</button></div>}>
      <p>Les modifications non enregistrées de ce plan seront perdues.</p>
    </AppDialog>}
    {(modal === 'pdf' || modal === 'zip') && <AppDialog title="Dossier à vérifier" eyebrow={name} onClose={() => setModal(undefined)}
      footer={<div className="app-dialog__actions"><button type="button" className="is-secondary" onClick={() => setModal(undefined)}>Retour</button>
        <button type="button" className="is-primary" onClick={() => download(modal)}>Exporter la préversion</button></div>}>
      <ul>{warnings.map((text, i) => <li key={i}>{text}</li>)}</ul>
    </AppDialog>}
  </section>;
}
