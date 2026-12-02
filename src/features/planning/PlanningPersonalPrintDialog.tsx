import type { SupabaseClient } from '@supabase/supabase-js';
import { Printer } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { formatPlanningDate } from './planningDates';
import { planningErrorMessage } from './planningErrors';
import { formatPlanningPerson } from './planningModel';
import type { PlanningAbsenceRecord } from './planningP12';
import { fetchPlanningAbsences } from './planningP12Queries';
import {
  buildPlanningPersonalPrintMonths,
  MAX_PLANNING_PRINT_MONTHS,
  planningPersonalPrintRange,
} from './planningPersonalPrintModel';
import type { PlanningOverview } from './planningQueries';

interface PlanningPersonalPrintDialogProps {
  canExportOtherPeople: boolean;
  client: SupabaseClient;
  currentPersonId: number | null;
  onClose: () => void;
  onExported: () => void;
  overview: PlanningOverview;
  previewAbsences?: readonly PlanningAbsenceRecord[];
}

const MONTH_OPTIONS = Array.from({ length: MAX_PLANNING_PRINT_MONTHS }, (_, index) => index + 1);

export function PlanningPersonalPrintDialog({
  canExportOtherPeople,
  client,
  currentPersonId,
  onClose,
  onExported,
  overview,
  previewAbsences,
}: PlanningPersonalPrintDialogProps) {
  const people = overview.people
    .filter((person) => canExportOtherPeople || person.id === currentPersonId)
    .map((person) => ({ id: person.id, name: formatPlanningPerson(person) }))
    .sort((left, right) => left.name.localeCompare(right.name, 'fr'));
  const [selectedId, setSelectedId] = useState<number | undefined>();
  const [monthCount, setMonthCount] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const person = people.find(({ id }) => id === (selectedId ?? currentPersonId));
  const displayedRange = planningPersonalPrintRange(monthCount);

  async function exportPdf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person || isExporting) return;
    setIsExporting(true);
    setErrorMessage('');
    try {
      const range = planningPersonalPrintRange(monthCount);
      const [{ generatePlanningPersonalPrintPdf }, absences] = await Promise.all([
        import('./planningPersonalPrintPdf'),
        previewAbsences ?? fetchPlanningAbsences(client, person.id),
      ]);
      const months = buildPlanningPersonalPrintMonths({ overview, personId: person.id, absences, range });
      const blob = await generatePlanningPersonalPrintPdf({ personName: person.name, startsOn: range.start, endsOn: range.end, months });
      const personSlug = person.name.normalize('NFD').replace(/\p{Diacritic}/gu, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || String(person.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `planning-${personSlug}-${range.start.slice(0, 7)}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      onExported();
    } catch (error) {
      setErrorMessage(planningErrorMessage(error, 'Impossible de générer le PDF du planning.'));
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <AppDialog
      description={`Du ${formatPlanningDate(displayedRange.start)} au ${formatPlanningDate(displayedRange.end)} · 1 page A4 paysage`}
      footer={(
        <div className="app-dialog__actions">
          <button className="sp-button sp-button--secondary is-secondary" disabled={isExporting} onClick={onClose} type="button">Annuler</button>
          <button className="sp-button sp-button--primary is-primary" disabled={isExporting || !person} type="submit">
            {isExporting ? 'Export en cours…' : 'Exporter le PDF'}
          </button>
        </div>
      )}
      icon={<Printer aria-hidden="true" size={20} />}
      isBusy={isExporting}
      onClose={onClose}
      onSubmit={exportPdf}
      size="sm"
      title="Imprimer mon planning"
    >
      <div className="planning-dialog is-shared-dialog">
        <div className="planning-dialog-grid">
          <label className="is-wide">
            Collaborateur
            <select disabled={isExporting || !people.length} onChange={(event) => setSelectedId(Number(event.target.value) || undefined)} required value={person?.id ?? ''}>
              {!person ? <option value="">{people.length ? 'Choisir un collaborateur' : 'Aucun collaborateur disponible'}</option> : null}
              {people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="is-wide">
            Nombre de mois
            <select disabled={isExporting} onChange={(event) => setMonthCount(Number(event.target.value))} value={monthCount}>
              {MONTH_OPTIONS.map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
        </div>
        {errorMessage ? <p className="form-error" role="alert">{errorMessage}</p> : null}
      </div>
    </AppDialog>
  );
}
