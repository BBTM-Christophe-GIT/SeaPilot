import type { SupabaseClient } from '@supabase/supabase-js';
import { Box, ExternalLink, Files, Link2, Unlink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppDialog } from '../../../../components/AppDialog';
import { elementId, planSections, type PlanElement } from './planElements';
import { assignPlan, createSchematic, filterPlans, listVesselPlans, type PlanCatalogue, type VesselPlan } from './vesselPlanQueries';
import { SchematicPreview, schematicOptions } from './SchematicPreview';
import './vesselPlans.css';

interface PanelProps {
  client: SupabaseClient;
  vesselId: number;
  vesselName?: string;
  elements: PlanElement[];
}

interface ElementDialog {
  initial: PlanElement;
  onClose(): void;
}

export function VesselPlansPanel(props: PanelProps) {
  return <PlansView key={props.vesselId} {...props} />;
}

export default function VesselPlansDialog({ client, vesselId, ...dialog }: Pick<PanelProps, 'client' | 'vesselId'> & ElementDialog) {
  return <PlansView client={client} vesselId={vesselId} elements={[]} dialog={dialog} />;
}

function PlanLink({ plan }: { plan: VesselPlan }) {
  return <a className="hv-plan-link" href={'https://drive.google.com/file/d/' + plan.drive_file_id + '/view'}
    target="_blank" rel="noopener noreferrer" title={plan.file_name + ' · Ouvrir dans Google Drive'}>
    {plan.title}<ExternalLink size={15} aria-hidden />
  </a>;
}

