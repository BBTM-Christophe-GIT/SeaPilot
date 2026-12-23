import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronDown, ChevronUp, FileDown } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { getPersonEmploymentPeriods, getHrEnimClassification, type PersonRecord } from './peopleQueries';
import {
  buildEmploymentContractFileName, buildEmploymentContractSalarySnapshot, calculateEmploymentContractEndDate, createEmploymentContractDraft,
  DEFAULT_SIGNATURE_PLACE, validateEmploymentContractDraft, type EmploymentContractDetails, type EmploymentContractDurationUnit,
  type EmploymentContractType,
} from './employmentContractModel';
import { issueEmploymentContract } from './issueEmploymentContract';
import { calculateEmploymentSalary } from './employmentSeniority';
import { loadHrSalaryGrid } from './salaryGridQueries';
import './employmentContracts.css';

export function EmploymentContractProfileFields({ client, person, details, disabled = false, useSavedDuration = false, buttonLabel = 'Générer le contrat', onGenerated, onBusyChange }: {
  client: SupabaseClient;
  person: PersonRecord;
  details: Partial<EmploymentContractDetails>;
  disabled?: boolean;
  useSavedDuration?: boolean;
  buttonLabel?: string;
  onGenerated?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [duration, setDuration] = useState('');
  const [durationUnit, setDurationUnit] = useState<EmploymentContractDurationUnit>('months');
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const clausesId = useId();
  const placeInput = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clauses, setClauses] = useState({ signaturePlace: DEFAULT_SIGNATURE_PLACE, initialReason: '' });
  const currentPeriod = getPersonEmploymentPeriods(person).at(-1);
  const contractType = (currentPeriod?.contractType || person.contractType).toUpperCase();
  const supported = contractType === 'CDI' || contractType === 'CDD';
  const classification = getHrEnimClassification(person.functionLabel);
  const recordedPerson = {
    ...person, hiredOn: currentPeriod?.hiredOn || person.hiredOn,
    enimFunctionCode: person.enimFunctionCode || classification.functionCode,
    enimCategory: person.enimCategory ?? classification.category,
  };
  const locked = disabled || busy;

  function updateClause(key: keyof typeof clauses, value: string) {
    setClauses(current => ({ ...current, [key]: value }));
    setIssues([]);
    setNotice('');
  }

  async function generate() {
    if (locked || !supported) return;
    setIssues([]); setNotice('');
    if (!clauses.signaturePlace.trim()) {
      setExpanded(true);
      setIssues(['Renseignez le lieu de conclusion du contrat.']);
      window.requestAnimationFrame(() => placeInput.current?.focus());
      return;
    }
    setBusy(true);
    onBusyChange?.(true);
    try {
      const grid = await loadHrSalaryGrid(client);
      const salaryGridRow = grid.rows.find((row) => row.id === details.salaryGridRowId && row.active);
      if (!salaryGridRow) throw new Error('Choisissez un poste actif dans la grille de salaires des données contractuelles.');
      const salary = calculateEmploymentSalary(person, salaryGridRow);
      const draft = createEmploymentContractDraft(recordedPerson, contractType as EmploymentContractType,
        { ...details, grossMonthlySalary: salary.grossMonthlySalary, annualGrossSalary: salary.annualGrossSalary });
      draft.signaturePlace = clauses.signaturePlace.trim();
      if (draft.type === 'CDD') draft.initialReason = clauses.initialReason.trim();
      if (draft.type === 'CDD' && !useSavedDuration) {
        draft.endDate = calculateEmploymentContractEndDate(draft.startDate, duration, durationUnit);
      }
      const validation = validateEmploymentContractDraft(draft);
      if (validation.length) { setIssues(validation); return; }
      const { generateEmploymentContractPdf } = await import('./employmentContractPdf');
      await issueEmploymentContract(client, {
        personId: person.id, contractType: draft.type, fileName: buildEmploymentContractFileName(draft),
        inputData: { ...draft, ...buildEmploymentContractSalarySnapshot(salary, salaryGridRow.id, grid.revision) },
      }, signature => generateEmploymentContractPdf(draft, signature));
      setNotice(`Contrat ${draft.type} généré et enregistré dans Documents.`);
      onGenerated?.();
    } catch (cause) {
      setIssues([cause instanceof Error ? cause.message : 'Impossible de générer et classer le contrat.']);
    } finally { setBusy(false); onBusyChange?.(false); }
  }

  return <section className="sp-panel hr-contract-profile" aria-label="Génération du contrat de travail">
    {contractType === 'CDD' && !useSavedDuration ? <div className="hr-contract-fields">
      <label><span>Durée du CDD</span><input type="number" inputMode="numeric" min="1" step="1"
        value={duration} disabled={locked} onChange={(event) => { setDuration(event.target.value); setNotice(''); }} /></label>
      <label><span>Unité de durée</span><select value={durationUnit} disabled={locked}
        onChange={(event) => { setDurationUnit(event.target.value as EmploymentContractDurationUnit); setNotice(''); }}>
        <option value="days">Jours</option><option value="weeks">Semaines</option><option value="months">Mois</option>
      </select></label>
    </div> : null}
    <div className="hr-contract-generate-row">
      <button className="sp-button sp-button--primary" type="button" disabled={locked || !supported} onClick={() => void generate()}>
        <FileDown size={17} aria-hidden="true" /> {busy ? 'Génération…' : buttonLabel}
      </button>
      <p className="hr-contract-help">{supported
        ? `Modèle ${contractType} BBTM · informations enregistrées dans la fiche RH · classement dans Documents.`
        : 'Renseignez un type de contrat CDI ou CDD dans la fiche RH.'}</p>
    </div>
    {contractType === 'CDD' ? <p className="hr-contract-help">{useSavedDuration ? 'La durée du CDD et ses dates proviennent de la fiche RH enregistrée.' : 'La date de fin est calculée depuis la date de début enregistrée, dernier jour inclus.'}</p> : null}
    {supported ? <div className="hr-contract-clauses">
      <button className="sp-button sp-button--secondary" type="button" disabled={locked}
        aria-expanded={expanded} aria-controls={clausesId} onClick={() => setExpanded(value => !value)}>
        {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        Préciser les clauses
      </button>
      <p className="hr-contract-help">
        Lieu de conclusion · <strong>{clauses.signaturePlace.trim() || 'À préciser'}</strong>
        {contractType === 'CDD' ? (clauses.initialReason.trim() ? ' · Motif du CDD renseigné' : ' · Motif du CDD non renseigné') : null}
      </p>
      <div id={clausesId} hidden={!expanded}>
        {expanded ? <div className="hr-contract-clause-fields">
          <label className="hr-edit-field">Lieu de conclusion du contrat
            <input ref={placeInput} type="text" required maxLength={48} disabled={locked} value={clauses.signaturePlace}
              onChange={event => updateClause('signaturePlace', event.target.value)} />
          </label>
          {contractType === 'CDD' ? <>
            <label className="hr-edit-field">Motif précis du CDD
              <textarea rows={2} maxLength={240} disabled={locked} value={clauses.initialReason}
                aria-describedby={`${clausesId}-replacement`}
                onChange={event => updateClause('initialReason', event.target.value)} />
            </label>
            <small id={`${clausesId}-replacement`}>En cas de remplacement, indiquez le nom et la qualification de la personne remplacée.</small>
          </> : null}
          <p className="hr-contract-help">Ces précisions figurent uniquement dans ce contrat et sa copie classée dans Documents.</p>
        </div> : null}
      </div>
    </div> : null}
    {disabled ? <p className="hr-contract-help">Enregistrez la fiche RH avant de générer le contrat.</p> : null}
    {issues.length ? <div className="form-error" role="alert"><strong>Vérifiez les informations du contrat.</strong><ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div> : null}
    {notice ? <p role="status">{notice}</p> : null}
  </section>;
}
