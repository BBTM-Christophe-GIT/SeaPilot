import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Download, FileCheck2, LifeBuoy, Package, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { AppDialog } from '../../components/AppDialog';
import type { AppShellOutletContext } from '../shell/AppShell';
import type { RoleKey } from '../permissions/roles';
import { useVesselExpiryCounts } from '../fleet/useVesselExpiryCounts';
import { LiftingVesselFilter } from '../lifting/LiftingVesselFilter';
import { formatLiftingDate, liftingDeadline, type LiftingVessel } from '../lifting/liftingModel';
import { LiftingDueBadge, useLiftingToday } from '../lifting/LiftingLifecycle';
import { saveLiftingBlob } from '../lifting/liftingPdf';
import { LsaItemForm } from './LsaItemForm';
import { LsaExpiryForm } from './LsaExpiryForm';
import { LsaCatalogDialog } from './LsaCatalogDialog';
import { blankLsaDraft, canAddLsaItem, canManageLsaCatalog, categorizeLsaItems, compareLsaNames, lsaTypeKey, lsaVersionStatus, matchesLsaItem, type LsaCatalog, type LsaItem } from './lsaModel';
import { deleteLsaItem, downloadLsaDocument, fetchLsaCatalog, fetchLsaCreateAccess, fetchLsaRegister, fetchLsaVesselExpiryCounts, fetchLsaVessels, saveLsaItem, saveLsaPosition, updateLsaItemExpiry } from './lsaQueries';
import { createLsaPreviewClient } from './lsaPreview';
import { findLsaTarget, lsaLocations, lsaPlans, matchesLsaVessel, type LsaLocation } from './lsaLocations';
import { LsaPlanDialog } from './LsaPlanDialog';
import { LsaGallery } from './LsaGallery';
import { itemModel } from './lsaEquipment';
import { modelKeys, type LsaModel } from './lsaModels';
import { fetchCabinets, saveCabinet, type PlanEntry } from './lsaCabinets';
import { demoFleetVessels } from '../lifting/liftingPreview';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import '../lifting/lifting.css';
import '../lifting/liftingNavigation.css';
import './lsa.css';

const emptyRegister = { items: [], versions: [], events: [] } as Awaited<ReturnType<typeof fetchLsaRegister>>;
const messageOf = (error: unknown) => error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Impossible de charger le registre LSA. Réessayez.';

// One transparent atlas for all rows, in the same order as the 3D gallery.
function LsaThumbnail({ kind }: { kind: LsaModel }) {
  const index = kind === 'unknown' ? modelKeys.length : modelKeys.indexOf(kind);
  const x = (index % 8) * 100 / 7;
  const y = Math.floor(index / 8) * 100 / 4;
  return <span aria-hidden="true" className="lsa-thumbnail" style={{ backgroundPosition: x + '% ' + y + '%' }} />;
}

