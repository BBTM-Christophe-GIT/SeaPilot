import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanningBoardingCertificateDialog } from './PlanningBoardingCertificateDialog';
import { generateBoardingCertificate } from './planningBoardingCertificate';
import { EMPTY_PLANNING_OVERVIEW } from './usePlanningOverview';
import { boardingCertificatePeople } from './boardingCertificatePeople';

vi.mock('./planningBoardingCertificate', () => ({ generateBoardingCertificate: vi.fn() }));

const overview = {
  ...EMPTY_PLANNING_OVERVIEW,
  people: [
    { id: 10, firstName: 'Anne', lastName: 'MARTIN', functionLabel: 'Capitaine', gradeLabel: '', roleLabel: '', contractType: 'CDI', hiredOn: '', departedOn: '', active: true },
    { id: 11, firstName: 'Paul', lastName: 'DURAND', functionLabel: 'Matelot', gradeLabel: '', roleLabel: '', contractType: 'CDI', hiredOn: '', departedOn: '', active: false },
  ],
  vessels: [
    { id: 1, name: 'COTENTIN', acronym: 'CTN', active: true, registrationNumber: 'CT-01' },
    { id: 2, name: 'GOURY', acronym: 'GY', active: false },
  ],
  assignments: ['2022-07', '2026-07'].map((month, index) => ({
    id: index + 1, vesselId: 1, vesselName: 'COTENTIN', captainPersonId: null, captainName: '',
    crewPersonId: 10, crewName: 'Anne MARTIN', startsOn: month + '-10', endsOn: month + '-15',
    startsAt: '', endsAt: '', assignmentRole: 'Capitaine', statusLabel: 'En Mer',
    confirmationStatus: 'confirmed' as const, watchGroup: 'A', comments: '', sourceLabel: 'test',
  })),
};

const watchDocument = {
  id: 21, personId: 10, personName: 'Anne MARTIN', categoryKey: 'deck', title: 'Chef de Quart 500',
  status: 'valid', issuedOn: '2026-07-13', expiresOn: '2031-07-13', requiresCaptainValidation: false,
  medicalRestriction: '', medicalUnfit: false, fileUrl: '',
};

