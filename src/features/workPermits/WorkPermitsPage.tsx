import { Ambulance, CircleAlert, TriangleAlert, Archive, CheckCircle2, FilePenLine, FileText, Pause, Play, Plus, RefreshCw, Signature, Trash2 } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { fleetDisplayName, fleetIllustration } from '../fleet/fleetDisplay';
import { qhseLocationChoices } from './qhseLocations';
import { LiftingVesselFilter } from '../lifting/LiftingVesselFilter';
import type { AppShellOutletContext } from '../shell/AppShell';
import '../lifting/liftingNavigation.css';
import { WorkPermitEditor } from './WorkPermitEditor';
import type { PlanSelection } from './vesselPlans';
import { readShipDraft, type ShipDraft } from './useShipContextMenu';
import { QhsePlan } from './QhsePlan';
import { QhseEventEditor } from './QhseEventEditor';
import { IncidentDetail } from '../home/vessels/incidents/IncidentDetail';
import { appendIncidentUpdate, incidentLabels as eventLabels, treatmentLabels } from '../home/vessels/incidents/incidentQueries';
import { WorkPermitsTimeline } from './WorkPermitsTimeline';
import { workPermitChecklistById } from './workPermitChecklists';
import { saveEvent, type EventKind, type QhseEventValues, deleteWorkPermit, loadWorkPermits, saveWorkPermit, transitionWorkPermit, type PermitValues, type WorkPermit, type PermitAction } from './workPermitQueries';
import './workPermits.css';
import './workPermitsNavigation.css';

const dateTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const statusLabel = { draft: 'En attente de signature', open: 'Ouvert', paused: 'En pause', closed: 'Clôturé' };

function message(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Le registre est momentanément indisponible.';
}

