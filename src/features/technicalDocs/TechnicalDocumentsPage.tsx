import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, Ellipsis, ExternalLink, FilePlus2,
  FileText, Folder, FolderOpen, Link2, Pencil, RefreshCw, Search, Ship, Trash2 } from 'lucide-react';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { downloadBlob } from '../../lib/elementPng';
import type { AppShellOutletContext } from '../shell/AppShell';
import { downloadVesselPlan } from '../home/vessels/plans/planFiles';
import { assignPlan, externalPlanUrl } from '../home/vessels/plans/vesselPlanQueries';
import { DocumentDialog, type Action, type Change } from './DocumentDialog';
import { branchKey, fetchLibrary, rowKey, saveDocument, treeRows, type LibraryVessel, type Location, type TreeRow } from './library';
import './technicalDocuments.css';

const countLabel = (n: number) => n + (n === 1 ? ' document' : ' documents');

export default function TechnicalDocumentsPage() {
  const { userId, client, currentPerson, roles, visibleModules, previewMode } = useOutletContext<AppShellOutletContext>();
  const scope = JSON.stringify([userId, currentPerson?.id, roles, visibleModules?.map(item => item.key), previewMode]);
  const manager = roles.some(role => ['admin', 'direction', 'armement'].includes(role));
  return <Library key={scope} client={previewMode ? null : client} manager={manager} />;
}

