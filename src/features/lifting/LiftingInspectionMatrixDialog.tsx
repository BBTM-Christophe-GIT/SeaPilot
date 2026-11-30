import { useState } from 'react';
import { ListChecks, Plus } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { LiftingCategoryControlsEditor } from './LiftingCategoryControlsEditor';
import { LIFTING_CATEGORY_CONTROL_CODES, type LiftingInspectionCategory, type LiftingMatrixCategoryDraft } from './liftingControls';
import './liftingInspectionMatrixDialog.css';

interface LiftingInspectionMatrixDialogProps {
  categories: LiftingInspectionCategory[];
  initialCategoryCode?: string;
  loading: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (category: LiftingMatrixCategoryDraft) => Promise<string | false>;
}

const newCategory: LiftingMatrixCategoryDraft = { name_fr: '', name_en: '', control_points: [] };

export function LiftingInspectionMatrixDialog({
  categories,
  initialCategoryCode,
  loading,
  busy,
  error,
  onClose,
  onSave,
}: LiftingInspectionMatrixDialogProps) {
  const [selection, setSelection] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, LiftingMatrixCategoryDraft>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const sorted = [...categories].sort((first, second) => first.name_fr.localeCompare(second.name_fr, 'fr'));
  const key = selection ?? (
    categories.some((category) => category.accessory_code === initialCategoryCode)
      ? initialCategoryCode : sorted[0]?.accessory_code
  );
  const category = categories.find((entry) => entry.accessory_code === key);
  const creating = key === '';
  const draft = key === undefined ? undefined : drafts[key] ?? category ?? (creating ? newCategory : undefined);
  const pending = busy || saving;
  const namesEditable = creating || category?.custom === true;
  const points = LIFTING_CATEGORY_CONTROL_CODES.flatMap((code) => {
    const point = draft?.control_points.find((entry) => entry.code === code);
    const fr = point?.fr.trim() ?? '';
    const en = point?.en?.trim() ?? '';
    return fr || en ? [{ code, fr, en }] : [];
  });
  const canSave = Boolean(
    key !== undefined && drafts[key] && draft?.name_fr.trim() && draft.name_en.trim()
    && points.length && points.every((point) => point.fr && point.en),
  );

  function choose(next: string) {
    setSelection(next);
    setNotice('');
    setSaveError('');
  }

  function update(patch: Partial<LiftingMatrixCategoryDraft>) {
    if (key === undefined || !draft) return;
    setDrafts((previous) => ({ ...previous, [key]: { ...draft, ...previous[key], ...patch } }));
    setNotice('');
    setSaveError('');
  }

  async function save() {
    if (key === undefined || !draft || !canSave || pending || loading) return;
    setSaving(true);
    setNotice('');
    setSaveError('');
    try {
      const saved = await onSave({
        accessory_code: draft.accessory_code,
        name_fr: draft.name_fr.trim(),
        name_en: draft.name_en.trim(),
        control_points: points,
        updated_at: draft.updated_at,
      });
      if (!saved) return;
      setDrafts((previous) => {
        const remaining = { ...previous };
        delete remaining[key];
        return remaining;
      });
      setSelection(saved);
      setNotice('Catégorie enregistrée.');
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : 'Impossible d’enregistrer la catégorie.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppDialog
      title="Matrice d’inspection"
      icon={<ListChecks size={22} aria-hidden="true" />}
      size="lg"
      isBusy={pending}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={<div className="app-dialog__actions lifting-inspection-matrix__footer">
        {(error || saveError) && <p className="lifting-error lifting-inspection-matrix__status" role="alert">{saveError || error}</p>}
        {notice && <p className="lifting-notice lifting-inspection-matrix__status" role="status">{notice}</p>}
        <button type="button" className="sp-button sp-button--secondary" disabled={pending} onClick={onClose}>Fermer</button>
        <button type="submit" className="sp-button sp-button--primary" disabled={pending || loading || !canSave}>
          {pending ? 'Enregistrement…' : 'Enregistrer la catégorie'}
        </button>
      </div>}
    >
      <div className="lifting-inspection-matrix">
        <div className="lifting-inspection-matrix__toolbar">
          <label>
            Catégorie
            <select value={key ?? ''} disabled={pending || loading || !categories.length}
              onChange={(event) => choose(event.currentTarget.value)}>
              {(creating || !categories.length) && <option value="">{creating ? 'Nouvelle catégorie' : 'Choisir une catégorie'}</option>}
              {sorted.map((entry) => <option key={entry.accessory_code} value={entry.accessory_code}>
                {entry.name_fr}{entry.custom ? '' : ` (${entry.accessory_code})`}
              </option>)}
            </select>
          </label>
          <button type="button" className="sp-button sp-button--secondary" disabled={creating || pending || loading}
            onClick={() => choose('')}>
            <Plus size={16} aria-hidden="true" />
            Ajouter une catégorie
          </button>
        </div>
        {loading && <p role="status">Chargement des catégories…</p>}
        {draft && !loading && <section key={key} className="lifting-inspection-matrix__editor">
          <fieldset className="lifting-inspection-matrix__names" disabled={pending} aria-label="Nom de la catégorie">
            <label>
              Nom de la catégorie en français
              <input autoFocus={creating} maxLength={100} readOnly={!namesEditable} required value={draft.name_fr}
                onChange={(event) => update({ name_fr: event.currentTarget.value })} />
            </label>
            <label>
              Nom de la catégorie en anglais
              <input lang="en" maxLength={100} readOnly={!namesEditable} required value={draft.name_en}
                onChange={(event) => update({ name_en: event.currentTarget.value })} />
            </label>
          </fieldset>
          <h3>Points de contrôle</h3>
          <p className="lifting-inspection-matrix__help">
            Renseignez les deux libellés pour chaque point applicable. Pour un code sans objet, laissez les deux champs vides.
          </p>
          <LiftingCategoryControlsEditor categoryLabel={draft.name_fr.trim() || 'la nouvelle catégorie'}
            points={draft.control_points} onChange={(control_points) => update({ control_points })} disabled={pending} />
        </section>}
      </div>
    </AppDialog>
  );
}
