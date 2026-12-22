import type { SupabaseClient } from '@supabase/supabase-js';
import { Pencil, Trash2, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { deleteFleetPlanCategory, renameFleetPlanCategory, type FleetPlanCategory } from './fleetCapacityPlanQueries';

interface Props {
  client: SupabaseClient;
  companyId: number;
  categories: FleetPlanCategory[];
  onRename: (category: FleetPlanCategory) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function FleetPlanCategories({ client, companyId, categories, onRename, onDelete, onClose }: Props) {
  const title = useId();
  const close = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [edit, setEdit] = useState<{ category: FleetPlanCategory; action: 'rename' | 'delete' }>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function start(category: FleetPlanCategory, action: 'rename' | 'delete', button: HTMLButtonElement) {
    trigger.current = button;
    setName(category.name);
    setEdit({ category, action });
  }

  function finish() {
    setEdit(undefined);
    setError('');
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : close.current)?.focus());
  }

  async function submit() {
    if (!edit || saving) return;
    setSaving(true);
    setError('');
    try {
      if (edit.action === 'rename') {
        onRename(await renameFleetPlanCategory(client, companyId, edit.category, name));
      } else {
        await deleteFleetPlanCategory(client, companyId, edit.category);
        onDelete(edit.category.id);
      }
      finish();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="fleet-plan-categories" aria-labelledby={title} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (!saving) {
      if (edit) finish();
      else onClose();
    }
  }}>
    <div className="fleet-capacity-plans-heading">
      <h5 id={title}>Catégories de la flotte</h5>
      <button ref={close} type="button" className="sp-button sp-button--secondary" autoFocus
        aria-label="Fermer" disabled={saving} onClick={onClose}><X aria-hidden="true" size={16} /></button>
    </div>
    {!categories.length && <p>Aucune catégorie enregistrée.</p>}
    <ul className="fleet-plan-category-list">
      {categories.map(category => <li key={category.id}>
        <div className="fleet-plan-row">
          <span>{category.name}</span>
          <button type="button" className="sp-button sp-button--secondary" title="Renommer" disabled={!!edit}
            aria-label={`Renommer la catégorie ${category.name}`} onClick={event => start(category, 'rename', event.currentTarget)}>
            <Pencil aria-hidden="true" size={16} />
          </button>
          <button type="button" className="sp-button sp-button--secondary" title="Supprimer" disabled={!!edit}
            aria-label={`Supprimer la catégorie ${category.name}`} onClick={event => start(category, 'delete', event.currentTarget)}>
            <Trash2 aria-hidden="true" size={16} />
          </button>
        </div>
        {edit?.category.id === category.id && <form className="fleet-plan-editor" onSubmit={event => {
          event.preventDefault();
          void submit();
        }}>
          {edit.action === 'rename' ? <label>Nom de la catégorie
            <input autoFocus required maxLength={80} value={name} disabled={saving} onChange={event => setName(event.target.value)} />
          </label> : <strong>Supprimer la catégorie « {category.name} » pour toute la flotte ?</strong>}
          <div className="fleet-plan-editor-footer">
            <span>{edit.action === 'rename' ? 'Le nouveau nom s’appliquera à tous les navires.'
              : 'Tous les plans associés repasseront dans « Sans catégorie ». Leurs noms et fichiers seront conservés.'}</span>
            <button type="button" className="sp-button sp-button--secondary" autoFocus={edit.action === 'delete'}
              disabled={saving} onClick={finish}>Annuler</button>
            {edit.action === 'rename' ? <button type="submit" className="sp-button sp-button--primary"
              disabled={saving || !name.trim() || name.trim() === category.name}>Enregistrer</button>
              : <button type="submit" className="sp-button sp-button--danger" disabled={saving}>Confirmer la suppression</button>}
          </div>
          {error && <div className="fleet-capacity-plan-errors" role="alert">{error}</div>}
        </form>}
      </li>)}
    </ul>
  </section>;
}
