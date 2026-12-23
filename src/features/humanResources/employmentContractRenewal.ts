import { employmentContractFilePerson, isEmploymentContractDate } from './employmentContractModel';
import type { EmploymentContractRecord } from './employmentContractQueries';
import { addIsoDateDays } from './hrDocumentNotifications';
import { getPersonEmploymentPeriods, type PersonRecord } from './peopleQueries';

export const EMPLOYMENT_CONTRACT_RENEWAL_TITLE = 'AVENANT AU CONTRAT D’ENGAGEMENT MARITIME À DURÉE DÉTERMINÉE';
export const RENEWAL_KIND = 'cdd-renewal';
export const MAX_CDD_RENEWALS = 2;

export interface EmploymentContractRenewalDraft {
  personId: number;
  firstName: string;
  lastName: string;
  sailorNumber: string;
  renewalNumber: number;
  originalStartDate: string;
  previousEndDate: string;
  renewalStartDate: string;
  renewedEndDate: string;
  reason: string;
  signatureDate: string;
  signaturePlace: string;
}

export function renewalStartsOn(previousEndDate: string): string {
  return isEmploymentContractDate(previousEndDate) && previousEndDate < '9999-12-31'
    ? addIsoDateDays(previousEndDate, 1) : '';
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && isEmploymentContractDate(value);
}

/** Keep the initial CDD and its consecutive amendments together, never a previous hire or CDI. */
export function renewalReference(person: PersonRecord, details: Record<string, unknown> | null, contracts: EmploymentContractRecord[]) {
  const periods = getPersonEmploymentPeriods(person);
  const period = periods.at(-1);
  if (!period) return null;
  const kind = (index: number) => (periods[index]?.contractType || (index === periods.length - 1 ? person.contractType : '')).trim().toUpperCase();
  let first = periods.length - 1;
  while (first > 0 && kind(first) === 'AVENANT' && ['AVENANT', 'CDD'].includes(kind(first - 1))) {
    const previousEnd = periods[first - 1].departedOn;
    if (previousEnd && previousEnd !== periods[first].hiredOn && renewalStartsOn(previousEnd) !== periods[first].hiredOn) break;
    first--;
  }
  const chain = periods.slice(first);
  const cdd = kind(first) === 'CDD' ? chain[0] : undefined;
  const amendments = cdd ? chain.slice(1) : chain;
  const cddDocuments = contracts.filter(row => row.personId === person.id && row.contractType === 'CDD').map(row => row.inputData);
  const initial = cddDocuments.find(data => data.documentKind !== RENEWAL_KIND && validDate(data.startDate)
    && validDate(data.endDate) && (cdd ? data.startDate === cdd.hiredOn : renewalStartsOn(data.endDate) === amendments[0].hiredOn));
  const initialStart = cdd?.hiredOn || (validDate(initial?.startDate) ? initial.startDate : '');
  const renewals = cddDocuments.filter(data => data.documentKind === RENEWAL_KIND
    && validDate(data.originalStartDate) && validDate(data.renewedEndDate) && data.renewedEndDate >= data.originalStartDate
    && (data.originalStartDate === initialStart || chain.some(row => row.hiredOn === data.employmentStart)
      || (!cdd && renewalStartsOn(data.renewedEndDate) === amendments[0].hiredOn)));
  const latest = renewals[0];
  const originalStartDate = validDate(latest?.originalStartDate) ? latest.originalStartDate : initialStart;
  const lastIssuedEnd = validDate(latest?.renewedEndDate) ? latest.renewedEndDate : '';
  // A planned row and its generated PDF represent the same renewal. Never count them twice.
  const scheduled = amendments.length > 0 && (period.hiredOn > lastIssuedEnd
    || (validDate(latest?.renewalStartDate) && period.hiredOn > latest.renewalStartDate));
  const issuedCount = Math.max(renewals.length, ...renewals.map(row => row.renewalNumber === 2 ? 2 : 1));
  const renewalNumber = Math.max(issuedCount, amendments.length - (scheduled ? 1 : 0)) + 1;
  const matchingDetails = details?.endDateEmploymentStart === period.hiredOn
    || (details?.endDateEmploymentStart === undefined && periods.length === 1);
  const savedEnd = matchingDetails && validDate(details?.endDate) && details.endDate >= period.hiredOn ? details.endDate : '';
  const issuedEnd = validDate(initial?.endDate) ? initial.endDate : '';
  if (scheduled) {
    const previous = chain.at(-2);
    // Both contiguous exclusive HR boundaries and consecutive inclusive contract dates occur.
    const previousEndDate = lastIssuedEnd || (previous?.departedOn && previous.departedOn !== period.hiredOn
      ? previous.departedOn : addIsoDateDays(period.hiredOn, -1));
    return {
      originalStartDate, previousEndDate, renewalStartDate: period.hiredOn, renewedEndDate: period.departedOn || savedEnd,
      renewalNumber, scheduled, issuedCount,
    };
  }
  // An explicit contractual term may precede the (exclusive) departure used by planning.
  const previousEndDate = lastIssuedEnd || issuedEnd || savedEnd || period.departedOn;
  const renewalStartDate = renewalStartsOn(previousEndDate);
  return {
    originalStartDate, previousEndDate, renewalStartDate,
    renewedEndDate: period.departedOn > renewalStartDate ? period.departedOn : '',
    renewalNumber, scheduled, issuedCount,
  };
}

export function validateEmploymentContractRenewal(draft: EmploymentContractRenewalDraft): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(draft.renewalNumber) || draft.renewalNumber < 1 || draft.renewalNumber > MAX_CDD_RENEWALS) {
    errors.push('Ce CDD a déjà atteint la limite de deux renouvellements.');
  }
  if (!Number.isSafeInteger(draft.personId) || draft.personId <= 0 || !draft.firstName.trim() || !draft.lastName.trim()) {
    errors.push('Vérifiez le nom et le prénom dans la fiche RH.');
  }
  if (!isEmploymentContractDate(draft.originalStartDate) || !isEmploymentContractDate(draft.previousEndDate)) {
    errors.push('Renseignez les deux dates du CDD à renouveler.');
  } else if (draft.previousEndDate < draft.originalStartDate) {
    errors.push('La fin actuelle du CDD ne peut pas précéder son début.');
  } else if (!draft.renewalStartDate || draft.renewalStartDate !== renewalStartsOn(draft.previousEndDate)) {
    errors.push('Le renouvellement doit commencer le lendemain de la fin actuelle du CDD.');
  }
  if (!isEmploymentContractDate(draft.renewedEndDate) || draft.renewedEndDate <= draft.previousEndDate) {
    errors.push('La nouvelle date de fin doit être postérieure à la fin actuelle du CDD.');
  }
  if (!isEmploymentContractDate(draft.signatureDate)) errors.push('Date de signature invalide.');
  if (!draft.signaturePlace.trim() || draft.signaturePlace.length > 48) errors.push('Vérifiez le lieu de conclusion de l’avenant.');
  if (draft.reason.length > 400) errors.push('Le motif du renouvellement est limité à 400 caractères.');
  return errors;
}

export function renewalFileName(draft: EmploymentContractRenewalDraft) {
  return `Avenant-CDD-${employmentContractFilePerson(draft)}-${draft.renewalStartDate}-au-${draft.renewedEndDate}.pdf`;
}
