import type { SupabaseClient } from '@supabase/supabase-js';
import { Download, FileText, FolderCog, FolderPlus, Pencil, Trash2, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FleetVessel } from './fleetQueries';
import { FleetPlanCategories } from './FleetPlanCategories';
import {
  FLEET_CAPACITY_PLAN_ACCEPT, createFleetPlanCategory, defaultPlanName, fetchFleetCapacityPlans,
  fleetCapacityPlanDownloadUrl, removeFleetCapacityPlan, saveFleetPlanDetails, uploadFleetCapacityPlan,
  type FleetCapacityPlan, type FleetPlanCategory,
} from './fleetCapacityPlanQueries';
import './fleetCapacityPlans.css';

interface Props {
  client: SupabaseClient;
  vessel: Pick<FleetVessel, 'id' | 'companyId'>;
  canManage: boolean;
}

const byName = (left: { name: string }, right: { name: string }) =>
  left.name.localeCompare(right.name, 'fr', { numeric: true });

function PlanEditor({ client, vessel, plan, categories, onCreate, onSave, onClose }: {
  client: SupabaseClient;
  vessel: Props['vessel'];
  plan?: FleetCapacityPlan;
  categories: FleetPlanCategory[];
  onCreate: (category: FleetPlanCategory) => void;
  onSave: (plan: FleetCapacityPlan) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(plan?.name ?? '');
  const [category, setCategory] = useState(plan ? plan.categoryId ?? '' : 'new');
  const [newCategory, setNewCategory] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const original = plan ? defaultPlanName(plan.fileName) : '';
  const hint = useId();

  async function submit() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      let categoryId = category || null;
      if (category === 'new') {
        const created = await createFleetPlanCategory(client, vessel.companyId, newCategory);
        onCreate(created);
        categoryId = created.id;
        // Keep the new category selected if saving the plan needs a retry.
        setCategory(created.id);
      }
      if (plan) {
        const updated = { ...plan, name: name.trim() || original, categoryId };
        await saveFleetPlanDetails(client, vessel, updated);
        onSave(updated);
      }
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible.');
      setSaving(false);
    }
  }

  return <form className="fleet-plan-editor" onSubmit={event => {
    event.preventDefault();
    void submit();
  }} onKeyDown={event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!saving) onClose();
    }
  }}>
    {plan && <>
      <label>Nom du plan
        <input autoFocus maxLength={255} value={name} placeholder={original} disabled={saving}
          aria-describedby={hint} onChange={event => setName(event.target.value)} />
      </label>
      <label>Catégorie
        <select value={category} disabled={saving} onChange={event => setCategory(event.target.value)}>
          <option value="">Sans catégorie</option>
          {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          <option value="new">+ Nouvelle catégorie…</option>
        </select>
      </label>
    </>}
    {category === 'new' && <label>Nom de la catégorie
      <input autoFocus={!plan} required maxLength={80} value={newCategory} disabled={saving}
        onChange={event => setNewCategory(event.target.value)} />
    </label>}
    <div className="fleet-plan-editor-footer">
      <span id={hint}>{category === 'new' ? 'Cette catégorie sera disponible pour tous les navires.'
        : 'Laissez le nom vide pour reprendre celui du fichier.'}</span>
      <button type="button" className="sp-button sp-button--secondary" disabled={saving} onClick={onClose}>Annuler</button>
      <button type="submit" className="sp-button sp-button--primary"
        disabled={saving || (category === 'new' && !newCategory.trim())}>
        {saving ? 'Enregistrement…' : plan ? 'Enregistrer' : 'Créer'}
      </button>
    </div>
    {error && <div role="alert" className="fleet-capacity-plan-errors">{error}</div>}
  </form>;
}

