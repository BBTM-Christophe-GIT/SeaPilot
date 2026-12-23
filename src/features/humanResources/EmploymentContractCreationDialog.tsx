import { useEffect, useId, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { createEmploymentContractDraft, formatEmploymentContractDate, validateEmploymentContractDraft, type EmploymentContractDetails } from './employmentContractModel';
import { loadEmploymentContractDetails, loadEmploymentContracts } from './employmentContractQueries';
import { MAX_CDD_RENEWALS, renewalReference, renewalStartsOn } from './employmentContractRenewal';
import { EmploymentContractRenewalForm } from './EmploymentContractRenewalForm';
import { loadHrSalaryGrid } from './salaryGridQueries';
import { calculateEmploymentSalary } from './employmentSeniority';
import { formatPersonName, getPersonEmploymentPeriods, getHrEnimClassification, type PersonRecord } from './peopleQueries';
import { getParisDateKey } from './hrDocumentNotifications';
import { EmploymentContractProfileFields } from './EmploymentContractProfileFields';

export function EmploymentContractCreationDialog({ client, people, initialPersonId, onClose, onOpenProfile, onGenerated }: {
  client: SupabaseClient; people: PersonRecord[]; initialPersonId?: number;
  onClose: () => void; onOpenProfile: (personId: number) => void; onGenerated: (personId: number) => void;
}) {
  const today = getParisDateKey();
  const candidates = people.flatMap(person => {
    if (!person.active) return [];
    // The PDF uses the latest recorded period, including a scheduled rehire.
    const period = getPersonEmploymentPeriods(person).at(-1);
    if (!period || (period.departedOn && period.departedOn <= today)) return [];
    return [{ person, period }];
  });
  const [personId, setPersonId] = useState(initialPersonId && candidates.some(({ person }) => person.id === initialPersonId) ? String(initialPersonId) : '');
  const [renewalSelected, setRenewalSelected] = useState(false);
  const [reference, setReference] = useState<ReturnType<typeof renewalReference>>(null);
  const renewalFormId = useId();
  const [details, setDetails] = useState<Partial<EmploymentContractDetails> | null>(null);
  const [loadedPersonId, setLoadedPersonId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const selected = candidates.find(candidate => candidate.person.id === Number(personId));
  const person = selected?.person;
  const type = (selected?.period.contractType || person?.contractType || '').toUpperCase();
  const renewal = type === 'AVENANT' || (type === 'CDD' && renewalSelected);
  const renewalLoaded = renewal && person && loadedPersonId === person.id && reference && !loading && !error;
  const renewalReady = renewalLoaded && reference.renewalNumber <= MAX_CDD_RENEWALS
    && (!reference.scheduled || renewalStartsOn(reference.previousEndDate) === reference.renewalStartDate);

  useEffect(() => {
    let active = true;
    setDetails(null); setReference(null); setLoadedPersonId(null); setError(''); setIssues([]);
    if (!person) { setLoading(false); return; }
    setLoading(true);
    async function load(person: PersonRecord) {
      try {
        if (renewal) {
          const [saved, contracts] = await Promise.all([loadEmploymentContractDetails(client, person.id), loadEmploymentContracts(client, person.id)]);
          if (active) {
            setReference(renewalReference(person, saved, contracts));
            setLoadedPersonId(person.id);
          }
          return;
        }
        const [saved, grid] = await Promise.all([loadEmploymentContractDetails(client, person.id), loadHrSalaryGrid(client)]);
        if (!active) return;
        const row = grid.rows.find(row => row.id === saved?.salaryGridRowId && row.active);
        const salary = row ? calculateEmploymentSalary(person, row, today) : null;
        const values: Partial<EmploymentContractDetails> = {
          ...saved, ...(salary ? { grossMonthlySalary: salary.grossMonthlySalary, annualGrossSalary: salary.annualGrossSalary, salaryGridRevision: String(grid.revision) } : {}),
        };
        const period = getPersonEmploymentPeriods(person).at(-1);
        if (type === 'CDD' && period) {
          if (saved?.endDateEmploymentStart && saved.endDateEmploymentStart !== period.hiredOn) values.endDate = '';
          if (!values.endDate && period.departedOn) values.endDate = period.departedOn;
        }
        const classification = getHrEnimClassification(person.functionLabel);
        const recorded = { ...person, hiredOn: period?.hiredOn || person.hiredOn,
          enimFunctionCode: person.enimFunctionCode || classification.functionCode, enimCategory: person.enimCategory ?? classification.category };
        const missing = type === 'CDI' || type === 'CDD'
          ? validateEmploymentContractDraft(createEmploymentContractDraft(recorded, type, values))
          : ['Renseignez un type de contrat CDI ou CDD dans la fiche RH.'];
        if (!row) missing.unshift('Choisissez un poste actif dans la grille de salaires de la fiche RH.');
        if (type === 'CDD' && !values.endDate) missing.unshift('Enregistrez la durée du CDD dans « Données contractuelles ».');
        setDetails(values); setLoadedPersonId(person.id); setIssues(missing);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Impossible de charger les informations enregistrées de la fiche RH.');
      } finally { if (active) setLoading(false); }
    }
    void load(person);
    return () => { active = false; };
  }, [client, person, attempt, today, type, renewal]);

  return <AppDialog title="Générer un contrat" size="md" onClose={onClose} isBusy={generating}
    description={renewal ? 'Vérifiez les dates reprises du « Parcours dans la compagnie » et des contrats déjà générés.' : 'Choisissez le collaborateur. Le PDF reprend les informations enregistrées dans sa fiche RH.'}
    footer={<div className="app-dialog__actions hr-contract-actions"><button className="sp-button sp-button--secondary" type="button" disabled={generating} onClick={onClose}>Annuler</button>
      {person && (!renewal || (renewalLoaded && !renewalReady)) ? <button className="sp-button sp-button--secondary" type="button" disabled={generating} onClick={() => onOpenProfile(person.id)}>Ouvrir la fiche RH</button> : null}
      {renewalReady ? <button type="submit" form={renewalFormId} className="sp-button sp-button--primary" disabled={generating}>{generating ? 'Génération…' : 'Générer l’avenant PDF'}</button> : null}
    </div>}>
    <label className="hr-edit-field">Collaborateur<select value={person ? personId : ''} disabled={generating || !candidates.length} onChange={event => { setPersonId(event.target.value); setRenewalSelected(false); }}>
      <option value="">Choisir un collaborateur</option>{candidates.map(({ person, period }) => <option value={person.id} key={person.id}>
        {formatPersonName(person)}{period.hiredOn > today ? ` · à partir du ${formatEmploymentContractDate(period.hiredOn)}` : ''}
      </option>)}
    </select></label>
    {type === 'CDD' ? <div className="hr-profile-tabs hr-contract-kind" role="group" aria-label="Document à générer">
      <button type="button" disabled={generating} aria-pressed={!renewal} onClick={() => setRenewalSelected(false)}>Contrat initial CDD</button>
      <button type="button" disabled={generating} aria-pressed={renewal} onClick={() => setRenewalSelected(true)}>Avenant de renouvellement</button>
    </div> : null}
    {!candidates.length ? <p>Aucun collaborateur avec une période en cours ou à venir.</p> : null}
    {loading ? <p role="status">Chargement des informations de la fiche RH…</p> : null}
    {error ? <div><p className="form-error" role="alert">{error}</p><button className="sp-button sp-button--secondary" type="button" onClick={() => setAttempt(value => value + 1)}>Réessayer</button></div> : null}
    {renewalLoaded && !renewalReady ? <p role="alert" className="form-error">
      {reference.renewalNumber > MAX_CDD_RENEWALS
        ? 'Ce CDD a atteint la limite de deux renouvellements.'
        : `Le dernier avenant se termine le ${formatEmploymentContractDate(reference.previousEndDate)}. La période du ${formatEmploymentContractDate(reference.renewalStartDate)} ne commence pas le lendemain.`}
      {' '}Vérifiez le parcours du collaborateur dans la fiche RH.
    </p> : null}
    {renewalReady ? <EmploymentContractRenewalForm key={person.id} id={renewalFormId} client={client} person={person} period={selected.period}
      reference={reference} busy={generating} onBusyChange={setGenerating} onGenerated={() => onGenerated(person.id)} /> : null}
    {!renewal && !loading && issues.length ? <div role="alert" className="form-error"><strong>Complétez puis enregistrez la fiche RH avant de générer le contrat.</strong><ul>{issues.map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}</ul></div> : null}
    {!renewal && person && loadedPersonId === person.id && details && !loading && !error && !issues.length ? <EmploymentContractProfileFields key={person.id} client={client} person={person}
      details={details}
      useSavedDuration buttonLabel="Générer le PDF" onBusyChange={setGenerating} onGenerated={() => onGenerated(person.id)} /> : null}
  </AppDialog>;
}
