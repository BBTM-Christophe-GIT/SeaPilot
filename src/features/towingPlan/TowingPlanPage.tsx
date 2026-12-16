import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Archive, ChevronRight, CircleCheck, FileDown, FilePlus2, FolderInput, History, Maximize2, Plus, Save, TriangleAlert } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { downloadBlob } from '../../lib/elementPng';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { FleetCertificatePdfPreview } from '../fleetCertificates/FleetCertificatePdfPreview';
import type { AppShellOutletContext } from '../shell/AppShell';
import { TowingAssetsDialog, loadTowingAssets, type TowingAssets } from './TowingAssetsDialog';
import { TowingMarkerDialog, rep } from './TowingMarkerDialog';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { marker, matchEquipment, newTowingPlan, readTowingPlan, type TowingDraft } from './towingPlanModel';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, type LiftingVessel, type TowingPlanInventory } from './towingPlanQueries';
import { loadPlanHistory, storePlanVersion, type TowingPlanVersion } from './towingPlanVersions';
import './towingPlan.css';

type Session = Required<Pick<AppShellOutletContext, 'client' | 'userId'>>;
type Sources = TowingAssets & { logo?: Uint8Array };
type Loaded = { inventory: TowingPlanInventory; assets: Sources; versions: TowingPlanVersion[]; local: boolean };
type Modal = 'assets' | 'history' | 'preview' | 'pdf' | 'zip' | { index: number; adding: boolean };
type Selection = { vessel: LiftingVessel; version?: TowingPlanVersion };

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
      void makeTowingDrawing(plan, assets.drawing, assets.logo).then(bytes => {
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
  // Keep the displayed PDF alive until its replacement has actually mounted.
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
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
  const [vessels, setVessels] = useState<LiftingVessel[]>([]);
  const [vessel, setVessel] = useState<LiftingVessel>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchTowingPlanVessels(client).then(list => {
      if (!active) return;
      if (!list.length) throw new Error('Aucun remorqueur accessible pour ce compte.');
      setVessels(list);
      setVessel(list.find(v => normalizeFleetName(v.name) === 'LE ROZEL') ?? list[0]);
    }).catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [client, retry]);

  useEffect(() => {
    if (!vessel) return;
    let active = true;
    void Promise.all([
      fetchTowingPlanInventory(client, vessel), loadPlanHistory(client, userId, vessel.id),
      loadTowingAssets(userId, normalizeFleetName(vessel.name)), logoBytes().catch(() => undefined),
    ]).then(([inventory, history, assets, logo]) => {
      if (active) setLoaded({ inventory, ...history, assets: { ...assets, logo } });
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
      setRetry(retry + 1);
    }}>Réessayer</button>
    {vessels.filter(v => v.id !== vessel?.id).map(v => <button key={v.id} className="sp-button sp-button--secondary" type="button" onClick={() => switchVessel(v)}>{v.name}</button>)}
  </div>;
  if (!loaded || loaded.inventory.vessel.id !== vessel?.id) return <p className="admin-state" role="status">Chargement des registres et des versions…</p>;
  return <Editor key={vessel.id} initial={loaded} client={client} userId={userId} vessels={vessels} switchVessel={switchVessel}/>;
}

interface EditorProps extends Session {
  initial: Loaded;
  vessels: LiftingVessel[];
  switchVessel: (vessel: LiftingVessel) => void;
}

function Editor({ initial, client, userId, vessels, switchVessel }: EditorProps) {
  const { inventory, local } = initial;
  const { vessel, items, latestInspection } = inventory;
  const name = normalizeFleetName(vessel.name);
  const [versions, setVersions] = useState(initial.versions);
  const [assets, setAssets] = useState(initial.assets);
  const [plan, setPlan] = useState(() => newTowingPlan(name));
  const [planId, setPlanId] = useState((): string => crypto.randomUUID());
  const [dirty, setDirty] = useState(false);
  const [modal, setModal] = useState<Modal>();
  const [pending, setPending] = useState<Selection>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const latest = versions.find(record => record.plan_id === planId)?.version ?? 0;
  const nextVersion = latest + 1;
  const warnings = towingPlanWarnings(plan, inventory, assets);
  const count = plan.markers.flatMap(row => row.items).reduce((sum, item) =>
    sum + (matchEquipment(items, item)?.certificates.length ?? 0), 0);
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

  function open(selection: Selection, confirmed = false) {
    setModal(undefined);
    if (dirty && !confirmed) { setPending(selection); return; }
    setPending(undefined);
    if (selection.vessel.id !== vessel.id) { switchVessel(selection.vessel); return; }
    try {
      const row = selection.version;
      setPlan(row ? savedDraft(row, name) : newTowingPlan(name));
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

  function save() {
    void act('Enregistrement…', async () => {
      const saved = await storePlanVersion(client, userId, local, vessel.id, planId, latest, plan.title, plan);
      setPlan(savedDraft(saved, name));
      setVersions([saved, ...versions]);
      setDirty(false);
      return 'Version ' + rep(saved.version) + ' enregistrée' + (local ? ' sur ce navigateur.' : '.');
    });
  }

  function download(format: 'pdf' | 'zip') {
    void act('Assemblage des pièces…', async () => {
      const result = await exportTowingPlan(client, plan, inventory, assets, format);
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
        <ModuleRibbonCommand icon={<Save/>} label={'Enregistrer V' + rep(nextVersion)} disabled={disabled || untitled || (!!latest && !dirty)} onClick={save}/>
        <ModuleRibbonCommand icon={<History/>} label="Versions" count={versions.length} disabled={disabled} onClick={() => setModal('history')}/>
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Documents">
        <ModuleRibbonCommand icon={<FolderInput/>} label="Importer les sources" disabled={disabled} onClick={() => setModal('assets')}/>
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Exporter">
        <ModuleRibbonCommand icon={<FileDown/>} label="PDF unique" disabled={disabled || untitled} onClick={() => requestExport('pdf')}/>
        <ModuleRibbonCommand icon={<Archive/>} label="PDF séparés" title="Télécharger les PDF dans une archive ZIP" disabled={disabled || untitled} onClick={() => requestExport('zip')}/>
      </ModuleRibbonGroup>
    </ModuleRibbon>
    <div className="tp-overview sp-panel">
      <label>Remorqueur<select value={vessel.id} disabled={disabled} onChange={event => {
        const next = vessels.find(v => v.id === Number(event.target.value));
        if (next) open({ vessel: next });
      }}>{vessels.map(v => <option key={v.id} value={v.id}>{normalizeFleetName(v.name)}</option>)}</select></label>
      {name === 'SUROIT' && <label>Orientation du SUROIT
        <select value={plan.orientation} disabled={disabled} onChange={event => change({ orientation: event.target.value === '180' ? 180 : 0 })}>
          <option value="0">Sens d’origine · 0°</option>
          <option value="180">Sens retourné · 180°</option>
        </select>
      </label>}
      <label className="tp-title">Intitulé du plan<input maxLength={92} required disabled={disabled} value={plan.title} onChange={event => change({ title: event.target.value })}/></label>
      <div className="tp-meta"><strong>{versionLabel} · {displayDate}{dirty ? ' · Non enregistré' : latest ? '' : ' · Nouveau'}</strong>
        <small>{local ? 'Versions locales · ce navigateur uniquement' : 'Versions partagées entre administrateurs'}</small>
      </div>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {(busy || message) && <div role="status">{busy || message}</div>}
    <div className="tp-layout">
      <div className="tp-sidebar sp-panel">
        <header><h2>Train de remorque</h2><button className="sp-button sp-button--secondary" type="button" disabled={disabled || plan.markers.length >= 10}
          aria-label="Ajouter un repère" title="Ajouter un repère" onClick={() => setModal({ index: plan.markers.length - 1, adding: true })}><Plus size={17}/></button></header>
        {plan.markers.map((row, i) => {
          const unavailable = row.items.some(s => !matchEquipment(items, s));
          const certificates = row.items.map(s => matchEquipment(items, s)?.certificates.length ?? 0);
          const status = unavailable ? 'À remplacer' : row.items.length ? 'N° ' + row.items.map(s => s.reference).join(' / ') : row.symbol === 'winch' ? 'Point fixe' : 'À choisir';
          return <button key={i} type="button" className="tp-marker" disabled={disabled} onClick={() => setModal({ index: i, adding: false })}>
            <span className="tp-number">{rep(i + 1)}</span><span><strong>{row.name}</strong>
              <small className={unavailable ? 'tp-caution' : ''}>{status}
                {!unavailable && certificates.length > 0 && (certificates.includes(0)
                  ? <span className="tp-caution"> · Certificat manquant</span>
                  : <span className="tp-ok"> · Certificat joint</span>)}
              </small></span><ChevronRight size={16}/>
          </button>;
        })}
      </div>
      <div className="tp-plan sp-panel">
        <header><h2>Préversion · A3 paysage</h2>
          <button type="button" className="sp-button sp-button--secondary" onClick={() => setModal('preview')}><Maximize2 size={15}/> Agrandir</button>
        </header>
        <Drawing plan={plan} assets={assets}/>
        <div className="tp-summary">
          <span>{count} certificat{count > 1 ? 's' : ''}</span>
          <span>{latestInspection?.storage_path ? 'Registre LEV-' + latestInspection.id : 'Inventaire'}</span>
          <span className={assets.apave ? 'tp-ok' : 'tp-caution'}>APAVE {assets.apave ? 'joint' : 'à importer'}</span>
        </div>
        {warnings.length ? <details className="tp-review"><summary><TriangleAlert size={16}/>{warnings.length} point{warnings.length > 1 ? 's' : ''} à vérifier avant export</summary>
          <ul>{warnings.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </details> : <span className="tp-ok"><CircleCheck size={16}/> Pièces disponibles</span>}
      </div>
    </div>
    {typeof modal === 'object' && <TowingMarkerDialog index={modal.index} vessel={name} inventory={items} adding={modal.adding}
      rows={modal.adding ? [...plan.markers.slice(0, -1), marker('line'), plan.markers[plan.markers.length - 1]] : plan.markers}
      onClose={() => setModal(undefined)} onSave={markers => { change({ markers }); setModal(undefined); }}/>}
    {modal === 'assets' && <TowingAssetsDialog userId={userId} vessel={name} onClose={() => setModal(undefined)}
      onSaved={sources => { setAssets({ ...sources, logo: assets.logo }); setMessage('Sources importées sur ce navigateur.'); }}/>}
    {modal === 'preview' && <AppDialog size="fullscreen" variant="preview" title={plan.title || name} onClose={() => setModal(undefined)}>
      <Drawing plan={plan} assets={assets}/>
    </AppDialog>}
    {modal === 'history' && <AppDialog title="Plans et versions" eyebrow={name} onClose={() => setModal(undefined)}
      description={local ? 'Historique limité à ce navigateur. Chaque enregistrement ajoute une version.' : 'Modifier une version antérieure crée une nouvelle version du même plan.'}>
      {!versions.length && <p>Aucun plan enregistré pour ce navire.</p>}
      {versions.map(row => <button className="tp-marker" type="button" key={row.id} onClick={() => open({ vessel, version: row })}>
        <span className="tp-number">V{rep(row.version)}</span><span><strong>{row.title}</strong><small>{new Date(row.saved_at).toLocaleString('fr-FR')} · {row.plan_id.slice(0, 6)}</small></span><ChevronRight size={16}/>
      </button>)}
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