export function WorkPermitsPage() {
  const { client, roles, previewMode, visibleModules } = useOutletContext<AppShellOutletContext>();
  const canDelete = !previewMode && roles?.includes('admin');
  const archivesRef = useRef<HTMLDetailsElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const confirmationRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadWorkPermits>>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [siteId, setSiteId] = useState<number>();
  const [report, setReport] = useState<EventKind>();
  const [filter, setFilter] = useState<EventKind | ''>('');
  const [selection, setSelection] = useState<PlanSelection>();
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<string | 'new'>();
  const [confirmAction, setConfirmAction] = useState<'sign' | 'close'>();
  const [deleteTarget, setDeleteTarget] = useState<WorkPermit>();
  const [deleteError, setDeleteError] = useState('');
  const [params] = useSearchParams();
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  // Only the vessel parameter affects loading. Clearing the one-shot draft
  // in the browser history must not reload the register and its attachments.
  const consumeDraft = useEffectEvent((vesselId: number) => {
    const draft = readShipDraft(state, vesselId);
    if (draft) void navigate({ pathname, search }, { replace: true, state: null });
    return draft;
  });

  function startDraft({ kind, hit }: ShipDraft) {
    setSelection({ level: hit?.key.slice(3) ?? '', hit });
    setConfirmAction(undefined);
    setSelectedId(undefined);
    if (kind === 'permit') setEditing('new');
    else setReport(kind);
  }

  useEffect(() => {
    let active = true;
    void loadWorkPermits(client).then((snapshot) => {
      if (!active) return;
      setData(snapshot);
      if (!refresh && params.has('vessel')) {
        const vesselId = Number(params.get('vessel'));
        const choice = qhseLocationChoices(snapshot.locations).find(location => location.ids.includes(vesselId));
        const draft = consumeDraft(vesselId);
        if (draft) {
          if (!choice) return setError('Ce navire ne fait plus partie de vos affectations autorisées.');
          setSiteId(choice.id);
          startDraft(draft);
          return;
        }
        if (!choice) return;
        const record = params.has('permit')
          ? snapshot.permits.find(row => row.id === params.get('permit') && choice.ids.includes(row.vessel_id))
          : snapshot.events?.find(row => row.id === params.get('incident') && choice.ids.includes(row.vessel_id));
        setSiteId(choice.id);
        setSelectedId(record?.id);
      }
    }).catch((cause: unknown) => {
      if (active) setError(message(cause));
    });
    return () => { active = false; };
  }, [client, params, refresh]);

  useEffect(() => {
    if (editing || report) {
      editorRef.current?.scrollIntoView?.({ block: 'start' });
      editorRef.current?.querySelector('input')?.focus({ preventScroll: true });
    }
    if (confirmAction) confirmationRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [editing, report, confirmAction]);

  const locations = data?.locations ?? [];
  const choices = qhseLocationChoices(locations);
  const permits = data?.permits ?? [];
  const activePermits = permits.filter(({ status }) => status === 'open' || status === 'paused');
  const drafts = permits.filter(({ status }) => status === 'draft');
  const archives = permits.filter(({ status }) => status === 'closed')
    .sort((a, b) => (b.closed_at ?? '').localeCompare(a.closed_at ?? ''));
  const selected = permits.find(({ id }) => id === selectedId);
  const edited = permits.find(({ id }) => id === editing);
  const permitSite = locations.find(({ id }) => id === selected?.vessel_id);
  const choice = choices.find(({ ids }) => ids.includes(siteId ?? 0)) ?? (selected ? undefined : choices[0]);
  const site = choice ?? permitSite;
  const onSite = (item: { vessel_id: number }) => choice ? choice.ids.includes(item.vessel_id) : item.vessel_id === site?.id;
  const reports = (data?.events ?? []).filter(onSite);
  const filtered = reports.filter((item) => !filter || filter === item.kind);
  const currentReport = reports.find(({ id }) => id === selectedId);
  const mappedPermits = permits.filter((item) => onSite(item) && (item.id === selectedId || item.status === 'open' || item.status === 'paused'));
  const inForm = !!editing || !!report;
  const locationName = (id: number) => locations.find((item) => item.id === id)?.name ?? 'Navire ou site';
  const canSign = permitSite?.can_sign;
  const cannotCreate = busy || !choice || inForm;

  function chooseSite(id: number) {
    if (id === site?.id) return;
    setSelection(undefined);
    setSiteId(id);
    setFilter('');
    setSelectedId(undefined);
    setConfirmAction(undefined);
  }

  function showArchives() {
    const details = archivesRef.current;
    if (!details) return;
    details.open = true;
    details.scrollIntoView?.({ block: 'nearest' });
    details.querySelector('summary')?.focus({ preventScroll: true });
  }

  function select(permit: WorkPermit) {
    setSelection(undefined);
    setSelectedId(permit.id);
    setSiteId(permit.vessel_id);
    setReport(undefined);
    setEditing(undefined);
    setConfirmAction(undefined);
  }

  function cancelEditor() {
    setSelection(undefined);
    setReport(undefined);
    setEditing(undefined);
  }

  function declare(kind: EventKind) {
    setReport(kind);
    setConfirmAction(undefined);
  }

  async function recordEvent(fields: QhseEventValues, media: File[]) {
    if (!choice) return;
    setBusy(true);
    setError('');
    try {
      const row = await saveEvent(client, choice.id, fields);
      // The declaration already exists. On a partial transfer, select it and
      // let the reporter retry only the missing files, never the declaration.
      const failed: string[] = [];
      for (const file of media) {
        try {
          await appendIncidentUpdate(client, row.id, 'media', undefined, file);
        } catch {
          failed.push(file.name);
        }
      }
      if (failed.length) setError('Déclaration enregistrée. Ajoutez à nouveau ces fichiers dans le suivi — ' + failed.join(', '));
      setData((current) => current && {
        ...current,
        events: [row, ...(current.events ?? [])].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)),
      });
      setReport(undefined);
      setFilter('');
      setSelection(undefined);
      setSelectedId(row.id);
    } finally {
      setBusy(false);
    }
  }

  async function save(locationId: number, fields: PermitValues) {
    setBusy(true);
    setError('');
    try {
      const permit = await saveWorkPermit(client, locationId, fields, edited);
      setData((current) => current && {
        ...current,
        permits: [...current.permits.filter(({ id }) => id !== permit.id), permit],
      });
      select(permit);
    } finally {
      setBusy(false);
    }
  }

  async function transition(permit: WorkPermit, action: PermitAction) {
    setBusy(true);
    setError('');
    try {
      await transitionWorkPermit(client, permit, action);
      setConfirmAction(undefined);
      setData(await loadWorkPermits(client));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function removePermit() {
    if (!canDelete || !deleteTarget || busy) return;
    setBusy(true);
    setDeleteError('');
    try {
      await deleteWorkPermit(client, deleteTarget);
      setData((current) => current && {
        ...current,
        permits: current.permits.filter(({ id }) => id !== deleteTarget.id),
      });
      setSelection(undefined);
      setSelectedId(undefined);
      setConfirmAction(undefined);
      setDeleteTarget(undefined);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setDeleteError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  function cancelRemoval() {
    if (busy) return;
    setDeleteTarget(undefined);
    setDeleteError('');
  }

  return (
    <section className="work-permits-module">
      <header className="sp-module-header">
        <div><p className="work-permits-eyebrow">QHSE · À bord et à quai</p><h1>Evènements QHSE</h1></div>
      </header>
      <ModuleRibbon ariaLabel="Commandes des évènements QHSE" singleRow>
        <ModuleRibbonGroup label="Déclarer">
          <ModuleRibbonCommand icon={<Ambulance size={22} aria-hidden="true" />} label="Accident" disabled={cannotCreate} onClick={() => declare('accident')} />
          <ModuleRibbonCommand icon={<CircleAlert size={22} aria-hidden="true" />} label="Presque accident" disabled={cannotCreate} onClick={() => declare('near_miss')} />
          <ModuleRibbonCommand icon={<TriangleAlert size={22} aria-hidden="true" />} label="Situation dangereuse" disabled={cannotCreate} onClick={() => declare('hazard')} />
        </ModuleRibbonGroup>
        <ModuleRibbonGroup label="Registre">
          <ModuleRibbonCommand icon={<Plus size={22} aria-hidden="true" />} label="Nouveau permis" disabled={cannotCreate}
            onClick={() => { setEditing('new'); setConfirmAction(undefined); }} />
          <ModuleRibbonCommand icon={<RefreshCw size={22} aria-hidden="true" />} label="Actualiser" disabled={busy || inForm}
            onClick={() => { setError(''); setRefresh((value) => value + 1); }} />
          <ModuleRibbonCommand icon={<Archive size={22} aria-hidden="true" />} label="Archives" count={archives.length} disabled={busy || (!site && !archives.length) || inForm} onClick={showArchives} />
        </ModuleRibbonGroup>
        {selected && !inForm && <ModuleRibbonGroup label="Permis sélectionné">
          <ModuleRibbonCommand icon={selected.status === 'closed' ? <FileText size={22} aria-hidden="true" /> : <FilePenLine size={22} aria-hidden="true" />}
            label={selected.status === 'closed' ? 'Consulter la fiche' : 'Modifier la fiche et le plan'} disabled={busy}
            onClick={() => { setConfirmAction(undefined); setEditing(selected.id); }} />
          {selected.status === 'draft' && canSign && <ModuleRibbonCommand icon={<Signature size={22} aria-hidden="true" />} label="Signer et ouvrir" disabled={busy} onClick={() => setConfirmAction('sign')} />}
          {selected.status === 'open' && <ModuleRibbonCommand icon={<Pause size={22} aria-hidden="true" />} label="Mettre en pause" disabled={busy} onClick={() => void transition(selected, 'pause')} />}
          {selected.status === 'paused' && <ModuleRibbonCommand icon={<Play size={22} aria-hidden="true" />} label="Reprendre les travaux" disabled={busy} onClick={() => void transition(selected, 'resume')} />}
          {(selected.status === 'open' || selected.status === 'paused') && <ModuleRibbonCommand icon={<CheckCircle2 size={22} aria-hidden="true" />} label="Clôturer le permis" disabled={busy} onClick={() => setConfirmAction('close')} />}
          {canDelete && <ModuleRibbonCommand className="work-permits-delete-command" icon={<Trash2 size={22} aria-hidden="true" />} label="Supprimer le permis" disabled={busy}
            onClick={() => { setConfirmAction(undefined); setDeleteTarget(selected); }} />}
        </ModuleRibbonGroup>}
      </ModuleRibbon>
      {choices.length > 0 && <LiftingVesselFilter
        vessels={choices.map((location) => ({ ...location, name: fleetDisplayName(location), illustration_thumbnail_url: fleetIllustration(location) }))}
        value={choice?.id ?? 0} disabled={busy || inForm} includeYard={choices.some(({ asset_kind }) => asset_kind === 'quay')}
        contextLabel="Evènements QHSE" onChange={chooseSite}
      />}
      <div className="work-permits-page">
        {error && <p className="work-permits-error" role="alert">{error}</p>}
        {!data && !error && <p role="status">Chargement du registre…</p>}
        {data && !choices.length && <p>Aucun navire ni site accessible pour votre affectation.</p>}
        {data && (site || permits.length > 0) && <>
          {site && editing && (editing === 'new' || edited) && <div ref={editorRef}>
            <WorkPermitEditor key={editing} location={edited && permitSite ? permitSite : site} selection={edited ? undefined : selection} permit={edited} busy={busy} onSave={save}
              onCancel={cancelEditor} />
          </div>}
          {report && choice && <div ref={editorRef}>
            <QhseEventEditor kind={report} site={choice} selection={selection} busy={busy} onSave={recordEvent} onCancel={cancelEditor} />
          </div>}
          {!inForm && <>
          <WorkPermitsTimeline
            permits={activePermits.map((permit) => ({
              id: permit.id, title: permit.title, startsAt: permit.starts_at, endsAt: permit.ends_at,
              pausedAt: permit.paused_at, pausedSeconds: permit.paused_seconds,
              location: `${locationName(permit.vessel_id)} · ${permit.zone}`,
            }))}
            selectedId={selectedId}
            onSelect={(id) => {
              const permit = activePermits.find((item) => item.id === id);
              if (permit) select(permit);
            }}
          />
          {site && <section className="sp-panel work-permits-panel" aria-label="Plan des travaux">
            <div className="work-permits-heading">
              <h2>{fleetDisplayName(site)}</h2>
              <span className="work-permits-map-legend">{filtered.length} déclaration{filtered.length > 1 ? 's' : ''} · {activePermits.filter(onSite).length} permis en cours</span>
            </div>
            <QhsePlan key={site.id + ':' + (selectedId ?? '')} vesselId={site.id} name={site.name} selectedId={selectedId} selection={selection} onPrepare={setSelection}
              onCreate={cannotCreate ? undefined : startDraft}
              records={[...mappedPermits, ...filtered]} zones={mappedPermits.flatMap((item) => item.exclusion_zones)}
              onSelect={(id) => {
                const permit = mappedPermits.find((item) => item.id === id);
                if (permit) select(permit);
                else { setSelection(undefined); setSelectedId(id); setConfirmAction(undefined); }
              }} />
            {selection?.hit && site.asset_kind === 'vessel' && visibleModules?.some(module => module.key === 'lsa') &&
              <Link className="secondary-button" to={'/modules/lsa?' + new URLSearchParams({
                vessel: String(site.id), pont: selection.hit.key, repere: selection.hit.name, ...(previewMode ? { preview: '1', maquette: site.name } : {}),
                point: [selection.hit.point.x, selection.hit.point.y, selection.hit.height].join(','),
              })}>Rechercher ce repère dans le registre LSA</Link>}
          </section>}
          {site && currentReport && <section className="sp-panel work-permits-panel" aria-label="Déclaration sélectionnée">
            <IncidentDetail key={refresh} client={client} incident={currentReport} roles={roles} siteName={site.name}
              onChange={(updated) => setData((current) => current && {
                ...current, events: current.events.map((row) => row.id === updated.id ? updated : row),
              })} />
          </section>}
          {selected && !inForm && <section className="sp-panel work-permits-panel" aria-label="Permis sélectionné">
            <div className="work-permits-heading"><h2>{selected.title}</h2><strong>{statusLabel[selected.status]}</strong></div>
            <p>{locationName(selected.vessel_id)} · {selected.zone} · {workPermitChecklistById[selected.permit_type]?.title}</p>
            <p>Début le {dateTime.format(new Date(selected.starts_at))}{selected.ends_at && ` · Fin le ${dateTime.format(new Date(selected.ends_at))}`}</p>
            {selected.captain_signed_at && <p>Signé par {selected.captain_signer_name} le {dateTime.format(new Date(selected.captain_signed_at))}</p>}
            {selected.status === 'draft' && <p>La signature du Capitaine affecté est requise pour ouvrir ce permis.</p>}
            {confirmAction && <div className="work-permits-confirm" ref={confirmationRef}>
              <p>{confirmAction === 'sign' ? 'Confirmez l’ouverture avec votre signature enregistrée.' : 'Confirmez la fin des travaux. L’heure sera enregistrée et le permis sera archivé.'}</p>
              <div className="work-permits-actions">
                <button type="button" disabled={busy} onClick={() => setConfirmAction(undefined)}>Annuler</button>
                <button type="button" disabled={busy} className="work-permits-primary" onClick={() => void transition(selected, confirmAction)}>Confirmer</button>
              </div>
            </div>}
          </section>}
          {site && <section aria-label="Déclarations QHSE" className="sp-panel work-permits-panel">
            <div className="work-permits-heading">
              <h2>Déclarations · {site.name}</h2>
              <select aria-label="Filtrer les déclarations" value={filter} onChange={(event) => {
                setFilter(event.target.value as EventKind | '');
                if (currentReport) { setSelection(undefined); setSelectedId(undefined); }
              }}>
                <option value="">Tous les types</option>
                {Object.entries(eventLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
              </select>
            </div>
            {filtered.length ? <ul className="work-permits-records">{filtered.map((item) => <li key={item.id}>
              <button type="button" aria-pressed={selectedId === item.id} onClick={() => {
                setSelection(undefined);
                setSelectedId(item.id);
                setConfirmAction(undefined);
              }}>{item.title}</button>
              <strong>{eventLabels[item.kind]}</strong>
              <span>{item.zone} · {dateTime.format(new Date(item.occurred_at))} · {treatmentLabels[item.treatment_status]}</span>
            </li>)}</ul> : <p>Aucune déclaration pour cette sélection.</p>}
          </section>}
          <section className="sp-panel work-permits-panel">
            <h2>En attente de signature ({drafts.length})</h2>
            {drafts.length ? <ul className="work-permits-records">{drafts.map((permit) => <li key={permit.id}>
              <button type="button" onClick={() => select(permit)}>{permit.title}</button><span>{locationName(permit.vessel_id)} · {dateTime.format(new Date(permit.starts_at))}</span>
            </li>)}</ul> : <p>Aucun permis en attente.</p>}
          </section>
          <details className="sp-panel work-permits-panel" ref={archivesRef}>
            <summary>Archives · {archives.length} permis clôturé(s)</summary>
            {archives.length ? <ul className="work-permits-records">{archives.map((permit) => <li key={permit.id}>
              <button type="button" onClick={() => select(permit)}>{permit.title}</button><span>{locationName(permit.vessel_id)} · {permit.closed_at && dateTime.format(new Date(permit.closed_at))}</span>
            </li>)}</ul> : <p>Aucun permis clôturé.</p>}
          </details>
          </>}
        </>}
      </div>
      {canDelete && deleteTarget && <AppDialog title="Supprimer le permis ?" eyebrow={deleteTarget.title} size="sm" isBusy={busy} onClose={cancelRemoval}
        icon={<Trash2 size={20} aria-hidden="true" />}
        footer={<div className="app-dialog__actions">
          <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={cancelRemoval}>Annuler</button>
          <button type="button" className="sp-button sp-button--danger" disabled={busy} onClick={() => void removePermit()}>Supprimer définitivement</button>
        </div>}>
        <p>Le permis, ses repères et ses zones d’exclusion seront supprimés définitivement du registre.</p>
        {deleteError && <p className="work-permits-error" role="alert">{deleteError}</p>}
      </AppDialog>}
    </section>
  );
}
