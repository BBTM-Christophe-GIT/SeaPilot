import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SIGNATURE_PLACE, formatEmploymentContractDate } from './employmentContractModel';
import {
  EMPLOYMENT_CONTRACT_RENEWAL_TITLE, RENEWAL_KIND, renewalFileName, renewalStartsOn,
  validateEmploymentContractRenewal, type EmploymentContractRenewalDraft, type renewalReference,
} from './employmentContractRenewal';
import { getParisDateKey } from './hrDocumentNotifications';
import { issueEmploymentContract } from './issueEmploymentContract';
import type { EmploymentPeriod, PersonRecord } from './peopleQueries';

export function EmploymentContractRenewalForm({ id, client, person, period, reference, busy, onBusyChange, onGenerated }: {
  id: string;
  client: SupabaseClient;
  person: PersonRecord;
  period: EmploymentPeriod;
  reference: NonNullable<ReturnType<typeof renewalReference>>;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onGenerated: () => void;
}) {
  const { renewalNumber, scheduled, issuedCount } = reference;
  const [values, setValues] = useState({
    originalStartDate: reference.originalStartDate, previousEndDate: reference.previousEndDate,
    renewedEndDate: reference.renewedEndDate, reason: '', signaturePlace: DEFAULT_SIGNATURE_PLACE,
  });
  const [issues, setIssues] = useState<string[]>([]);
  const alertRef = useRef<HTMLUListElement>(null);
  const renewalStartDate = scheduled ? reference.renewalStartDate : renewalStartsOn(values.previousEndDate);

  useEffect(() => { if (issues.length) alertRef.current?.focus(); }, [issues]);

  function update(key: keyof typeof values, value: string) {
    setValues(current => ({ ...current, [key]: value }));
    setIssues([]);
  }

  async function generate() {
    if (busy) return;
    const draft: EmploymentContractRenewalDraft = {
      personId: person.id, firstName: person.firstName, lastName: person.lastName, sailorNumber: person.sailorNumber,
      ...values, signaturePlace: values.signaturePlace.trim(), reason: values.reason.trim(), renewalNumber, renewalStartDate, signatureDate: getParisDateKey(),
    };
    const errors = validateEmploymentContractRenewal(draft);
    setIssues(errors);
    if (errors.length) return;
    onBusyChange(true);
    try {
      const { generateEmploymentContractRenewalPdf } = await import('./employmentContractPdf');
      await issueEmploymentContract(client, {
        personId: person.id, contractType: 'CDD', fileName: renewalFileName(draft),
        title: `Avenant de renouvellement du CDD n° ${renewalNumber} · du ${formatEmploymentContractDate(renewalStartDate)} au ${formatEmploymentContractDate(draft.renewedEndDate)}`,
        inputData: { ...draft, documentKind: RENEWAL_KIND, employmentStart: period.hiredOn },
      }, signature => generateEmploymentContractRenewalPdf(draft, signature));
      onGenerated();
    } catch (cause) {
      if (typeof cause === 'object' && cause && 'code' in cause && cause.code === '23505') {
        setIssues(['Cet avenant a déjà été classé. Fermez la fenêtre et consultez les documents du collaborateur.']);
      } else setIssues([cause instanceof Error ? cause.message : 'Impossible de générer et classer l’avenant.']);
    } finally { onBusyChange(false); }
  }

  return <form id={id} className="hr-contract-renewal" noValidate onSubmit={event => { event.preventDefault(); void generate(); }}>
    <h3 className="hr-contract-renewal-title">{EMPLOYMENT_CONTRACT_RENEWAL_TITLE}</h3>
    <p className="hr-contract-help"><strong>Renouvellement n° {renewalNumber}</strong>
      {scheduled ? ' · Période d’avenant enregistrée dans le parcours RH.' : null}
      {!reference.originalStartDate ? ' Le début du CDD initial manque dans le parcours. Reprenez la date du contrat signé.' : null}
    </p>
    {renewalNumber === 2 ? <p className="form-error" role="alert">
      Avant un second renouvellement, vérifiez le régime applicable. L’article L. 5542-8 du Code des transports limite en principe à un seul report le terme prévu par une clause du CDD maritime. Vérifiez les exceptions de l’article L. 5542-14.
    </p> : null}
    <div className="hr-contract-fields">
      <label className="hr-edit-field">Début du CDD initial
        <input type="date" required disabled={busy} readOnly={issuedCount > 0} value={values.originalStartDate} onChange={event => update('originalStartDate', event.target.value)} />
      </label>
      <label className="hr-edit-field">Fin actuelle du CDD incluse
        <input type="date" required disabled={busy} readOnly={scheduled || issuedCount > 0} value={values.previousEndDate} min={values.originalStartDate} onChange={event => update('previousEndDate', event.target.value)} />
      </label>
      <label className="hr-edit-field">Début du renouvellement
        <input type="date" readOnly value={renewalStartDate} />
      </label>
      <label className="hr-edit-field">Nouvelle date de fin incluse
        <input type="date" required disabled={busy} value={values.renewedEndDate} min={renewalStartDate} onChange={event => update('renewedEndDate', event.target.value)} />
      </label>
    </div>
    <label className="hr-edit-field">Lieu de conclusion
      <input type="text" maxLength={48} required disabled={busy} value={values.signaturePlace} onChange={event => update('signaturePlace', event.target.value)} />
    </label>
    <label className="hr-edit-field">Motif du renouvellement (facultatif)
      <textarea rows={2} maxLength={400} disabled={busy} value={values.reason} onChange={event => update('reason', event.target.value)} />
    </label>
    <p className="hr-contract-help">
      Le PDF sera enregistré dans Documents. La fiche RH restera inchangée.
      {period.departedOn ? ` Après signature, vérifiez la date de départ prévue le ${formatEmploymentContractDate(period.departedOn)}.` : ''}
    </p>
    {values.previousEndDate && values.previousEndDate < getParisDateKey() ? <p role="alert" className="form-error">
      L’échéance indiquée est passée. Vérifiez le contrat avant de générer un avenant daté d’aujourd’hui.
    </p> : null}
    {issues.length ? <ul ref={alertRef} tabIndex={-1} role="alert" className="form-error">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul> : null}
  </form>;
}