describe('Planning boarding certificate dialog', () => {
  beforeEach(() => {
    vi.mocked(generateBoardingCertificate).mockResolvedValue({ blob: new Blob(['test']), fileName: 'attestation.docx', data: {} as never });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  it('uses all recorded En Mer periods, all vessels by default and PDF by default', async () => {
    const user = userEvent.setup();
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={overview} />);

    expect(screen.getByRole('dialog', { name: "Attestation d'armement" })).toBeInTheDocument();
    expect(screen.getByLabelText('Date de début')).toHaveValue('all');
    expect(screen.getByLabelText('Fonction occupée')).toBeDisabled();
    expect(screen.queryByLabelText('Du')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Au')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Format')).toHaveValue('pdf');
    expect(screen.getByText('Tous les navires', { selector: 'summary' })).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Marin' }));
    await user.click(screen.getByRole('option', { name: 'Anne MARTIN' }));
    await user.click(screen.getByText('Tous les navires', { selector: 'summary' }));
    await user.click(screen.getByLabelText('GOURY (GY)'));
    await user.selectOptions(screen.getByLabelText('Format'), 'docx');
    await user.click(screen.getByRole('button', { name: "Générer l’attestation" }));

    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('docx', overview, {
      personId: 10,
      vesselIds: [1],
    }, { signature: expect.any(ArrayBuffer) }));
  });

  it('searches keywords, rejects free text, supports the keyboard and clears the previous start when changing sailor', async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    const people = [{ ...overview.people[0], firstName: 'Élise', sailorNumber: 'MA-123' }, overview.people[1]];
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={close} overview={{ ...overview, people }} />);
    const input = screen.getByRole('combobox', { name: 'Marin' });
    const submit = screen.getByRole('button', { name: 'Générer l’attestation' });
    await user.type(input, 'mart elis 123');
    expect(screen.getByRole('option', { name: 'Élise MARTIN' })).toBeVisible();
    expect(screen.queryByRole('option', { name: 'Paul DURAND' })).toBeNull();
    expect(submit).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(input).toHaveValue('Élise MARTIN');
    await user.selectOptions(screen.getByLabelText('Fonction occupée'), 'Capitaine');
    expect(screen.getByRole('option', { name: 'Date d’embauche' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Date de début'), 'manual');
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Début manuel'), { target: { value: '2026-07-14' } });
    await user.click(submit);
    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('pdf', expect.anything(),
      expect.objectContaining({ personId: 10, startsOn: '2026-07-14' }), expect.anything()));
    await user.click(input);
    await user.keyboard('absent');
    expect(screen.getByText('Aucun marin trouvé.')).toBeVisible();
    expect(submit).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(close).not.toHaveBeenCalled();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(input).toHaveValue('Paul DURAND');
    expect(screen.getByLabelText('Fonction occupée')).toHaveValue('');
    expect(screen.getByLabelText('Date de début')).toHaveValue('all');
    expect(screen.queryByLabelText('Début manuel')).toBeNull();
  });

  it('keeps the part on or after the manual start for a planned service and its manual replacement', async () => {
    const user = userEvent.setup();
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={overview} />);
    await user.type(screen.getByLabelText('Marin'), 'martin{Enter}');
    const setDate = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    const mode = screen.getByLabelText('Date de début');
    await user.selectOptions(mode, 'manual');
    setDate('Début manuel', '2026-07-13');
    expect(screen.getByText('13/07/2026 au 15/07/2026')).toBeVisible();
    expect(screen.getByRole('option', { name: 'Capitaine · 3 jours' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retirer la période du 13\/07/ }));
    await user.click(screen.getByRole('button', { name: 'Ajouter une période' }));
    setDate('Du', '2026-07-10');
    setDate('Au', '2026-07-15');
    await user.selectOptions(screen.getByLabelText('Navire'), '1');
    await user.type(screen.getByLabelText('Fonction à bord'), 'Lieutenant');
    await user.click(screen.getByRole('button', { name: 'Valider la période' }));
    expect(screen.getByText('13/07/2026 au 15/07/2026')).toBeVisible();
    expect(screen.getByRole('option', { name: 'Lieutenant · 3 jours' })).toBeInTheDocument();
    await user.selectOptions(mode, 'all');
    expect(screen.getByText('10/07/2026 au 12/07/2026')).toBeVisible();
    expect(screen.getByText('12 jours')).toBeVisible();
    expect(overview.assignments[1].startsOn).toBe('2026-07-10');
  });

  it('uses the single dated watch document and never substitutes an expiry date or another sailor’s document', async () => {
    const user = userEvent.setup();
    const records = { ...overview, hrDocuments: [
      watchDocument,
      { ...watchDocument, id: 22, title: 'Capitaine 200' },
      { ...watchDocument, id: 23, personId: 11, issuedOn: '' },
      { ...watchDocument, id: 24, personId: 11, issuedOn: '2026-02-31' },
    ] };
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={records} />);
    const mode = screen.getByLabelText('Date de début');
    const sailor = screen.getByLabelText('Marin');
    await user.type(sailor, 'martin{Enter}');
    await user.selectOptions(mode, 'quart');
    expect(screen.getByLabelText('Document RH / Brevets')).toHaveDisplayValue('Chef de Quart 500 · 13/07/2026');
    expect(screen.getByText('13/07/2026 au 15/07/2026')).toBeVisible();
    const submit = screen.getByRole('button', { name: 'Générer l’attestation' });
    await user.click(submit);
    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('pdf', records, {
      personId: 10, vesselIds: expect.arrayContaining([1, 2]), startsOn: '2026-07-13',
    }, expect.anything()));
    await user.click(sailor);
    await user.keyboard('durand{Enter}');
    expect(mode).toHaveValue('all');
    await user.selectOptions(mode, 'quart');
    expect(screen.getByText(/Aucun document « quart »/)).toBeVisible();
    expect(submit).toBeDisabled();
  });

  it('lets the user choose among distinct issue dates from current and linked HR files', async () => {
    const user = userEvent.setup();
    const main = { ...overview.people[0], birthDate: '1980-02-02' };
    const legacy = { ...main, id: 30, lastName: 'MARTIN ANCIEN', active: false };
    const records = { ...overview, people: [main, legacy], hrDocuments: [
      { ...watchDocument, id: 25, personId: 30, title: 'CHEF DE QUART 500', issuedOn: '2022-07-14' },
      watchDocument,
      { ...watchDocument, id: 26, title: 'Chef de quart 500' },
    ] };
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={records} />);
    await user.type(screen.getByLabelText('Marin'), 'martin{Enter}');
    await user.selectOptions(screen.getByLabelText('Date de début'), 'quart');
    const documents = screen.getByLabelText('Document RH / Brevets');
    expect(Array.from(documents.querySelectorAll('option'), option => option.textContent)).toEqual([
      'Choisir un document', 'Chef de Quart 500 · 13/07/2026', 'CHEF DE QUART 500 · 14/07/2022',
    ]);
    expect(screen.getByRole('button', { name: 'Générer l’attestation' })).toBeDisabled();
    await user.selectOptions(documents, '25');
    expect(screen.getByText('14/07/2022 au 15/07/2022')).toBeVisible();
    expect(screen.getByText('8 jours')).toBeVisible();
    await user.selectOptions(documents, '21');
    expect(screen.getByText('13/07/2026 au 15/07/2026')).toBeVisible();
    expect(screen.queryByText('14/07/2022 au 15/07/2022')).toBeNull();
  });

  it('filters by the function served and keeps an empty selection when a date excludes it', async () => {
    const user = userEvent.setup();
    const assignments = [{ ...overview.assignments[0], assignmentRole: '2nd Capitaine' }, overview.assignments[1]];
    const records = { ...overview, assignments };
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={records} />);
    await user.type(screen.getByLabelText('Marin'), 'martin{Enter}');
    const filter = screen.getByLabelText('Fonction occupée');
    const submit = screen.getByRole('button', { name: 'Générer l’attestation' });
    expect(filter).toHaveValue('');
    expect(screen.getByText('12 jours')).toBeVisible();
    await user.selectOptions(filter, '2nd Capitaine');
    expect(screen.getByText('10/07/2022 au 15/07/2022')).toBeVisible();
    expect(screen.queryByText('10/07/2026 au 15/07/2026')).toBeNull();
    await user.click(submit);
    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('pdf', records,
      expect.objectContaining({ functionLabel: '2nd Capitaine' }), expect.anything()));
    await user.selectOptions(screen.getByLabelText('Date de début'), 'manual');
    fireEvent.change(screen.getByLabelText('Début manuel'), { target: { value: '2026-07-15' } });
    expect(filter).toHaveDisplayValue('2nd Capitaine · 0 jour');
    expect(screen.getByText('Aucune période pour cette sélection.')).toBeVisible();
    expect(submit).toBeDisabled();
    await user.selectOptions(filter, 'Capitaine');
    expect(filter).toHaveDisplayValue('Capitaine · 1 jour');
    expect(screen.getByText('15/07/2026 au 15/07/2026')).toBeVisible();
    expect(submit).toBeEnabled();
  });

  it('allows one, several or all RH / Brevets contracts and submits only the checked periods', async () => {
    const user = userEvent.setup();
    const person = { ...overview.people[0], birthDate: '1980-02-02', hiredOn: '2025-01-01', employmentPeriods: [
      { hiredOn: '2022-01-01', departedOn: '2022-12-31', contractType: 'CDD' },
      { hiredOn: '2025-01-01', departedOn: '', contractType: 'CDI' },
    ] };
    const legacy = { ...person, id: 21, active: false, lastName: 'MARTIN ANCIEN', employmentPeriods: [person.employmentPeriods[0]] };
    const records = { ...overview, people: [legacy, person] };
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={records} />);
    await user.click(screen.getByLabelText('Marin'));
    expect(screen.queryByRole('option', { name: /ANCIEN/ })).toBeNull();
    await user.click(screen.getByRole('option', { name: 'Anne MARTIN' }));
    await user.selectOptions(screen.getByLabelText('Date de début'), 'hire');
    const period = screen.getByRole('group', { name: 'Périodes d’emploi · RH / Brevets' });
    const submit = screen.getByRole('button', { name: 'Générer l’attestation' });
    expect(submit).toBeDisabled();
    expect(period).toHaveTextContent('CDI · 01/01/2025 – en cours');
    const first = screen.getByRole('checkbox', { name: 'CDD · 01/01/2022 – 31/12/2022' });
    await user.click(screen.getByLabelText('Tous les contrats'));
    expect(screen.getByText('12 jours')).toBeVisible();
    expect(screen.getByRole('option', { name: 'Capitaine · 12 jours' })).toBeInTheDocument();
    await user.click(first);
    expect(screen.getByRole('option', { name: 'Capitaine · 6 jours' })).toBeInTheDocument();
    expect(screen.queryByText('10/07/2022 au 15/07/2022')).toBeNull();
    await user.click(first);
    await user.click(screen.getByLabelText(/CDI · 01\/01\/2025/));
    expect(screen.queryByText('10/07/2026 au 15/07/2026')).toBeNull();
    await user.click(submit);
    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('pdf', records, {
      personId: 10, aliasPersonIds: [21], vesselIds: expect.any(Array),
      contracts: [{ hiredOn: '2022-01-01', departedOn: '2022-12-31' }],
    }, expect.anything()));
  });

  it('uses the restricted directory and can find a single contract by a historical spelling', async () => {
    const user = userEvent.setup();
    const main = { ...overview.people[0], hiredOn: '2020-06-02' };
    const client = { from: vi.fn(() => ({ select: async () => ({ data: [{ alias_person_id: 31, canonical_person_id: 10 }] }) })) };
    const people = [main, { ...main, id: 31, lastName: 'MARTAIN' }];
    render(<PlanningBoardingCertificateDialog client={client as never} onClose={vi.fn()} overview={{ ...overview, people }} />);
    const input = screen.getByLabelText('Marin');
    await waitFor(() => expect(input).toBeEnabled());
    expect(client.from).toHaveBeenCalledWith('planning_boarding_certificate_aliases');
    await user.type(input, 'martain');
    await user.keyboard('{Enter}');
    expect(input).toHaveValue('Anne MARTIN');
    await user.selectOptions(screen.getByLabelText('Date de début'), 'hire');
    expect(screen.getByLabelText(/02\/06\/2020/)).toBeChecked();
  });

  it('removes, validates, adds and restores services only for the current document', async () => {
    const user = userEvent.setup();
    render(<PlanningBoardingCertificateDialog client={{} as never} previewMode onClose={vi.fn()} overview={overview} />);
    await user.type(screen.getByLabelText('Marin'), 'martin{Enter}');
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    await user.click(button(/Retirer la période du 10\/07\/2022/));
    expect(screen.queryByText('10/07/2022 au 15/07/2022')).toBeNull();
    await user.click(button('Ajouter une période'));
    expect(button('Générer l’attestation')).toBeDisabled();
    const setDate = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    setDate('Du', '2026-07-14');
    setDate('Au', '2026-07-13');
    await user.click(button('Valider la période'));
    expect(screen.getByRole('alert')).toHaveTextContent('précède');
    setDate('Au', '2026-07-20');
    await user.selectOptions(screen.getByLabelText('Navire'), '1');
    await user.type(screen.getByLabelText('Fonction à bord'), 'Lieutenant');
    await user.click(button('Valider la période'));
    expect(screen.getByRole('alert')).toHaveTextContent('existe déjà');
    setDate('Du', '2026-07-16');
    await user.click(button('Valider la période'));
    expect(screen.getByText('11 jours')).toBeVisible();
    await user.click(button('Générer l’attestation'));
    await waitFor(() => expect(generateBoardingCertificate).toHaveBeenCalledWith('pdf', overview,
      expect.objectContaining({ periods: [
        expect.objectContaining({ startsOn: '2026-07-10' }),
        expect.objectContaining({ startsOn: '2026-07-16', dayCount: 5, manual: true, functionLabel: 'Lieutenant' }),
      ] }), expect.anything()));
    const filter = screen.getByLabelText('Fonction occupée');
    await user.selectOptions(filter, 'Lieutenant');
    expect(filter).toHaveDisplayValue('Lieutenant · 5 jours');
    expect(screen.queryByText('10/07/2026 au 15/07/2026')).toBeNull();
    await user.click(button('Ajouter une période'));
    expect(screen.getByLabelText('Fonction à bord')).toHaveValue('Lieutenant');
    await user.click(button('Annuler l’ajout'));
    await user.click(button('Rétablir'));
    expect(filter).toHaveDisplayValue('Lieutenant · 0 jour');
    expect(button('Générer l’attestation')).toBeDisabled();
    await user.selectOptions(filter, '');
    expect(screen.getByText('12 jours')).toBeVisible();
    expect(screen.queryByText(/Ajout manuel/)).toBeNull();
    expect(overview.assignments).toHaveLength(2);
  });

  it('keeps homonyms and unconfirmed archived records separate', () => {
    const main = { ...overview.people[0], birthDate: '1982-02-02', sailorNumber: '123' };
    const other = { ...main, id: 20, sailorNumber: '456' };
    const old = { ...main, id: 30, lastName: 'MARTIN ANCIEN', active: false, sailorNumber: '' };
    const choices = boardingCertificatePeople([main, main, other, old], []);
    expect(choices.map(person => person.label)).toEqual(['Anne MARTIN · 123', 'Anne MARTIN · 456', 'Anne MARTIN ANCIEN']);
    expect(boardingCertificatePeople([main, { ...old, birthDate: '' }], [])).toHaveLength(2);
    expect(boardingCertificatePeople([main, { ...old, sailorNumber: '456' }], [])).toHaveLength(2);
  });
});
