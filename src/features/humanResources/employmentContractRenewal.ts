import { employmentContractFilePerson, isEmploymentContractDate } from './employmentContractModel';
import type { EmploymentContractRecord } from './employmentContractQueries';
import { addIsoDateDays } from './hrDocumentNotifications';
import { getPersonEmploymentPeriods, type PersonRecord } from './peopleQueries';

export const EMPLOYMENT_CONTRACT_RENEWAL_TITLE = 'AVENANT AU CONTRAT D’ENGAGEMENT MARITIME À DURÉE DÉTERMINÉE';
export const RENEWAL_KIND = 'cdd-renewal';

export interface EmploymentContractRenewalDraft {
  personId: number;
  firstName: string;
  lastName: string;
  sailorNumber: string;
  originalStartDate: string;
  previousEndDate: string;
  renewalStartDate: string;
  renewedEndDate: string;
  reason: string;
  signatureDate: string;
}

export function renewalStartsOn(previousEndDate: string): string {
  return isEmploymentContractDate(previousEndDate) && previousEndDate < '9999-12-31'
    ? addIsoDateDays(previousEndDate, 1) : '';
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && isEmploymentContractDate(value);
}

/** Contracts are returned newest first. Only suggest dates attached to this employment period. */
export function renewalReference(person: PersonRecord, details: Record<string, unknown> | null, contracts: EmploymentContractRecord[]) {
  const periods = getPersonEmploymentPeriods(person);
  const period = periods.at(-1);
  if (!period) return { originalStartDate: '', previousEndDate: '' };
  const isAmendment = (period.contractType || person.contractType).toUpperCase() === 'AVENANT';
  for (const contract of contracts) {
    if (contract.personId !== person.id || contract.contractType !== 'CDD') continue;
    const data = contract.inputData;
    if (data.documentKind === RENEWAL_KIND && data.employmentStart === period.hiredOn
      && validDate(data.originalStartDate) && validDate(data.renewedEndDate) && data.renewedEndDate >= data.originalStartDate) {
      return { originalStartDate: data.originalStartDate, previousEndDate: data.renewedEndDate };
    }
    if (data.startDate === period.hiredOn && validDate(data.endDate) && data.endDate >= period.hiredOn) {
      return { originalStartDate: period.hiredOn, previousEndDate: data.endDate };
    }
  }
  // An HR departure is exclusive and is not proof of the CDD's contractual term.
  const matchingDetails = details?.endDateEmploymentStart === period.hiredOn
    || (details?.endDateEmploymentStart === undefined && periods.length === 1);
  return {
    originalStartDate: isAmendment ? '' : period.hiredOn,
    previousEndDate: matchingDetails && validDate(details?.endDate) && details.endDate >= period.hiredOn ? details.endDate : '',
  };
}

export function validateEmploymentContractRenewal(draft: EmploymentContractRenewalDraft): string[] {
  const errors: string[] = [];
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
  if (draft.reason.length > 400) errors.push('Le motif du renouvellement est limité à 400 caractères.');
  return errors;
}

export function renewalFileName(draft: EmploymentContractRenewalDraft) {
  return `Avenant-CDD-${employmentContractFilePerson(draft)}-${draft.renewalStartDate}-au-${draft.renewedEndDate}.pdf`;
}
