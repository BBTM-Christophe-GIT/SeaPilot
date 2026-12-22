import { describe, expect, it, vi } from 'vitest';
import { buildHumanResourcesDashboard, buildPermanentWorkforceTurnover, buildStaffEvolution, buildWorkforceExitBreakdown, buildWorkforceTurnover, fetchAllPeople, getHrRosterReturnOn, getPersonEmploymentPeriods, isPersonEmployedOn, isPersonFormerOn, mapPersonRows, validateEmploymentPeriods, type EmploymentPeriod, type HrDocumentRecord } from './peopleQueries';

const period = (hiredOn: string, departedOn = '', contractType = 'CDI', departureReason = ''): EmploymentPeriod => ({ hiredOn, departedOn, contractType, departureReason });
function makePerson(periods: EmploymentPeriod[]) {
  const last = periods[periods.length - 1];
  return mapPersonRows([{ id: 1, first_name: 'Jean', last_name: 'MARTIN', function_label: 'Capitaine', active: true,
    hired_on: last.hiredOn, departed_on: last.departedOn, contract_type: last.contractType, departure_reason: last.departureReason, employment_periods: periods } as never])[0];
}

describe('employment history and workforce indicators', () => {
  it('separates current medical validity from renewals after a departure and keeps past records readable', () => {
    const current = makePerson([period('2026-01-01', '2027-01-15', 'CDD')]);
    const former = { ...makePerson([period('2026-01-01', '2026-12-01')]), id: 2 };
    const trainee = { ...makePerson([period('2026-01-01', '2026-12-31', 'Stage'), period('2027-02-01')]), id: 3 };
    const docs = [
      { personId: 1, categoryKey: 'medical_visit', expiresOn: '2027-01-15', status: 'renew_due' },
      { personId: 1, categoryKey: 'deck', expiresOn: '2027-01-14', status: 'valid' },
      { personId: 1, categoryKey: 'safety_training', expiresOn: '2027-02-03', status: 'valid' },
      { personId: 1, categoryKey: 'administrative', expiresOn: '2026-12-21', status: 'renew_due' },
      { personId: 2, categoryKey: 'medical_visit', expiresOn: '2026-12-01', status: 'expired' },
    ] as HrDocumentRecord[];
    const dashboard = buildHumanResourcesDashboard([current, former, trainee], docs, '2026-12-22');
    expect(dashboard.metrics).toMatchObject({
      activePeople: 2, trainees: 1, seafarerPeople: 1, urgent: 1, expiredDocuments: 1, renewalDue: 2,
      certificateRenewals: 1, medicalVisitRenewals: 0, otherRenewals: 1, medicalComplianceRate: 100,
    });
    expect(dashboard.groups[0].people).toHaveLength(3);
    const filtered = buildHumanResourcesDashboard([current], [docs[1]], '2026-12-22', docs);
    expect(filtered.metrics).toMatchObject({ medicalComplianceRate: 100, renewalDue: 1, urgent: 0 });
  });

  it('rechecks the 90-day window and does not count expired, future or pending visits as compliant', () => {
    const docs = [
      { personId: 1, categoryKey: 'medical_visit', expiresOn: '2026-12-21', status: 'valid' },
      { personId: 1, categoryKey: 'medical_visit', expiresOn: '2027-01-01', status: 'pending_validation' },
      { personId: 1, categoryKey: 'medical_visit', issuedOn: '2027-01-01', expiresOn: '2028-01-01', status: 'valid' },
      { personId: 1, categoryKey: 'medical_visit', status: 'missing' },
      { personId: 1, categoryKey: 'deck', expiresOn: '2027-03-22', status: 'valid' },
      { personId: 1, categoryKey: 'deck', expiresOn: '2027-03-23', status: 'valid' },
    ] as HrDocumentRecord[];
    expect(buildHumanResourcesDashboard([makePerson([period('2024-01-01')])], docs, '2026-12-22').metrics)
      .toMatchObject({ urgent: 2, missing: 1, medicalComplianceRate: 0, renewalDue: 2, certificateRenewals: 1 });
  });

  it('anticipates the next return in the roster without counting gaps, first hires or inactive files', () => {
    const previous = period('2026-08-01', '2026-12-01', 'CDD');
    const next = period('2027-01-12', '2027-01-26', 'CDD');
    const person = makePerson([previous, next, period('2027-04-01')]);
    expect(getHrRosterReturnOn(person, '2026-11-30')).toBeNull();
    expect(getHrRosterReturnOn(person, '2026-12-01')).toBe('2027-01-12');
    expect(getHrRosterReturnOn(person, '2027-01-12')).toBeNull();
    expect(getHrRosterReturnOn(person, '2027-01-26')).toBe('2027-04-01');
    expect(getHrRosterReturnOn({ ...person, active: false }, '2026-12-21')).toBeNull();
    expect(getHrRosterReturnOn(makePerson([next]), '2026-12-21')).toBeNull();
    expect(getHrRosterReturnOn(makePerson([previous]), '2026-12-21')).toBeNull();
    expect(isPersonEmployedOn(person, '2026-12-21')).toBe(false);
    expect(isPersonEmployedOn(person, '2027-01-12')).toBe(true);
  });

  it('keeps historical employment and excludes the gap before rehire', () => {
    const person = makePerson([period('2024-01-01', '2025-03-01'), period('2026-02-01')]);
    expect(isPersonEmployedOn(person, '2024-12-31')).toBe(true);
    expect(isPersonEmployedOn(person, '2025-03-01')).toBe(false);
    expect(isPersonFormerOn(person, '2025-12-31')).toBe(true);
    expect(isPersonEmployedOn(person, '2026-02-01')).toBe(true);
    expect(isPersonFormerOn(person, '2026-07-01')).toBe(false);
    expect(buildStaffEvolution([person], [2024, 2025, 2026], '2026-07-01').map((point) => point.count)).toEqual([1, 0, 1]);
  });

  it('counts every departure even when a person has been rehired, by the period contract and reason', () => {
    const person = makePerson([period('2025-01-01', '2026-02-01', 'CDI', 'Démission'), period('2026-03-01', '2026-04-01', 'CDD', 'Fin de contrat'), period('2026-05-01', '', 'CDD')]);
    expect(buildWorkforceTurnover([person], '2026-07-01', '2026-01-01').departures).toBe(2);
    expect(buildPermanentWorkforceTurnover([person], '2026-07-01', '2026-01-01').departures).toBe(1);
    expect(buildPermanentWorkforceTurnover([person], '2026-07-01', '2026-01-01').headcountEnd).toBe(0);
    expect(buildWorkforceExitBreakdown([person], '2026-07-01', '2026-01-01')).toMatchObject({
      departures: 2, byContract: [{ label: 'CDI', count: 1 }, { label: 'CDD', count: 1 }],
      byReason: [{ label: 'Fin de contrat', count: 1 }, { label: 'Démission', count: 1 }],
    });
  });

  it('calculates cumulative worked tenure without counting absence between periods', () => {
    const person = makePerson([period('2020-01-01', '2021-01-01'), period('2026-01-01')]);
    expect(buildHumanResourcesDashboard([person], [], '2026-07-01').metrics.averageTenureYears).toBe(1.5);
  });

  it('retains legacy single-period records and same-day departures', () => {
    const person = makePerson([period('2026-03-04', '2026-03-04')]);
    delete person.employmentPeriods;
    expect(getPersonEmploymentPeriods(person)).toEqual([period('2026-03-04', '2026-03-04')]);
    expect(validateEmploymentPeriods(getPersonEmploymentPeriods(person))).toBeNull();
    expect(isPersonEmployedOn(person, '2026-03-04')).toBe(false);
  });

  it('rejects overlapping, open-ended previous periods and impossible dates', () => {
    expect(validateEmploymentPeriods([period('2026-01-01'), period('2026-04-01')])).toMatch(/chevaucher/);
    expect(validateEmploymentPeriods([period('2026-01-01', '2026-04-02'), period('2026-04-01')])).toMatch(/chevaucher/);
    expect(validateEmploymentPeriods([period('2026-02-30')])).toMatch(/valide/);
    expect(validateEmploymentPeriods([period('2026-03-04', '2026-03-03')])).toMatch(/précéder/);
    expect(validateEmploymentPeriods([period('2026-01-01', '2026-04-01'), period('2026-04-01')])).toBeNull();
  });

  it('reconciles all renewal categories without labelling administrative documents as certificates', () => {
    const documents = ['certificate', 'medical_visit', 'medical_visit', 'administrative'].map((categoryKey, id) => ({ id, personId: 1, categoryKey, status: 'renew_due' }) as HrDocumentRecord);
    const metrics = buildHumanResourcesDashboard([makePerson([period('2026-01-01')])], documents, '2026-07-01').metrics;
    expect(metrics.renewalDue).toBe(4);
    expect(metrics.certificateRenewals).toBe(1);
    expect(metrics.medicalVisitRenewals).toBe(2);
    expect(metrics.otherRenewals).toBe(1);
    expect(metrics.certificateRenewals + metrics.medicalVisitRenewals + metrics.otherRenewals).toBe(metrics.renewalDue);
  });

  it('loads beyond the server row limit with stable pages', async () => {
    const range = vi.fn().mockImplementation((offset: number) => Promise.resolve({ data: Array.from({ length: offset === 0 ? 500 : 2 }, (_, index) => ({ id: offset + index + 1, first_name: 'Jean', last_name: 'MARTIN' })), error: null }));
    const query = { order: vi.fn().mockReturnThis(), range };
    const client = { from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(query) }) };
    const people = await fetchAllPeople(client as never);
    expect(people).toHaveLength(502);
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(query.order).toHaveBeenCalledWith('id', { ascending: true });
  });
});