export function LsaPage({ client, roles }: { client?: SupabaseClient; roles?: RoleKey[] }) {
  const context = useOutletContext<AppShellOutletContext | undefined>();
  const [searchParams] = useSearchParams();
  // The QHSE demonstration and LSA demonstration do not share vessel IDs.
  const demoName = context?.previewMode && searchParams.get('maquette');
  const vesselParameter = demoName ? demoFleetVessels.find(entry => fleetCatalogName(entry.name) === fleetCatalogName(demoName))?.id ?? 0
    : Number(searchParams.get('vessel'));
  const itemParameter = Number(searchParams.get('item'));
  const linkedVesselId = Number.isSafeInteger(vesselParameter) && vesselParameter > 0 ? vesselParameter : null;
  const linkedItemId = Number.isSafeInteger(itemParameter) && itemParameter > 0 ? itemParameter : null;
  const linkedPart = searchParams.get('repere');
  const linkedDeck = searchParams.get('pont');
  const linkedPoint = searchParams.get('point');
  const linkKey = `${linkedVesselId || ''}:${linkedItemId || ''}:${linkedDeck || ''}:${linkedPart || ''}:${linkedPoint || ''}`;
  const openedPlanLink = useRef<string | null>(null);
  const selectedVesselLink = useRef<string | null>(null);
  const openedItemLink = useRef<string | null>(null);
  const revealedItemLink = useRef<string | null>(null);
  const [openItemIds, setOpenItemIds] = useState<Set<number>>(() => new Set());
  const [preview] = useState(() => createLsaPreviewClient(!!context?.previewMode && searchParams.get('modeles') === '1'));
  const db = client || (context?.previewMode ? preview : context?.client) || supabase;
  const profileRoles = roles || context?.roles || [];
  const canAddItem = canAddLsaItem(profileRoles);
  const canManageCatalog = canManageLsaCatalog(profileRoles);
  const canPlace = profileRoles.includes('admin');
  const [catalog, setCatalog] = useState<LsaCatalog>({ types: [], designations: [] });
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [vessels, setVessels] = useState<LiftingVessel[]>([]);
  const [vesselId, setVesselId] = useState(context?.liftingVesselId || 0);
  const [register, setRegister] = useState(emptyRegister);
  const [fittings, setFittings] = useState<PlanEntry[]>([]);
  const [fittingsFailed, setFittingsFailed] = useState(false);
  const [loadedRegisterVesselId, setLoadedRegisterVesselId] = useState<number | null>(null);
  const [addAccess, setAddAccess] = useState({ vesselId: 0, allowed: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const loadExpiryCounts = useCallback((date: string) => fetchLsaVesselExpiryCounts(db, date), [db]);
  const vesselExpiry = useVesselExpiryCounts(loadExpiryCounts, refresh);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [year, setYear] = useState('');
  const [view, setView] = useState<'inventory' | 'reports'>('inventory');
  const [editor, setEditor] = useState<{ item?: LsaItem } | null>(null);
  const [expiryItem, setExpiryItem] = useState<LsaItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<LsaItem | null>(null);
  const [plan, setPlan] = useState<{ id: number; index: number }>();
  const [gallery, setGallery] = useState<number | 'all' | null>(() =>
    context?.previewMode && searchParams.get('modeles') === '1' ? 'all' : null);
  const dialogOpen = !!editor || !!expiryItem || !!deleteItem || catalogOpen || !!plan || gallery !== null;
  const canActOnItems = canAddItem && !loading && addAccess.vesselId === vesselId && addAccess.allowed;
  const today = useLiftingToday();
  const { versions, events } = register;
  const items = useMemo(() => categorizeLsaItems(register.items, catalog), [register.items, catalog]);
  const vessel = vessels.find(entry => entry.id === vesselId);
  const planAvailable = !!vessel && loadedRegisterVesselId === vessel.id && lsaPlans.has(fleetCatalogName(vessel.name));
  const planItems = useMemo<PlanEntry[]>(() => vessel && planAvailable
    ? [...items, ...fittings].filter(item => matchesLsaVessel(vessel, item)) : [], [vessel, planAvailable, items, fittings]);
  const locations = useMemo(() => planAvailable && vessel ? lsaLocations(vessel, planItems, catalog) : new Map<number, LsaLocation>(),
    [planAvailable, vessel, planItems, catalog]);
  const galleryItem = items.find(row => gallery === row.id);
  const firstLocation = locations.keys().next().value ?? (canPlace ? planItems[0]?.id : undefined);
  const scopes = items.flatMap(item => locations.get(item.id)?.scope ?? []);
  const cabinet = planItems.find(row => row.cabinet);
  const groups = [...new Map([
    ...catalog.types.map((type) => [lsaTypeKey(type.id), { key: lsaTypeKey(type.id), name: type.name }] as const),
    ...items.map((item) => [item.category_key, { key: item.category_key, name: item.category_label }] as const),
  ]).values()].sort(compareLsaNames);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    Promise.all([fetchLsaVessels(db), fetchLsaCatalog(db)]).then(([loaded, loadedCatalog]) => {
      if (cancelled) return;
      setVessels(loaded); setCatalog(loadedCatalog);
      setVesselId((current) => loaded.some((vessel) => vessel.id === current) ? current : (loaded.find((vessel) => vessel.acronym === 'SUR')?.id || loaded[0]?.id || 0));
      if (!loaded.length) { setRegister(emptyRegister); setLoading(false); }
    }).catch((reason) => { if (!cancelled) { setError(messageOf(reason)); setLoading(false); } });
    return () => { cancelled = true; };
  }, [db, refresh]);

  useEffect(() => {
    let cancelled = false;
    setRegister(emptyRegister); setLoadedRegisterVesselId(null); setError(''); setPlan(undefined);
    if (!vesselId) return;
    setLoading(true);
    Promise.all([fetchLsaRegister(db, vesselId), canAddItem ? fetchLsaCreateAccess(db, vesselId) : Promise.resolve(false)]).then(([loaded, allowed]) => {
      if (!cancelled) { setRegister(loaded); setLoadedRegisterVesselId(vesselId); setAddAccess({ vesselId, allowed }); }
    })
      .catch((reason) => { if (!cancelled) setError(messageOf(reason)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [db, vesselId, refresh, canAddItem]);

  useEffect(() => {
    let active = true;
    setFittings([]);
    setFittingsFailed(false);
    if (vessel && planAvailable && fleetCatalogName(vessel.name) === 'LANDEMER') {
      void fetchCabinets(db, vessel).then(rows => {
        if (active) setFittings(rows);
      }).catch(() => { if (active) setFittingsFailed(true); });
    }
    return () => { active = false; };
  }, [db, vessel, planAvailable, refresh]);

  useEffect(() => {
    if (!linkedVesselId) {
      selectedVesselLink.current = null;
      return;
    }
    if (selectedVesselLink.current === linkKey) return;
    if (!vessels.some((vessel) => vessel.id === linkedVesselId)) return;
    selectedVesselLink.current = linkKey;
    setVesselId(linkedVesselId);
    setQuery(''); setCategory(''); setYear(''); setView('inventory');
  }, [linkKey, linkedVesselId, vessels]);

  useEffect(() => {
    if (!linkedPart || !linkedDeck || !linkedVesselId || linkedItemId) { openedPlanLink.current = null; return; }
    if (openedPlanLink.current === linkKey || loading || vesselId !== linkedVesselId || !planAvailable) return;
    if (vessel && fleetCatalogName(vessel.name) === 'LANDEMER' && !cabinet && !fittingsFailed) return;
    openedPlanLink.current = linkKey;
    const [x, y, height] = (linkedPoint ?? '').split(',').map(Number);
    const match = findLsaTarget(locations, { name: linkedPart, key: linkedDeck, point: { x, y }, height });
    if (match) { setPlan(match); return; }
    setNotice('Aucune fiche LSA accessible ne correspond à ce repère.');
  }, [linkedPart, linkedDeck, linkedPoint, linkedVesselId, linkedItemId, linkKey, loading, vesselId, vessel, planAvailable, locations, cabinet, fittingsFailed]);

  useEffect(() => {
    if (!linkedItemId) {
      openedItemLink.current = null;
      revealedItemLink.current = null;
      return;
    }
    if (loading || loadedRegisterVesselId !== vesselId || openedItemLink.current === linkKey) return;
    if (linkedVesselId && (vesselId !== linkedVesselId || !vessels.some((vessel) => vessel.id === linkedVesselId))) return;
    const item = register.items.find((record) => record.id === linkedItemId && record.vessel_id === vesselId);
    openedItemLink.current = linkKey;
    setOpenItemIds(new Set(item ? [item.id] : []));
    setQuery(''); setCategory(''); setYear(''); setView('inventory');
  }, [linkKey, linkedItemId, linkedVesselId, loadedRegisterVesselId, loading, register.items, vesselId, vessels]);

  useEffect(() => {
    if (!linkedItemId || !openItemIds.has(linkedItemId) || revealedItemLink.current === linkKey) return;
    document.getElementById(`lsa-item-${linkedItemId}`)?.scrollIntoView?.({ block: 'center' });
    revealedItemLink.current = linkKey;
  }, [linkKey, linkedItemId, openItemIds]);

  const filtered = items.filter((item) => matchesLsaItem(item, query, category));
  const filteredIds = new Set(filtered.map((item) => item.id));
  const reports = versions.filter((version) => filteredIds.has(version.certificate_id) && (!year || (version.issued_on || version.created_at).startsWith(year)));
  const years = [...new Set(versions.map((version) => (version.issued_on || version.created_at).slice(0, 4)))].sort().reverse();
  const fileCount = versions.length + items.filter((item) => item.storage_path && !versions.some((version) => version.storage_path === item.storage_path)).length;

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  }

  return <section className="lifting-page lsa-page">
    <header className="lifting-heading"><div><p className="lifting-eyebrow">LSA · ÉQUIPEMENTS DE SAUVETAGE</p><h1>Registre LSA</h1><p>Les équipements de sauvetage, leurs échéances et leurs documents de contrôle.</p></div><LifeBuoy size={32} aria-hidden="true" /></header>
    <LiftingVesselFilter vessels={vessels} value={vesselId} includeYard={false} disabled={busy || dialogOpen} expiryCounts={vesselExpiry.counts} expiryLoading={vesselExpiry.loading} onChange={(id) => {
      setVesselId(id); context?.setLiftingVesselId?.(id); setQuery(''); setCategory(''); setYear(''); setNotice('');
    }} />
    {vesselExpiry.error && <div className="lifting-error" role="alert">Compteurs d’échéance indisponibles : {String(vesselExpiry.error)}<button type="button" onClick={() => void vesselExpiry.refreshCounts()}>Réessayer les compteurs</button></div>}
    {error && !dialogOpen && <div className="lifting-error" role="alert">{error}<button onClick={() => setRefresh((value) => value + 1)}>Recharger</button></div>}
    {notice && <p className="lifting-notice" role="status">{notice}</p>}
    <div className="lifting-summary">
      <div><strong>{items.length}</strong><span>matériels en inventaire</span></div>
      <div><strong>{items.filter((item) => liftingDeadline(item.expires_on, today, 90)).length}</strong><span>échéances à suivre</span></div>
      <div><strong>{fileCount}</strong><span>documents de contrôle</span></div>
    </div>
    <div className="lifting-content">
      <div className="lifting-content-heading">
        <div className="lifting-view-switch" role="group" aria-label="Vue du registre">
          <button type="button" aria-label="Inventaire" aria-pressed={view === 'inventory'} onClick={() => setView('inventory')}><Package size={22} /><span><strong>Inventaire</strong><small>Matériels et équipements</small></span><b>{loading ? '…' : items.length}</b></button>
          <button type="button" aria-label="Documents de contrôle" aria-pressed={view === 'reports'} onClick={() => setView('reports')}><FileCheck2 size={22} /><span><strong>Documents de contrôle</strong><small>Versions et historique</small></span><b>{loading ? '…' : fileCount}</b></button>
        </div>
        <button type="button" className="secondary-button" disabled={busy || loading} onClick={() => setGallery('all')}>Modèles 3D</button>
        {canManageCatalog && <button className="secondary-button" disabled={busy || loading} onClick={() => setCatalogOpen(true)}>Gérer les désignations</button>}
        {canAddItem && view === 'inventory' && <button className="secondary-button" disabled={busy || loading || !vesselId || addAccess.vesselId !== vesselId || !addAccess.allowed} onClick={() => { setError(''); setEditor({}); }}><Plus size={17} /> Ajouter un matériel</button>}
      </div>
      <div className="lifting-filter lifting-register-filters" role="search" aria-label="Filtres — registre LSA">
        <label>Type d’équipement<select aria-label="Type d’équipement" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Tous les types</option>{groups.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}</select></label>
        <label className="lifting-search"><Search size={17} /><input aria-label="Rechercher un matériel" placeholder="Mot-clé, identifiant, numéro de série…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <span className="lifting-filter-count" role="status">{filtered.length} / {items.length} matériels affichés</span>
        {(query || category || year) && <button className="secondary-button" onClick={() => { setQuery(''); setCategory(''); setYear(''); }}>Réinitialiser les filtres</button>}
      </div>
      {loading ? <p className="lifting-empty" role="status">Chargement du registre…</p> : view === 'inventory' ? <>
        {linkedPart && linkedVesselId && !vessels.some(entry => entry.id === linkedVesselId) &&
          <p role="status" className="lifting-error">Navire demandé indisponible dans ce registre. Les fiches ci-dessous concernent le navire sélectionné.</p>}
        {planAvailable && fittingsFailed && <p role="status">Positions des coffrets indisponibles. Le plan affiche leurs emplacements d’origine.</p>}
        {planAvailable && planItems.length > 0 && <div className="lsa-plan-summary">
          <span>Individuel ({scopes.filter(scope => scope === 'equipment').length})
            {' · '}Zone ({scopes.filter(scope => scope === 'room').length})
            {' · '}Groupe ({scopes.filter(scope => scope === 'group').length})
            {' · '}À confirmer ({items.length - scopes.length})</span>
          {cabinet && <button className="secondary-button" type="button" disabled={busy}
            onClick={() => setPlan({ id: cabinet.id, index: 0 })}>Coffrets incendie</button>}
          {firstLocation !== undefined && <button className="secondary-button" type="button" disabled={busy}
            onClick={() => setPlan({ id: firstLocation, index: 0 })}>Repères 3D</button>}
        </div>}
        {!filtered.length && <p className="lifting-empty">{query || category ? 'Aucun matériel ne correspond aux filtres.' : 'Aucun matériel LSA dans cet inventaire.'}</p>}
        {groups.map((group) => {
          const rows = filtered.filter((item) => item.category_key === group.key);
          return !!rows.length && <section key={group.key} className="lifting-accessory-group" aria-label={group.name}>
            <header><h3>{group.name}</h3><strong>{rows.length} matériel{rows.length > 1 ? 's' : ''}</strong></header>
            <div className="lifting-item-list">{rows.map((item) => <article id={`lsa-item-${item.id}`} key={item.id} className={`lifting-item ${liftingDeadline(item.expires_on, today, 90)}`}>
              <button type="button" className="lsa-item-model" disabled={busy}
                aria-label={'Modèle 3D ' + (item.document_title || item.title) + ' · ID ' + item.id}
                title={'Agrandir · ' + (item.document_title || item.title)} onClick={() => setGallery(item.id)}>
                <LsaThumbnail kind={itemModel(item, catalog, locations.get(item.id)?.extinguisherSlots?.[0])} />
                <span className="lifting-id">{item.id}</span>
              </button>
              <div className="lifting-item-main">
                <div className="lifting-item-title"><small>{item.category_label}</small><h3>{item.document_title || item.title}</h3></div>
                <div className="lifting-item-metadata"><p>{[item.brand, item.model, item.serial_number && `N° de série : ${item.serial_number}`].filter(Boolean).join(' · ')}</p><LiftingDueBadge alertDays={90} date={item.expires_on} today={today} />{!item.expires_on && <p>Échéance non renseignée</p>}</div>
                <details className="lsa-details" open={openItemIds.has(item.id)} onToggle={(event) => {
                  const isOpen = event.currentTarget.open;
                  setOpenItemIds((current) => {
                    if (current.has(item.id) === isOpen) return current;
                    const next = new Set(current);
                    if (isOpen) next.add(item.id); else next.delete(item.id);
                    return next;
                  });
                }}><summary>Détails et historique</summary>
                  <dl><div><dt>Marque</dt><dd>{item.brand || 'Non renseignée'}</dd></div><div><dt>Modèle</dt><dd>{item.model || 'Non renseigné'}</dd></div><div><dt>Numéro de série</dt><dd>{item.serial_number || 'Non renseigné'}</dd></div><div><dt>Notes</dt><dd>{item.notes || 'Aucune'}</dd></div>{item.original_designation && item.original_designation !== item.document_title && <div><dt>Désignation d’origine</dt><dd>{item.original_designation}</dd></div>}</dl>
                  {versions.filter((version) => version.certificate_id === item.id).map((version) => <p key={version.id}>Version {version.version_no} · {lsaVersionStatus(version.status)} · {version.normalized_file_name}<button className="secondary-button" disabled={busy} onClick={() => void act(async () => saveLiftingBlob(await downloadLsaDocument(db, version), version.normalized_file_name))}><Download size={16} /> Télécharger</button></p>)}
                  {events.filter((event) => event.certificate_id === item.id).map((event) => <p key={event.id}>{formatLiftingDate(event.created_at.slice(0, 10))} · {event.event_type === 'version_uploaded' ? 'Document déposé' : event.event_type === 'metadata_updated' ? 'Fiche mise à jour' : event.event_type}{event.notes && ` · ${event.notes}`}{event.provider_name && ` · ${event.provider_name}`}{event.planned_on && ` · Contrôle prévu : ${formatLiftingDate(event.planned_on)}`}{event.visit_location && ` · ${event.visit_location}`}</p>)}
                  {!versions.some((version) => version.certificate_id === item.id) && !item.storage_path && <p>Aucun document associé.</p>}
                </details>
              </div>
              {(planAvailable || item.storage_path || canAddItem) && <div className="lsa-item-actions">
                {planAvailable && (locations.has(item.id)
                  ? <button className="secondary-button lsa-locate" type="button" disabled={busy}
                    aria-label={'Voir en 3D ' + (item.document_title || item.title)}
                    onClick={() => setPlan({ id: item.id, index: 0 })}>
                    Voir en 3D · {locations.get(item.id)?.scope === 'group' ? 'Groupe' : locations.get(item.id)?.scope === 'room' ? 'Zone' : 'Équipement'}
                  </button>
                  : canPlace && !matchesLsaVessel(vessel, item) ? <small className="lsa-unlocated">Nom du navire à vérifier avant placement</small>
                  : canPlace ? <button className="secondary-button lsa-locate" type="button" disabled={busy}
                    aria-label={'Placer en 3D ' + (item.document_title || item.title)}
                    onClick={() => setPlan({ id: item.id, index: 0 })}>Placer en 3D</button>
                    : <small className="lsa-unlocated">Emplacement à confirmer</small>)}
                {canAddItem && <>
                  <button className="secondary-button" aria-label={`Mettre à jour ${item.document_title}`} title="Mettre à jour" disabled={busy || !canActOnItems} onClick={() => { setError(''); setExpiryItem(item); }}><RefreshCw size={16} /> <span>Mettre à jour</span></button>
                  <button className="lifting-icon-button" title="Modifier" aria-label={`Modifier ${item.document_title}`} disabled={busy || !canActOnItems} onClick={() => { setError(''); setEditor({ item }); }}><Pencil size={17} /></button>
                  <button className="lifting-icon-button is-danger" title="Supprimer" aria-label={`Supprimer ${item.document_title}`} disabled={busy || !canActOnItems} onClick={() => { setError(''); setDeleteItem(item); }}><Trash2 size={17} /></button>
                </>}
                {item.storage_path && <button className="lifting-icon-button" aria-label={`Télécharger ${item.document_title}`} disabled={busy} onClick={() => void act(async () => saveLiftingBlob(await downloadLsaDocument(db, item), item.file_name || `${item.document_title}.pdf`))}><Download size={18} /></button>}
              </div>}
            </article>)}</div>
          </section>;
        })}
      </> : <>
        <div className="lifting-filter"><label>Année<select aria-label="Année" value={year} onChange={(event) => setYear(event.target.value)}><option value="">Toutes les années</option>{years.map((value) => <option key={value}>{value}</option>)}</select></label></div>
        {!reports.length && <p className="lifting-empty">Aucun document de contrôle pour cette sélection.</p>}
        {reports.map((version) => <article className={`lifting-report-row ${liftingDeadline(version.expires_on, today, 90)}`} key={version.id}><FileCheck2 /><div><h3>{version.normalized_file_name}</h3><p>Version {version.version_no} · Émission : {formatLiftingDate(version.issued_on || '')}</p><LiftingDueBadge alertDays={90} date={version.expires_on} today={today} /></div><span className="lifting-status">{lsaVersionStatus(version.status)}</span><button className="lifting-icon-button" disabled={busy} aria-label={`Télécharger ${version.normalized_file_name}`} onClick={() => void act(async () => saveLiftingBlob(await downloadLsaDocument(db, version), version.normalized_file_name))}><Download size={18} /></button></article>)}
      </>}
    </div>
    {(gallery === 'all' || galleryItem) && <LsaGallery vessels={vessels} vessel={vessel} items={planItems} item={galleryItem}
      catalog={catalog} locations={locations} onVessel={id => { setVesselId(id); setQuery(''); setYear(''); setCategory(''); }}
      onClose={() => setGallery(null)} onPlan={galleryItem && planItems.includes(galleryItem) && (canPlace || locations.has(galleryItem.id))
        ? index => { setGallery(null); setPlan({ id: galleryItem.id, index }); } : undefined} />}
    {plan && vessel && planAvailable &&
      <LsaPlanDialog vessel={vessel.name} items={planItems} locations={locations} initial={plan} catalog={catalog}
        onSave={canPlace ? async (item, slot, position) => {
          if (item.cabinet) {
            const updated = await saveCabinet(db, item, position);
            setFittings(current => current.map(row => row.id === item.id && row.vessel_id === item.vessel_id ? updated : row));
            return;
          }
          const record = items.find(row => row.id === item.id && row.vessel_id === item.vessel_id);
          if (!record) throw new Error('Fiche introuvable. Rechargez le registre.');
          const change = await saveLsaPosition(db, record, slot, position);
          setRegister(current => ({
            ...current, items: current.items.map(row => row.id === item.id && row.vessel_id === item.vessel_id
              ? { ...row, ...change } : row),
          }));
        } : undefined}
        onClose={() => setPlan(undefined)} onOpenItem={(id) => {
          setPlan(undefined); setQuery(''); setCategory(''); setView('inventory');
          setOpenItemIds(current => new Set([...current, id]));
          requestAnimationFrame(() => {
            const row = document.getElementById('lsa-item-' + id);
            row?.querySelector('summary')?.focus({ preventScroll: true });
            row?.scrollIntoView?.({ block: 'center' });
          });
        }} />}
    {editor && <LsaItemForm item={editor.item} client={db} vesselId={vesselId} catalog={catalog} initial={editor.item || blankLsaDraft()} busy={busy} error={error} onClose={() => { setEditor(null); setError(''); }} onSave={(draft) => void act(async () => {
      await saveLsaItem(db, vesselId, draft, editor.item); setEditor(null); setRefresh((value) => value + 1); setNotice('Matériel LSA enregistré.');
    })} />}
    {expiryItem && <LsaExpiryForm item={expiryItem} busy={busy} error={error} onClose={() => { setExpiryItem(null); setError(''); }} onSave={(expiresOn) => void act(async () => {
      await updateLsaItemExpiry(db, expiryItem, expiresOn); setExpiryItem(null); setRefresh((value) => value + 1); setNotice('Échéance LSA mise à jour.');
    })} />}
    {deleteItem && <AppDialog title="Supprimer le matériel LSA" size="sm" isBusy={busy} onClose={() => { setDeleteItem(null); setError(''); }}
      footer={<><button type="button" className="secondary-button" disabled={busy} onClick={() => { setDeleteItem(null); setError(''); }}>Annuler</button><button type="button" className="primary-button lifting-delete-button" disabled={busy} onClick={() => void act(async () => {
        await deleteLsaItem(db, deleteItem); setDeleteItem(null); setRefresh((value) => value + 1); setNotice('Matériel LSA supprimé.');
      })}>{busy ? 'Suppression…' : 'Supprimer'}</button></>}>
      <p>Confirmer la suppression de <strong>{deleteItem.document_title || deleteItem.title}</strong> du registre ?</p>
      {error && <p className="lifting-error" role="alert">{error}</p>}
    </AppDialog>}
    {catalogOpen && <LsaCatalogDialog client={db} catalog={catalog} onChange={setCatalog} onClose={() => { setCatalogOpen(false); setRefresh((value) => value + 1); }} />}
  </section>;
}