export function FleetCapacityPlans({ client, vessel: { id, companyId }, canManage }: Props) {
  const title = useId();
  const hint = useId();
  const [plans, setPlans] = useState<FleetCapacityPlan[]>();
  const [categories, setCategories] = useState<FleetPlanCategory[] | null>(null);
  const [uploadCategoryId, setUploadCategoryId] = useState('');
  const [editor, setEditor] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void fetchFleetCapacityPlans(client, { id, companyId }).then(result => {
      if (!active) return;
      setPlans(result.plans);
      setCategories(result.categories?.sort(byName) ?? null);
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [client, companyId, id, revision]);

  async function addPlans(files: File[]) {
    if (!canManage || busy || !files.length) return;
    setBusy(true);
    setNotice('');
    setMessages([]);
    const added: FleetCapacityPlan[] = [];
    const errors: string[] = [];
    for (const file of files) {
      let plan: FleetCapacityPlan;
      try {
        plan = await uploadFleetCapacityPlan(client, { id, companyId }, file);
      } catch (error) {
        errors.push(`${file.name} — ${error instanceof Error ? error.message : 'Import impossible.'}`);
        continue;
      }
      if (uploadCategoryId) {
        const classified = { ...plan, categoryId: uploadCategoryId };
        try {
          await saveFleetPlanDetails(client, { id, companyId }, classified);
          plan = classified;
        } catch {
          errors.push(`${file.name} — Fichier ajouté sans catégorie. Utilisez le crayon pour le classer.`);
        }
      }
      added.push(plan);
    }
    setPlans(current => [...(current ?? []), ...added]);
    setMessages(errors);
    setBusy(false);
  }

  async function downloadPlan(plan: FleetCapacityPlan) {
    setBusy(true);
    setMessages([]);
    try {
      const link = document.createElement('a');
      link.href = await fleetCapacityPlanDownloadUrl(client, { id, companyId }, plan);
      link.download = plan.fileName;
      link.click();
    } catch {
      setMessages([`Impossible de télécharger le plan « ${plan.name} ».`]);
    } finally {
      setBusy(false);
    }
  }

  async function deletePlan(plan: FleetCapacityPlan) {
    if (!canManage || busy || !window.confirm(`Supprimer le plan « ${plan.name} » ?`)) return;
    setBusy(true);
    setMessages([]);
    try {
      await removeFleetCapacityPlan(client, { id, companyId }, plan);
      setPlans(current => current?.filter(item => item.key !== plan.key));
    } catch {
      setMessages([`Impossible de supprimer le plan « ${plan.name} ».`]);
    } finally {
      setBusy(false);
    }
  }

  function openEditor(key: string, button: HTMLButtonElement) {
    setNotice('');
    setMessages([]);
    trigger.current = button;
    setEditor(key);
  }

  function closeEditor() {
    setEditor(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function renderEditor(plan?: FleetCapacityPlan) {
    if (!canManage || !categories || editor !== (plan?.key ?? 'new')) return null;
    return <PlanEditor client={client} vessel={{ id, companyId }} categories={categories} plan={plan}
      onCreate={created => {
        setCategories([...categories, created].sort(byName));
        if (!plan) {
          setUploadCategoryId(created.id);
          setNotice(`Catégorie « ${created.name} » créée pour tous les navires.`);
        }
      }}
      onSave={updated => setPlans(current => current?.map(item => item.key === updated.key ? updated : item))}
      onClose={closeEditor} />;
  }

  const locked = busy || editor !== null;
  const positions = new Map(categories?.map((item, index) => [item.id, index]));
  const position = (plan: FleetCapacityPlan) => positions.get(plan.categoryId ?? '') ?? positions.size;
  const sorted = [...(plans ?? [])].sort((a, b) => position(a) - position(b) || byName(a, b));

  return <section className="fleet-capacity-plans" aria-labelledby={title}>
    <div className="fleet-capacity-plans-heading">
      <h4 id={title}>Plans</h4>
      {canManage && <>
        {categories && <button type="button" className="sp-button sp-button--secondary" disabled={locked}
          aria-expanded={editor === 'categories'} onClick={event => openEditor('categories', event.currentTarget)}>
          <FolderCog size={16} aria-hidden="true" />Gérer les catégories
        </button>}
        <button type="button" className="sp-button sp-button--secondary" disabled={!categories || locked}
          aria-expanded={editor === 'new'} onClick={event => openEditor('new', event.currentTarget)}>
          <FolderPlus size={16} aria-hidden="true" />Nouvelle catégorie
        </button>
      </>}
    </div>
    {canManage && <>
      <div className="fleet-plan-upload">
        <label className="fleet-plan-upload-category">Catégorie à l’ajout
          <select value={uploadCategoryId} disabled={!categories?.length || locked} aria-describedby={hint}
            onChange={event => setUploadCategoryId(event.target.value)}>
            <option value="">Sans catégorie</option>
            {categories?.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="sp-button sp-button--secondary fleet-capacity-plan-picker">
          <Upload size={16} aria-hidden="true" />
          {busy ? 'Opération en cours…' : 'Ajouter des plans'}
          <input type="file" aria-label="Ajouter des plans" aria-describedby={hint} multiple
            accept={FLEET_CAPACITY_PLAN_ACCEPT} disabled={!plans || locked} onChange={event => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void addPlans(files);
            }} />
        </label>
      </div>
      <p id={hint} className="fleet-capacity-plans-hint">
        La catégorie s’applique à tous les fichiers sélectionnés. PDF, JPEG, PNG ou WebP · 25 Mo par fichier
      </p>
    </>}
    {renderEditor()}
    {canManage && categories && editor === 'categories' && <FleetPlanCategories client={client} companyId={companyId}
      categories={categories} onClose={closeEditor}
      onRename={updated => {
        setCategories(categories.map(item => item.id === updated.id ? updated : item).sort(byName));
        setNotice(`Catégorie renommée « ${updated.name} » pour tous les navires.`);
      }}
      onDelete={categoryId => {
        setCategories(categories.filter(item => item.id !== categoryId));
        if (uploadCategoryId === categoryId) setUploadCategoryId('');
        setPlans(current => current?.map(plan => plan.categoryId === categoryId ? { ...plan, categoryId: null } : plan));
        setNotice('Catégorie supprimée. Les plans associés sont dans « Sans catégorie ».');
      }} />}
    {notice && <p role="status">{notice}</p>}
    {(loadFailed || (plans && !categories)) && <div className="fleet-capacity-plans-heading">
      <p role="alert">{loadFailed ? 'Impossible de charger les plans.' : 'Noms personnalisés et catégories indisponibles.'}</p>
      <button type="button" className="sp-button sp-button--secondary" disabled={locked} onClick={() => {
        setLoadFailed(false);
        setPlans(undefined);
        setRevision(value => value + 1);
      }}>Réessayer</button>
    </div>}
    {loadFailed ? null : !plans ? <p role="status">Chargement des plans…</p>
      : plans.length === 0 ? <p>Aucun plan enregistré.</p>
        : <ul className="fleet-capacity-plan-list">
          {sorted.map((plan, index) => <li key={plan.key}>
            {(!index || plan.categoryId !== sorted[index - 1].categoryId) &&
              <h5>{categories?.[position(plan)]?.name ?? 'Sans catégorie'}</h5>}
            <div className="fleet-plan-row">
              <FileText size={17} aria-hidden="true" />
              <span title={plan.fileName}>{plan.name}</span>
              {canManage && <button type="button" className="sp-button sp-button--secondary"
                aria-label={`Renommer et classer ${plan.name}`} title="Renommer et classer" disabled={!categories || locked}
                aria-expanded={editor === plan.key} onClick={event => openEditor(plan.key, event.currentTarget)}>
                <Pencil size={16} aria-hidden="true" />
              </button>}
              <button type="button" className="sp-button sp-button--secondary" aria-label={`Télécharger ${plan.name}`}
                title="Télécharger" disabled={locked} onClick={() => void downloadPlan(plan)}><Download size={16} aria-hidden="true" /></button>
              {canManage && <button type="button" className="sp-button sp-button--secondary" aria-label={`Supprimer ${plan.name}`}
                title="Supprimer" disabled={locked} onClick={() => void deletePlan(plan)}><Trash2 size={16} aria-hidden="true" /></button>}
            </div>
            {renderEditor(plan)}
          </li>)}
        </ul>}
    {messages.length > 0 && <div role="alert" className="fleet-capacity-plan-errors">
      {messages.map((message, index) => <p key={index}>{message}</p>)}
    </div>}
  </section>;
}
