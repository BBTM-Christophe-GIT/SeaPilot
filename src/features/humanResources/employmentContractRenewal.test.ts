import { describe, expect, it } from 'vitest';
import type { EmploymentContractRecord } from './employmentContractQueries';
import { renewalReference, renewalStartsOn, validateEmploymentContractRenewal } from './employmentContractRenewal';
import type { PersonRecord } from './peopleQueries';

const person = {
  id: 21, firstName: 'Ana', lastName: 'EXEMPLE', contractType: 'CDD', hiredOn: '2027-01-01', departedOn: '',
} as PersonRecord;
const draft = {
  personId: person.id, firstName: person.firstName, lastName: person.lastName, sailorNumber: '', reason: '',
  originalStartDate: '2027-01-15', previousEndDate: '2028-02-28', renewalStartDate: '2028-02-29',
  renewedEndDate: '2028-02-29', signatureDate: '2028-02-01',
};

function issued(inputData: Record<string, unknown>, personId = person.id) {
  return { personId, contractType: 'CDD', inputData } as EmploymentContractRecord;
}

describe('CDD renewal dates', () => {
  it('handles leap days, year boundaries and a one-day extension', () => {
    expect(renewalStartsOn('2028-02-28')).toBe('2028-02-29');
    expect(renewalStartsOn('2028-02-29')).toBe('2028-03-01');
    expect(renewalStartsOn('2026-12-31')).toBe('2027-01-01');
    expect(renewalStartsOn('2027-02-29')).toBe('');
    expect(renewalStartsOn('9999-12-31')).toBe('');
    expect(validateEmploymentContractRenewal(draft)).toEqual([]);
  });

  it.each([
    { originalStartDate: '' }, { originalStartDate: '2028-03-01' }, { previousEndDate: '2028-02-30' },
    { renewalStartDate: '2028-02-28' }, { renewalStartDate: '2028-03-01' }, { renewedEndDate: '2028-02-28' },
    { renewedEndDate: '' }, { firstName: ' ' }, { signatureDate: '' }, { reason: 'a'.repeat(401) },
  ])('rejects invalid renewal data %j', patch => {
    expect(validateEmploymentContractRenewal({ ...draft, ...patch })).not.toEqual([]);
  });

  it('uses the last issued renewal even when the initial CDD started after the hire date', () => {
    const initial = issued({ startDate: person.hiredOn, endDate: '2027-12-31' });
    const renewal = issued({ ...draft, documentKind: 'cdd-renewal', employmentStart: person.hiredOn });
    expect(renewalReference(person, null, [initial])).toEqual({ originalStartDate: person.hiredOn, previousEndDate: '2027-12-31' });
    expect(renewalReference(person, { endDate: '2027-09-30' }, [renewal, initial]))
      .toEqual({ originalStartDate: draft.originalStartDate, previousEndDate: draft.renewedEndDate });
  });

  it('does not carry over an older period, unbound details or another person’s document on rehire', () => {
    const rehire = { ...person, employmentPeriods: [
      { contractType: 'CDD', hiredOn: '2025-01-01', departedOn: '2026-01-01', departureReason: '' },
      { contractType: 'CDD', hiredOn: person.hiredOn, departedOn: '2027-06-30', departureReason: '' },
    ] };
    const otherDocuments = [
      issued({ ...draft, documentKind: 'cdd-renewal', employmentStart: '2025-01-01' }),
      issued({ startDate: person.hiredOn, endDate: '2027-08-31' }, 99),
    ];
    const details = { endDate: '2027-04-30' };
    expect(renewalReference(rehire, details, otherDocuments).previousEndDate).toBe('');
    expect(renewalReference(rehire, { ...details, endDateEmploymentStart: '2025-01-01' }, []).previousEndDate).toBe('');
    expect(renewalReference(rehire, { ...details, endDateEmploymentStart: person.hiredOn }, []).previousEndDate).toBe(details.endDate);
  });
});
