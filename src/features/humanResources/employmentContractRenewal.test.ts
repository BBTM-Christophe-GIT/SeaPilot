import { describe, expect, it } from 'vitest';
import type { EmploymentContractRecord } from './employmentContractQueries';
import { renewalReference, renewalStartsOn, validateEmploymentContractRenewal } from './employmentContractRenewal';
import type { PersonRecord } from './peopleQueries';

const person = {
  id: 21, firstName: 'Ana', lastName: 'EXEMPLE', contractType: 'CDD', hiredOn: '2027-01-01', departedOn: '',
} as PersonRecord;
const draft = {
  personId: person.id, firstName: person.firstName, lastName: person.lastName, sailorNumber: '', reason: '', renewalNumber: 1,
  originalStartDate: '2027-01-15', previousEndDate: '2028-02-28', renewalStartDate: '2028-02-29',
  renewedEndDate: '2028-02-29', signatureDate: '2028-02-01', signaturePlace: 'Le Rozel',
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
    { renewalNumber: 0 }, { renewalNumber: 3 }, { signaturePlace: '  ' },
    { originalStartDate: '' }, { originalStartDate: '2028-03-01' }, { previousEndDate: '2028-02-30' },
    { renewalStartDate: '2028-02-28' }, { renewalStartDate: '2028-03-01' }, { renewedEndDate: '2028-02-28' },
    { renewedEndDate: '' }, { firstName: ' ' }, { signatureDate: '' }, { reason: 'a'.repeat(401) },
  ])('rejects invalid renewal data %j', patch => {
    expect(validateEmploymentContractRenewal({ ...draft, ...patch })).not.toEqual([]);
  });

  it('uses the last issued renewal even when the initial CDD started after the hire date', () => {
    const initial = issued({ startDate: person.hiredOn, endDate: '2027-12-31' });
    const renewal = issued({ ...draft, documentKind: 'cdd-renewal', employmentStart: person.hiredOn });
    expect(renewalReference(person, null, [initial])).toMatchObject({ originalStartDate: person.hiredOn, previousEndDate: '2027-12-31' });
    expect(renewalReference(person, { endDate: '2027-09-30' }, [renewal, initial]))
      .toMatchObject({ originalStartDate: draft.originalStartDate, previousEndDate: draft.renewedEndDate, renewalNumber: 2 });
  });

  it('does not carry over an older period, unbound details or another person’s document on rehire', () => {
    const rehire = { ...person, employmentPeriods: [
      { contractType: 'CDD', hiredOn: '2025-01-01', departedOn: '2026-01-01', departureReason: '' },
      { contractType: 'CDD', hiredOn: person.hiredOn, departedOn: '', departureReason: '' },
    ] };
    const otherDocuments = [
      issued({ ...draft, documentKind: 'cdd-renewal', employmentStart: '2025-01-01' }),
      issued({ startDate: person.hiredOn, endDate: '2027-08-31' }, 99),
    ];
    const details = { endDate: '2027-04-30' };
    expect(renewalReference(rehire, details, otherDocuments)?.previousEndDate).toBe('');
    expect(renewalReference(rehire, { ...details, endDateEmploymentStart: '2025-01-01' }, [])?.previousEndDate).toBe('');
    expect(renewalReference(rehire, { ...details, endDateEmploymentStart: person.hiredOn }, [])?.previousEndDate).toBe(details.endDate);
  });

  it('keeps the explicit last day when HR departure is the first day off payroll', () => {
    const current = { ...person, departedOn: '2028-01-01' };
    const cdd = issued({ startDate: person.hiredOn, endDate: '2027-12-31' });
    const expected = { previousEndDate: '2027-12-31', renewalStartDate: '2028-01-01', renewedEndDate: '' };
    expect(renewalReference(current, null, [cdd])).toMatchObject(expected);
    expect(renewalReference(current, { endDate: '2027-12-31' }, [])).toMatchObject(expected);
  });

  it('uses the entire latest CDD chain and counts the same renewal in history and Documents only once', () => {
    const cdd = { contractType: 'CDD', hiredOn: '2026-07-01', departedOn: '2026-12-23', departureReason: '' };
    const one = { ...cdd, contractType: 'Avenant', hiredOn: '2026-12-24', departedOn: '2026-12-31' };
    const two = { ...one, hiredOn: '2027-01-01', departedOn: '2027-01-31' };
    const three = { ...one, hiredOn: '2027-02-01', departedOn: '2027-02-28' };
    const onePdf = issued({ documentKind: 'cdd-renewal', originalStartDate: cdd.hiredOn, renewalNumber: 1,
      employmentStart: one.hiredOn, renewalStartDate: one.hiredOn, renewedEndDate: one.departedOn });
    for (const documents of [[], [onePdf]]) {
      expect(renewalReference({ ...person, employmentPeriods: [two, cdd, one] }, null, documents)).toMatchObject({
        renewalNumber: 2, originalStartDate: cdd.hiredOn, previousEndDate: one.departedOn,
        renewalStartDate: two.hiredOn, renewedEndDate: two.departedOn,
      });
    }
    expect(renewalReference({ ...person, employmentPeriods: [cdd, one, two, three] }, null, [])?.renewalNumber).toBe(3);
    const fresh = { ...cdd, hiredOn: '2027-05-01', departedOn: '2027-06-30' };
    expect(renewalReference({ ...person, employmentPeriods: [cdd, one, two, fresh] }, null, [onePdf]))
      .toMatchObject({ renewalNumber: 1, originalStartDate: fresh.hiredOn, previousEndDate: fresh.departedOn });
  });

  it('retrieves a missing original date from a filed CDD ending immediately before the amendment', () => {
    const current = { ...person, contractType: 'Avenant', hiredOn: '2027-04-01', departedOn: '2027-06-30' };
    const cdd = issued({ startDate: '2027-01-01', endDate: '2027-03-31' });
    expect(renewalReference(current, null, [cdd])).toMatchObject({
      originalStartDate: '2027-01-01', previousEndDate: '2027-03-31', renewalStartDate: '2027-04-01',
      renewedEndDate: '2027-06-30', renewalNumber: 1,
    });
  });
});
