import { Files, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import { FLEET_CAPACITY_PLAN_ACCEPT } from '../../../fleet/fleetCapacityPlanQueries';
import { PlanCategoryField } from './PlanCategoryField';
import { TECHNICAL_DOCUMENT_MAX_MB } from './planFiles';
import { uncategorized } from './PlanTree';

interface Props {
  categories: string[];
  initialCategory: string;
  busy: boolean;
  onCancel(): void;
  onAdd(files: File[], category: string): void;
}

export function PlanUpload({ categories, initialCategory, busy, onCancel, onAdd }: Props) {
  const hint = useId();
  const [category, setCategory] = useState(initialCategory || uncategorized);
  const [files, setFiles] = useState<File[]>([]);
  const ready = !!category && files.length > 0 && !busy;

  return <form className="hv-plan-upload" onSubmit={event => {
    event.preventDefault();
    if (ready) onAdd(files, category);
  }}>
    <PlanCategoryField label="Catégorie à l’ajout" initial={initialCategory || uncategorized}
      categories={categories} busy={busy} onChange={setCategory} />
    <label className="sp-button sp-button--secondary hv-plan-picker">
      <Files size={16} aria-hidden />{files.length ? 'Changer les fichiers' : 'Choisir les fichiers'}
      <input type="file" multiple aria-label="Fichiers à ajouter" accept={FLEET_CAPACITY_PLAN_ACCEPT} disabled={busy} aria-describedby={hint}
        onChange={event => setFiles(Array.from(event.target.files ?? []))} />
    </label>
    <small id={hint}>PDF, JPEG, PNG ou WebP · {TECHNICAL_DOCUMENT_MAX_MB} Mo par fichier. Au-delà de 25 Mo, utilisez le lanceur Windows 2.10. La catégorie s’applique à tous les fichiers sélectionnés.</small>
    {files.length > 0 && <ul>{files.map((file, i) => <li key={i}>{file.name}</li>)}</ul>}
    <div className="hv-plan-actions">
      <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={onCancel}>Annuler</button>
      <button type="submit" className="sp-button sp-button--primary" disabled={!ready}>
        <Upload size={16} aria-hidden />{files.length > 1 ? 'Ajouter ' + files.length + ' plans' : 'Ajouter le plan'}
      </button>
    </div>
  </form>;
}
