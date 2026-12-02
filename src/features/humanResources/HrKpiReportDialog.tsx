import { FileDown } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import './hrKpiReportDialog.css';

interface HrKpiReportDialogProps {
  cards: readonly { id: string; label: string }[];
  onClose: () => void;
  onGenerate: (selectedIds: string[]) => Promise<void>;
}

export function HrKpiReportDialog({ cards, onClose, onGenerate }: HrKpiReportDialogProps) {
  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set(cards.map(({ id }) => id)));
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const generating = useRef(false);
  const selectedIds = cards.filter(({ id }) => selection.has(id)).map(({ id }) => id);
  const selectedCount = selectedIds.length;

  function setAll(checked: boolean) {
    if (generating.current) return;
    setSelection(new Set(checked ? cards.map(({ id }) => id) : []));
    setExportFailed(false);
  }

  function toggleCard(id: string, checked: boolean) {
    if (generating.current) return;
    setSelection((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
    setExportFailed(false);
  }

  function dismiss() {
    if (!generating.current) onClose();
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!selectedCount || generating.current) return;

    generating.current = true;
    setIsGenerating(true);
    setExportFailed(false);
    try {
      await onGenerate(selectedIds);
    } catch {
      setExportFailed(true);
      return;
    } finally {
      generating.current = false;
      setIsGenerating(false);
    }
    onClose();
  }

  return createPortal(
    <AppDialog
      description="Choisissez les indicateurs à inclure dans le PDF d’une page."
      footer={(
        <div className="app-dialog__actions">
          <button className="sp-button sp-button--secondary" disabled={isGenerating} onClick={dismiss} type="button">Annuler</button>
          <button className="sp-button sp-button--primary is-primary" disabled={!selectedCount || isGenerating} type="submit">
            <FileDown aria-hidden="true" size={18} />
            {isGenerating ? 'Génération…' : 'Générer le PDF'}
          </button>
        </div>
      )}
      icon={<FileDown aria-hidden="true" size={20} />}
      isBusy={isGenerating}
      onClose={dismiss}
      onSubmit={generate}
      title="Rapport KPI RH"
    >
      {cards.length > 0 ? (
        <fieldset aria-label="Indicateurs du rapport" className="hr-kpi-report-options" disabled={isGenerating}>
          <div className="hr-kpi-report-toolbar">
            <p role="status">{selectedCount} sur {cards.length} sélectionné{selectedCount > 1 ? 's' : ''}</p>
            <div>
              <button className="sp-button sp-button--secondary" disabled={selectedCount === cards.length} onClick={() => setAll(true)} type="button">Tout sélectionner</button>
              <button className="sp-button sp-button--secondary" disabled={!selectedCount} onClick={() => setAll(false)} type="button">Tout désélectionner</button>
            </div>
          </div>
          <div className="hr-kpi-report-cards">
            {cards.map(({ id, label }) => (
              <label key={id}>
                <input checked={selection.has(id)} onChange={(event) => toggleCard(id, event.target.checked)} type="checkbox" />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : <p className="hr-kpi-report-empty">Aucun indicateur disponible.</p>}
      {exportFailed ? <p className="hr-kpi-report-error" role="alert">Impossible de générer le rapport PDF. Réessayez.</p> : null}
    </AppDialog>,
    document.body,
  );
}