export function Library({ client, manager }: { client: SupabaseClient | null; manager: boolean }) {
  const [fleet, setFleet] = useState<LibraryVessel[]>();
  const [reload, retry] = useState(0);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(new Set<string>());
  const [selection, select] = useState('');
  const [menu, showMenu] = useState<AppContextMenuPosition>();
  const [dialog, setDialog] = useState<{ action: Action; location: Location }>();
  const [message, notify] = useState('');
  const [error, fail] = useState('');
  const [opening, setOpening] = useState(false);
  const tree = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);

  useEffect(() => {
    let active = true;
    const pending = client ? fetchLibrary(client) : import('./demoLibrary').then(module => module.demoLibrary(manager));
    void pending.then(ships => {
      if (!active) return;
      setFleet(ships);
      const first = ships.find(ship => ship.plans.length) ?? ships[0];
      if (!first) return;
      const category = first.plans[0]?.category;
      setExpanded(new Set([branchKey(first.id), branchKey(first.id, category)]));
      select(branchKey(first.id));
    }).catch(() => { if (active) fail('Chargement impossible. Vérifiez vos accès et actualisez le catalogue.'); });
    return () => { active = false; };
  }, [client, manager, reload]);

  const { rows, branches, total } = treeRows(fleet ?? [], query, expanded);
  const selected = rows.find(row => rowKey(row) === selection);
  const activeKey = selected ? selection : rows[0] && rowKey(rows[0]);
  const canManage = fleet?.some(ship => ship.can_manage);
  const editable = selected?.vessel.can_manage && selected.plan;
  const external = selected?.plan && externalPlanUrl(selected.plan);

  function focusRow(key: string) {
    const button = Array.from(tree.current?.querySelectorAll<HTMLButtonElement>('[role=treeitem]') ?? [])
      .find(node => node.dataset.key === key);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }

  useEffect(() => {
    if (reveal.current && !dialog) {
      reveal.current = false;
      focusRow(selection);
    }
  }, [dialog, selection]);

  function search(value: string) {
    setQuery(value);
    select('');
    notify('');
    if (fleet) setExpanded(new Set(treeRows(fleet, value, new Set()).branches));
  }

  function edit(action: Action) {
    showMenu(undefined);
    const vessel = selected?.vessel.can_manage ? selected.vessel : fleet?.find(ship => ship.can_manage);
    if (!vessel) return;
    if (action === 'add') setDialog({ action, location: { vessel, category: selected?.category } });
    else if (editable) setDialog({ action, location: selected });
  }

  async function save(change: Change) {
    if (!dialog || !fleet) return;
    const { location, action } = dialog;
    const { vessel, plan } = location;
    let key: string;
    let next: LibraryVessel[];
    if (client) {
      if ('element' in change && plan) {
        await assignPlan(client, vessel.id, plan, change.element, change.assigned);
        key = plan.plan_key;
      } else if ('element' in change) throw new Error('Choisissez un document.');
      else key = await saveDocument(client, location, 'fields' in change ? change.fields : undefined);
      try {
        next = await fetchLibrary(client);
      } catch {
        setDialog(undefined);
        setFleet(undefined);
        fail('Modification enregistrée. Actualisez le catalogue pour afficher la nouvelle liste.');
        return;
      }
    } else {
      const demo = await import('./demoLibrary');
      ({ next, key } = demo.changeExample(fleet, location, change));
    }
    const target = 'fields' in change ? change.fields.target : vessel.id;
    const ship = next.find(item => item.id === target);
    const item = ship?.plans.find(doc => doc.plan_key === key);
    const category = item?.category ?? location.category;
    setFleet(next);
    setExpanded(new Set([...expanded, branchKey(target), branchKey(target, category)]));
    select(item && ship ? rowKey({ vessel: ship, plan: item }) :
      branchKey(target, ship?.plans.some(doc => doc.category === category) ? category : undefined));
    setQuery('');
    reveal.current = true;
    setDialog(undefined);
    fail('');
    notify('element' in change ? (change.assigned ? 'Équipement associé.' : 'Affectation retirée.')
      : action === 'delete' ? 'Document supprimé.' : action === 'add' ? 'Document ajouté.' : 'Document mis à jour.');
  }

  async function open(location: Location) {
    showMenu(undefined);
    const { plan, vessel } = location;
    if (!plan || opening) return;
    fail('');
    const url = externalPlanUrl(plan);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    setOpening(true);
    try {
      if (!client) downloadBlob(await (await import('./demoLibrary')).exampleFile(plan), plan.file_name);
      else if (plan.storage_path) await downloadVesselPlan(client, vessel.id, plan.storage_path, plan.file_name);
    } catch { fail('Téléchargement impossible. Vérifiez vos accès et réessayez.'); }
    finally { setOpening(false); }
  }

  function toggle(key: string) {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpanded(next);
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, row: TreeRow, index: number) {
    const key = rowKey(row);
    const expandedRow = expanded.has(key);
    let next: string | undefined;
    switch (event.key) {
      case 'ArrowDown': next = rows[index + 1] && rowKey(rows[index + 1]); break;
      case 'ArrowUp': next = rows[index - 1] && rowKey(rows[index - 1]); break;
      case 'Home': next = rowKey(rows[0]); break;
      case 'End': next = rowKey(rows[rows.length - 1]); break;
      case 'ArrowRight':
        if (!row.plan && row.count && !expandedRow) toggle(key);
        else if (rows[index + 1]?.parent === key) next = rowKey(rows[index + 1]);
        break;
      case 'ArrowLeft':
        if (expandedRow) toggle(key);
        else next = row.parent;
        break;
      case 'Enter':
        if (row.plan) void open(row);
        else toggle(key);
        break;
      case 'F2': if (row.plan) edit('edit'); break;
      case 'Delete': if (row.plan) edit('delete'); break;
      default: return;
    }
    event.preventDefault();
    if (next) { select(next); focusRow(next); }
  }

  return <section className="td-library" aria-labelledby="td-title">
    <header>
      <h1 id="td-title">Plans &amp; Documentation Technique</h1>
      <p>{!client ? 'Démonstration · Les modifications restent dans cette page.' :
        'Retrouvez les plans et les manuels par navire, catégorie ou équipement.'}</p>
    </header>
    <ModuleRibbon ariaLabel="Commandes de la bibliothèque" singleRow>
      <ModuleRibbonGroup label="Documents">
        {canManage && <ModuleRibbonCommand label="Ajouter" icon={<FilePlus2 />} onClick={() => edit('add')} />}
        <ModuleRibbonCommand label="Ouvrir" icon={external ? <ExternalLink /> : <Download />} disabled={!selected?.plan || opening}
          onClick={() => selected && void open(selected)} />
        {canManage && <>
          <ModuleRibbonCommand label="Modifier" icon={<Pencil />} title="Renommer, déplacer ou remplacer le fichier" disabled={!editable} onClick={() => edit('edit')} />
          <ModuleRibbonCommand label="Affecter" icon={<Link2 />} disabled={!editable} onClick={() => edit('assign')} />
          <ModuleRibbonCommand label="Supprimer" icon={<Trash2 />} disabled={!editable} onClick={() => edit('delete')} />
        </>}
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Affichage">
        <ModuleRibbonCommand label="Tout déplier" icon={<ChevronsUpDown />} disabled={!branches.length} onClick={() => setExpanded(new Set(branches))} />
        <ModuleRibbonCommand label="Tout replier" icon={<ChevronsDownUp />} disabled={!expanded.size} onClick={() => {
          setExpanded(new Set()); select(selected ? branchKey(selected.vessel.id) : '');
        }} />
        <ModuleRibbonCommand label="Actualiser" icon={<RefreshCw />} disabled={!fleet && !error} onClick={() => {
          notify(''); fail(''); setQuery(''); setFleet(undefined); retry(value => value + 1);
        }} />
      </ModuleRibbonGroup>
    </ModuleRibbon>
    {error && <p role="alert">{error}</p>}
    {!fleet && !error && <p role="status">Chargement de la bibliothèque…</p>}
    {fleet && <div className="td-panel">
      <div className="td-tools">
        <label><Search size={18} aria-hidden /><input type="search" aria-label="Rechercher dans les documents"
          placeholder="Navire, catégorie, document, équipement…" value={query} onChange={event => search(event.target.value)} /></label>
        <span role="status">{message && <strong><Check size={16} aria-hidden />{message}</strong>}
          {countLabel(total)}{!canManage && fleet.length > 0 && ' · Lecture seule'}</span>
      </div>
      <div className="td-columns" aria-hidden><span>Nom</span><span>Équipements associés</span></div>
      <div ref={tree} className="td-tree" role="tree" aria-label="Documents par navire et catégorie">
        {rows.map((row, i) => {
          const key = rowKey(row);
          const { vessel, category, plan, links } = row;
          const name = plan?.title ?? category ?? vessel.name;
          const accessibleName = row.fileLabel ? name + ' · ' + row.fileLabel : name;
          const isOpen = expanded.has(key);
          const Icon = plan ? FileText : !category ? Ship : isOpen ? FolderOpen : Folder;
          const level = plan ? 3 : category ? 2 : 1;
          const context = (x: number, y: number) => { select(key); showMenu({ x, y }); };
          return <div key={key} role="none" className={'td-row td-level-' + level + (selection === key ? ' is-selected' : '')}>
            <button type="button" role="treeitem" aria-level={level} data-key={key} aria-label={accessibleName}
              aria-selected={selection === key} tabIndex={activeKey === key ? 0 : -1}
              aria-expanded={!plan && row.count ? isOpen : undefined} title={plan?.file_name ?? name}
              onKeyDown={event => keyboard(event, row, i)}
              onFocus={() => select(key)}
              onClick={() => { select(key); notify(''); if (!plan && row.count) toggle(key); }}
              onDoubleClick={() => plan && void open(row)}
              onContextMenu={event => {
                if (!plan) return;
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                context(event.clientX || rect.left + 40, event.clientY || rect.top);
              }}>
              <span className="td-name">
                {!plan && <ChevronRight className="td-arrow" size={16} visibility={row.count ? 'visible' : 'hidden'} aria-hidden />}
                <Icon size={18} className="td-icon" aria-hidden />
                <span>{name}{row.fileLabel && <small className="td-file-label">{row.fileLabel}</small>}</span>
                {!plan && <small>{row.count}</small>}
              </span>
              {plan && links.length > 0 && <span className="td-associated"><Link2 size={15} aria-hidden />
                {links.map(link => link.element_name).join(' · ')}</span>}
            </button>
            {plan && <button className="td-more" type="button" tabIndex={activeKey === key ? 0 : -1}
              aria-haspopup="menu" aria-label={'Actions de ' + accessibleName} onClick={event => {
                const rect = event.currentTarget.getBoundingClientRect();
                context(rect.right, rect.bottom);
              }}><Ellipsis size={18} /></button>}
          </div>;
        })}
      </div>
      {!rows.length && <p>{fleet.length ? 'Aucun document ne correspond à la recherche.' : 'Aucun navire accessible pour votre compte.'}</p>}
    </div>}
    {menu && selected?.plan && <AppContextMenu label="Actions du document" position={menu}
      onClose={() => { showMenu(undefined); focusRow(selection); }}>
      <AppContextMenuItem onSelect={() => void open(selected)}>{external ? 'Ouvrir dans Google Drive' : 'Télécharger'}</AppContextMenuItem>
      {editable && <>
        <AppContextMenuItem onSelect={() => edit('edit')}>Renommer, déplacer ou remplacer</AppContextMenuItem>
        <AppContextMenuItem onSelect={() => edit('assign')}>Affecter à un équipement</AppContextMenuItem>
        <AppContextMenuItem danger onSelect={() => edit('delete')}>Supprimer</AppContextMenuItem>
      </>}
    </AppContextMenu>}
    {dialog && <DocumentDialog {...dialog} fleet={fleet!} client={client} onClose={() => {
      setDialog(undefined); focusRow(selection);
    }} onSave={save} />}
  </section>;
}
