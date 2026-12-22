import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildHumanResourcesDashboard, type HrDocumentRecord, type PersonRecord } from './peopleQueries';
import { buildAnnualHrIndicators, buildTrainingPlanReport, openTrainingPlanReport } from './trainingPlanReport';
import { DEFAULT_TRAINING_COSTS } from './trainingCosts';

function person(
  id: number,
  firstName: string,
  lastName: string,
  active = true,
  hiredOn = '2024-01-01',
  departedOn = '',
): PersonRecord {
  return {
    active,
    contractType: 'CDI',
    departedOn,
    firstName,
    functionLabel: 'Capitaine',
    hiredOn,
    id,
    lastName,
    roleLabel: 'Navigant',
  } as PersonRecord;
}

function document(
  id: number,
  personId: number,
  title: string,
  expiresOn: string,
  categoryKey = 'safety_training',
): HrDocumentRecord {
  return { categoryKey, expiresOn, id, personId, title } as HrDocumentRecord;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildTrainingPlanReport', () => {
  it('applies the saved cent prices to actions, group totals and budget, including free and optional training', () => {
    const report = buildTrainingPlanReport({
      costs: { ...DEFAULT_TRAINING_COSTS, cfbs: 155525, cgo: 0, em1: 10, em2: 25322, em3: 20 },
      people: [person(1, 'Marie', 'MARIN'), person(2, 'Louis', 'TEST')],
      generatedOn: new Date('2026-12-22T12:00:00'),
      documents: [
        document(1, 1, 'CFBS', '2027-01-02'), document(2, 2, 'CFBS', '2027-02-02'),
        document(3, 1, 'CGO', '2027-02-01'), document(4, 1, 'EM I', '2027-03-01'),
        document(5, 1, 'EM II', '2027-04-01'), document(6, 2, 'Enseignement Médical de niveau II', '2027-05-01'),
        document(7, 2, 'EM III', '2027-06-01'), document(8, 2, 'Visite', '2027-02-28', 'medical_visit'),
      ],
    });
    expect(report.trainingGroups.map(group => group.subtotal)).toEqual([3110.5, 0, 0.1, 506.44, 0.2]);
    expect(report.trainingGroups[0].actions.map(action => action.unitCost)).toEqual([1555.25, 1555.25]);
    expect(report).toMatchObject({ totalActions: 7, totalCost: 3617.24, medicalCertificateCount: 1 });
  });

  it('budgets both tables only during a contract, including fixed-term and trainee departures', () => {
    const people = [
      person(1, 'Aline', 'MARIN'),
      { ...person(2, 'Luc', 'PARTI', true, '2026-03-09', '2026-06-30'), contractType: 'CDD' },
      { ...person(3, 'Léa', 'FIN', true, '2026-08-01', '2026-12-31'), contractType: 'CDD' },
      { ...person(4, 'Alex', 'STAGE', true, '2026-12-01', '2027-03-01'), contractType: 'Stage' },
      person(5, 'Tom', 'SANS DATE', true, ''),
    ];
    const report = buildTrainingPlanReport({
      people, generatedOn: new Date('2026-12-22T12:00:00'), indicatorYear: 2025,
      documents: [
        document(1, 1, 'CFBS', '2027-09-20'),
        document(2, 2, 'CFBS', '2027-11-21'),
        document(3, 3, 'CGO', '2027-03-01'),
        document(4, 4, 'CRO', '2027-02-28'),
        document(5, 4, 'CGO', '2027-03-01'),
        document(6, 5, 'CFBS', '2027-01-01'),
        document(7, 1, 'CGO', '2027-02-30'),
        ...people.map(p => document(10 + p.id, p.id, 'Visite', '2027-03-01', 'medical_visit')),
        document(20, 4, 'Visite', '2027-02-28', 'medical_visit'),
      ],
    });
    expect(report).toMatchObject({ targetYear: 2027, totalActions: 2, totalCost: 2000, medicalCertificateCount: 2 });
    expect(report.trainingGroups.map(group => group.subtotal)).toEqual([1400, 600]);
    expect(report.medicalCertificates.map(row => row.personName)).toEqual(['Alex STAGE', 'Aline MARIN']);
    expect(report.headlineIndicator.year).toBe(2025);
  });

  it('uses the catalogue abbreviations, distinguishes levels and never bills a medical visit or a surname', () => {
    const report = buildTrainingPlanReport({
      people: [person(1, 'Anne', 'LACROIX')], generatedOn: new Date('2026-12-22T12:00:00'),
      documents: [
        document(1, 1, 'Anne LACROIX - EM I - 2027.pdf', '2027-01-31'),
        document(2, 1, 'EM III', '2027-02-28'),
        document(3, 1, 'Enseignement Médical de niveau II', '2027-04-01'),
        document(4, 1, 'Anne LACROIX - CFBS', '2027-03-01', 'medical_visit'),
        document(5, 1, 'Anne LACROIX - Pièce', '2027-03-01', 'administrative'),
      ],
    });
    expect(report.trainingGroups.map(group => group.subtotal)).toEqual([200, 2000]);
    expect(report).toMatchObject({ totalActions: 2, totalCost: 2200, medicalCertificateCount: 1 });
  });

  it('preserves earlier hires and exits, skips gaps and agrees with dashboard tenure after a rehire', () => {
    const employee = { ...person(1, 'Julie', 'RETOUR', true, '2027-03-01'), employmentPeriods: [
      { hiredOn: '2020-01-01', departedOn: '2021-01-01', contractType: 'CDI', departureReason: '' },
      { hiredOn: '2026-01-01', departedOn: '2027-01-01', contractType: 'CDD', departureReason: '' },
      { hiredOn: '2027-03-01', departedOn: '', contractType: 'CDI', departureReason: '' },
    ] };
    const report = buildTrainingPlanReport({
      people: [employee], generatedOn: new Date('2026-07-01T12:00:00'),
      documents: ['2027-01-01', '2027-02-28', '2027-03-01'].flatMap((date, index) => [
        document(index, 1, 'CGO', date), document(index + 3, 1, 'Visite', date, 'medical_visit'),
      ]),
    });
    expect(report.annualIndicators[0]).toMatchObject({ year: 2020, averageTenureYears: 1 });
    expect(report.annualIndicators[1]).toMatchObject({ permanentDepartures: 1, peopleWithTenure: 0 });
    expect(report.headlineIndicator.averageTenureYears).toBe(1.5);
    expect(report.headlineIndicator.averageTenureYears).toBe(
      buildHumanResourcesDashboard([employee], [], '2026-07-01').metrics.averageTenureYears,
    );
    expect(report.trainingGroups[0].actions.map(row => row.expiresOn)).toEqual(['2027-03-01']);
    expect(report.medicalCertificates.map(row => row.expiresOn)).toEqual(['2027-03-01']);
  });

  it('recreates the SPFx training plan rules for the following year', () => {
    const people = [
      person(1, 'Adrien', 'BOIS'),
      person(2, 'Arthur', 'RICHER'),
      person(3, 'Mathieu', 'QUESNOT'),
      person(4, 'Arnaud', 'HAUTEMANIERE'),
      person(5, 'David', 'FIDELIN'),
      person(6, 'Alexandre', 'ROUPSARD'),
      person(7, 'Ancien', 'INACTIF', false, '2023-01-01', '2025-06-30'),
    ];
    const documents = [
      document(1, 1, 'CFBS', '2027-09-20'),
      document(2, 2, "CGO - Certificat Général d'Opérateur", '2027-02-02'),
      document(3, 3, 'CRO', '2027-06-29'),
      document(4, 4, 'Enseignement Médical de niveau I', '2027-12-08'),
      document(5, 5, 'Enseignement Médical de niveau III', '2027-11-17'),
      document(6, 6, "Certificat Médical d'Aptitude à la Navigation Maritime", '2027-08-27', 'medical_visit'),
      document(7, 1, 'CFBS hors année', '2028-01-05'),
      document(8, 7, 'CFBS inactif', '2027-03-02'),
    ];

    const report = buildTrainingPlanReport({
      documents,
      generatedOn: new Date('2026-07-12T12:00:00'),
      people,
    });

    expect(report.targetYear).toBe(2027);
    expect(report.totalActions).toBe(5);
    expect(report.totalCost).toBe(5000);
    expect(report.medicalCertificateCount).toBe(1);
    expect(report.fileName).toBe('Plan-de-Formation-2027.pdf');
    expect(report.trainingGroups[0].actions[0].personName).toBe('Adrien BOIS');
    expect(report.medicalCertificates[0].personName).toBe('Alexandre ROUPSARD');
    expect(report.annualIndicators[0].year).toBe(2023);
    expect(report.annualIndicators.at(-1)?.year).toBe(2026);
  });

  it('calculates annual CDI turnover, all-contract exits and tenure from the first hire year', () => {
    const indicators = buildAnnualHrIndicators(
      [
        person(1, 'Alice', 'ACTIVE', true, '2020-01-01'),
        person(2, 'Bob', 'DEPARTED', false, '2021-01-01', '2022-06-30'),
      ],
      new Date('2023-07-01T12:00:00'),
    );

    expect(indicators.map((indicator) => indicator.year)).toEqual([2020, 2021, 2022, 2023]);
    expect(indicators[2]).toMatchObject({
      exitAverageHeadcount: 1.49,
      exitDepartures: 1,
      exitRate: 66.9,
      headcountEnd: 1,
      headcountStart: 2,
      permanentAverageHeadcount: 1.49,
      permanentDepartures: 1,
      permanentTurnoverRate: 66.9,
    });
    expect(indicators[3].peopleWithTenure).toBe(1);
    expect(indicators[3].averageTenureYears).toBe(3.5);
  });

  it('ends the indicator series at the year selected in the workforce filter', () => {
    const report = buildTrainingPlanReport({
      documents: [],
      generatedOn: new Date('2026-07-12T12:00:00'),
      indicatorYear: 2022,
      people: [
        person(1, 'Alice', 'ACTIVE', true, '2020-01-01'),
        person(2, 'Bob', 'DEPARTED', false, '2021-01-01', '2022-06-30'),
      ],
    });

    expect(report.indicatorYear).toBe(2022);
    expect(report.annualIndicators.map((indicator) => indicator.year)).toEqual([2020, 2021, 2022]);
    expect(report.headlineIndicator.year).toBe(2022);
    expect(report.annualIndicators.at(-1)).toMatchObject({
      exitDepartures: 1,
      permanentDepartures: 1,
      year: 2022,
    });
  });

  it('uses a trailing twelve-month headline when all years are selected', () => {
    const report = buildTrainingPlanReport({
      documents: [],
      generatedOn: new Date('2026-07-24T12:00:00'),
      people: [
        person(1, 'Alice', 'ACTIVE', true, '2020-01-01'),
        person(2, 'Bob', 'DEPARTED', false, '2021-01-01', '2025-09-30'),
      ],
    });

    expect(report.indicatorYear).toBeNull();
    expect(report.headlineIndicator).toMatchObject({
      endsOn: '2026-07-24',
      exitDepartures: 1,
      permanentDepartures: 1,
      startsOn: '2025-07-24',
    });
    expect(report.annualIndicators.at(-1)).toMatchObject({
      exitDepartures: 0,
      permanentDepartures: 0,
      year: 2026,
    });
  });

  it('reports a blocked popup without attempting to generate the PDF', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const load = vi.fn();
    await expect(openTrainingPlanReport(load)).resolves.toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('reserves the popup during the click and closes it on a pricing failure', async () => {
    const popup = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const load = vi.fn().mockRejectedValue(new Error('Tarifs indisponibles'));
    await expect(openTrainingPlanReport(load)).rejects.toThrow('Tarifs indisponibles');
    expect(open).toHaveBeenCalledBefore(load);
    expect(popup.close).toHaveBeenCalledOnce();
  });
});