function NewSchematic({ plan, busy, onCancel, onSave }: {
  plan: VesselPlan; busy: boolean; onCancel(): void; onSave(name: string, type: string): void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  return <form className="hv-schematic-form" onSubmit={event => {
    event.preventDefault();
    if (name.trim() && type && !busy) onSave(name.trim(), type);
  }}>
    <div><small>Plan source</small><PlanLink plan={plan} /></div>
    <label>Équipement absent de la maquette
      <input value={name} onChange={event => setName(event.target.value)} disabled={busy} maxLength={256}
        placeholder="Nom ou repère figurant sur le plan" required />
    </label>
    <label>Type de schéma
      <select value={type} onChange={event => setType(event.target.value)} disabled={busy} required>
        <option value="">Choisir un type</option>
        {schematicOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
    {type && <SchematicPreview type={type} name={name.trim() || 'Équipement'} />}
    <small>Le schéma indicatif sera lié à ce plan. Il reste séparé de la maquette tant que sa position est inconnue.</small>
    <div className="hv-plan-actions">
      <button className="sp-button sp-button--secondary" type="button" onClick={onCancel} disabled={busy}>Annuler</button>
      <button className="sp-button sp-button--primary" type="submit" disabled={busy || !name.trim() || !type}>
        Créer le schéma
      </button>
    </div>
  </form>;
}

const page = 40;
function PlansView({ client, vesselId, vesselName, elements, dialog }: PanelProps & { dialog?: ElementDialog }) {
  const initial = dialog?.initial;
  const [catalogue, setCatalogue] = useState<PlanCatalogue | null>();
  const [retry, setRetry] = useState(0);
  const [target, setTarget] = useState(initial ? elementId(initial) : '');
  const [diagram, setDiagram] = useState<string>();
  const [source, setSource] = useState<VesselPlan>();
  const [confirm, setConfirm] = useState<VesselPlan>();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [only, setOnly] = useState(false);
  const [limit, setLimit] = useState(page);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void listVesselPlans(client, vesselId).then(result => { if (active) setCatalogue(result); })
      .catch(() => { if (active) setCatalogue(null); });
    return () => { active = false; };
  }, [client, vesselId, retry]);

  const schematics = catalogue?.schematics ?? [];
  const schematic = diagram === undefined ? undefined : schematics.find(item => item.element_key === diagram);
  const choices = new Map<string, PlanElement>();
  for (const element of [...elements, ...(initial ? [initial] : []), ...(catalogue?.assignments ?? [])]) {
    if (element.section !== 'schematic' && !choices.has(elementId(element))) choices.set(elementId(element), element);
  }
  const current: PlanElement | undefined = schematic ? { ...schematic, section: 'schematic' }
    : diagram === undefined ? choices.get(target) : undefined;
  const categories = [...new Set(catalogue?.plans.map(plan => plan.category))].sort((a, b) => a.localeCompare(b, 'fr'));
  const filtered = catalogue && filterPlans(catalogue, query, category, current, !!current && only);

  function reset() {
    setQuery('');
    setCategory('');
    setLimit(page);
    setOnly(false);
    setMessage('');
    setError('');
  }

  function moveToStart() {
    panel.current?.focus({ preventScroll: true });
    if (panel.current?.parentElement) panel.current.parentElement.scrollTop = 0;
  }

  function showSchematic(key: string) {
    reset();
    setDiagram(key);
    setOnly(true);
    moveToStart();
  }

  async function save(change: () => Promise<void>) {
    if (!catalogue?.can_manage || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await change();
      // Re-read server permissions, all links and the last-link rule for schematics.
      try { setCatalogue(await listVesselPlans(client, vesselId)); }
      catch { setCatalogue(null); }
    } catch {
      setError('Enregistrement non confirmé. Vérifiez vos droits ou rechargez le catalogue.');
    } finally { setBusy(false); }
  }

  function toggle(plan: VesselPlan, assigned: boolean) {
    if (!current) return;
    if (!assigned && schematic && filtered?.linked.size === 1 && !confirm) {
      setConfirm(plan);
      moveToStart();
      return;
    }
    void save(async () => {
      await assignPlan(client, vesselId, plan, current, assigned);
      if (confirm) {
        setDiagram(undefined);
        setConfirm(undefined);
        reset();
      }
      setMessage(assigned ? 'Plan affecté à ' + current.element_name + '.' : 'Plan retiré de ' + current.element_name + '.');
    });
  }

  function create(name: string, type: string) {
    if (!source) return;
    void save(async () => {
      const key = await createSchematic(client, vesselId, source, name, type);
      setSource(undefined);
      showSchematic(key);
      setMessage('Schéma créé et associé au plan source.');
    });
  }

  function cancel() {
    setSource(undefined);
    setConfirm(undefined);
    setError('');
    moveToStart();
  }

  const action = source ? 'Schématiser un équipement' : confirm ? 'Retirer le dernier plan' : undefined;
  const title = action ?? 'Plans du navire';
  const content = (
    <div className="hv-plans" tabIndex={-1} ref={panel} role="group"
      aria-label={vesselName ? title + ' · ' + vesselName : title} aria-busy={busy || undefined}
      onKeyDown={event => {
        if (dialog || event.key !== 'Escape' || (!action && !busy)) return;
        event.stopPropagation();
        if (!busy) cancel();
      }}>
      {!dialog && action && <h3>{action}</h3>}
      {catalogue === undefined ? <p role="status">Lecture des plans…</p> : catalogue === null ? <>
        <p role="alert">Impossible de consulter les plans de ce navire. Vérifiez votre accès ou la connexion.</p>
        <button type="button" className="sp-button sp-button--secondary" onClick={() => {
          setCatalogue(undefined); setRetry(value => value + 1);
        }}>Réessayer</button>
      </> : <>
        {error && <p role="alert">{error}</p>}
        {(busy || message) && <p role="status">{busy ? 'Enregistrement…' : message}</p>}
        {source && catalogue.can_manage ? <NewSchematic plan={source} busy={busy} onSave={create} onCancel={cancel} />
          : confirm && catalogue.can_manage ? <>
            <p>Sans ce dernier plan, le schéma « {schematic?.element_name} » disparaîtra du catalogue.</p>
            <PlanLink plan={confirm} />
            <div className="hv-plan-actions">
              <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={cancel}>Annuler</button>
              <button type="button" className="sp-button sp-button--primary" disabled={busy}
                onClick={() => toggle(confirm, false)}>Retirer le plan</button>
            </div>
          </> : !catalogue.plans.length ? <p>Aucun plan disponible pour ce navire.</p> : filtered && <>
            <div className="hv-plan-tabs" role="group" aria-label="Vue des plans">
              <button type="button" aria-pressed={diagram === undefined} disabled={busy}
                onClick={() => { reset(); setDiagram(undefined); }}><Files size={16} aria-hidden />Catalogue</button>
              <button type="button" aria-pressed={diagram !== undefined} disabled={busy}
                onClick={() => showSchematic(schematics[0]?.element_key ?? '')}>
                <Box size={16} aria-hidden />Schémas ({schematics.length})
              </button>
            </div>
            {diagram !== undefined && !schematics.length ? <p>Aucun équipement schématisé.
              {catalogue.can_manage && ' Ouvrez le catalogue et choisissez « Schématiser » sur un plan.'}</p> : <>
              {diagram !== undefined ? <>
                <label>Équipement schématisé
                  <select value={diagram} disabled={busy} onChange={event => {
                    reset(); setDiagram(event.target.value); setOnly(true);
                  }}>
                    {schematics.map(item => <option key={item.element_key} value={item.element_key}>{item.element_name}</option>)}
                  </select>
                </label>
                {schematic && <SchematicPreview type={schematic.schematic_type} name={schematic.element_name} />}
              </> : !!choices.size && <label>Élément du navire
                <select value={target} disabled={busy} onChange={event => { reset(); setTarget(event.target.value); }}>
                  <option value="">Tous les plans du navire</option>
                  {Object.entries(planSections).map(([section, label]) => {
                    const group = [...choices.values()].filter(item => item.section === section);
                    return group.length > 0 && <optgroup key={section} label={label}>
                      {group.map(item => <option key={elementId(item)} value={elementId(item)}>{item.element_name}</option>)}
                    </optgroup>;
                  })}
                </select>
              </label>}
              <div className="hv-plan-search">
                <input type="search" aria-label="Rechercher un plan" placeholder="Titre, référence, catégorie ou équipement"
                  value={query} onChange={event => { setQuery(event.target.value); setLimit(page); }} />
                <select aria-label="Catégorie de plan" value={category} onChange={event => {
                  setCategory(event.target.value); setLimit(page);
                }}>
                  <option value="">Toutes les catégories</option>
                  {categories.map(value => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div className="hv-plan-summary">
                <span>{filtered.results.length} plan{filtered.results.length > 1 ? 's' : ''}
                  {!catalogue.can_manage && ' · Lecture seule'}</span>
                {current ? <label>
                  <input type="checkbox" checked={only} onChange={event => { setOnly(event.target.checked); setLimit(page); }} />
                  Plans associés uniquement ({filtered.linked.size})
                </label> : catalogue.can_manage && choices.size > 0 && <small>Sélectionnez un élément pour lui affecter des plans.</small>}
              </div>
              {!filtered.results.length && <p>Aucun plan pour cette sélection.</p>}
              <ul className="hv-plan-list">
                {filtered.results.slice(0, limit).map(plan => {
                  const linked = filtered.linked.has(plan.plan_key);
                  const links = filtered.links.get(plan.plan_key);
                  return <li key={plan.plan_key}>
                    <div className="hv-plan-info">
                      <small>{[plan.category, plan.technical_reference, plan.revision && 'Rév. ' + plan.revision].filter(Boolean).join(' · ')}</small>
                      <PlanLink plan={plan} />
                      {plan.file_name !== plan.title && <small>{plan.file_name}</small>}
                      {links && <small className="hv-plan-links">Associé à {links.map(item => item.element_name).join(' · ')}</small>}
                      {diagram === undefined && links?.filter(item => item.section === 'schematic').map(item =>
                        <button key={item.element_key} type="button" className="hv-plan-diagram" disabled={busy}
                          onClick={() => showSchematic(item.element_key)}>
                          <Box size={15} aria-hidden />Voir le schéma de {item.element_name}
                        </button>)}
                    </div>
                    {catalogue.can_manage && <div className="hv-plan-actions">
                      {current && <button type="button" disabled={busy} aria-label={(linked ? 'Désaffecter ' : 'Affecter ') + plan.title}
                        className={'sp-button sp-button--' + (linked ? 'secondary' : 'primary')} onClick={() => toggle(plan, !linked)}>
                        {linked ? <><Unlink size={15} aria-hidden />Désaffecter</> : <><Link2 size={15} aria-hidden />Affecter</>}
                      </button>}
                      {diagram === undefined && <button type="button" disabled={busy} className="sp-button sp-button--secondary"
                        aria-label={'Schématiser un équipement à partir de ' + plan.title}
                        onClick={() => { setSource(plan); setError(''); setMessage(''); moveToStart(); }}>
                        <Box size={15} aria-hidden />Schématiser
                      </button>}
                    </div>}
                  </li>;
                })}
              </ul>
              {filtered.results.length > limit && <button type="button" className="sp-button sp-button--secondary"
                onClick={() => setLimit(value => value + page)}>Afficher plus de plans ({filtered.results.length - limit})</button>}
            </>}
          </>}
      </>}
    </div>
  );
  if (!dialog) return content;
  return <AppDialog title={title} eyebrow={dialog.initial.element_name} size={action ? 'sm' : 'lg'}
    icon={<Files size={20} aria-hidden />} isBusy={busy} onClose={dialog.onClose}>
    {content}
  </AppDialog>;
}
