import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { EmploymentContractCreationDialog } from './EmploymentContractCreationDialog';
import { generateEmploymentContractPdf, generateEmploymentContractRenewalPdf } from './employmentContractPdf';
import { loadEmploymentContractDetails, loadEmploymentContracts, downloadEmploymentContractSigner, saveEmploymentContract, type EmploymentContractRecord } from './employmentContractQueries';
import { loadHrSalaryGrid } from './salaryGridQueries';
import { saveEmploymentContractBlob } from './EmploymentContractsSection';
import type { PersonRecord } from './peopleQueries';

vi.mock('./employmentContractPdf', () => ({ generateEmploymentContractPdf: vi.fn(), generateEmploymentContractRenewalPdf: vi.fn() }));
vi.mock('./EmploymentContractsSection', () => ({ saveEmploymentContractBlob: vi.fn() }));
vi.mock('./salaryGridQueries', () => ({ loadHrSalaryGrid: vi.fn() }));
vi.mock('./employmentContractQueries', () => ({ loadEmploymentContractDetails: vi.fn(), loadEmploymentContracts: vi.fn(), downloadEmploymentContractSigner: vi.fn(), saveEmploymentContract: vi.fn() }));
vi.mock('./hrDocumentNotifications', async (importOriginal) => ({
  ...await importOriginal<typeof import('./hrDocumentNotifications')>(), getParisDateKey: () => '2026-11-04',
}));
const client = {} as SupabaseClient;
const person = { id: 7, firstName: 'Alice', lastName: 'DEMO', hiredOn: '2026-01-01', departedOn: '',
  contractType: 'CDI', birthDate: '1990-01-01', birthPlace: 'Ville fictive', postalAddress: '1 rue de démonstration',
  sailorNumber: 'DEMO-001', functionLabel: 'Capitaine', enimCategory: 15, enimFunctionCode: 'AA01A', active: true } as PersonRecord;
const details = { socialSecurityNumber: 'DEMONSTRATION-001', vesselNames: 'Navire fictif', salaryGridRowId: 'poste-a', endDate: '2026-12-31' };
const blob = new Blob(['demo-pdf'], { type: 'application/pdf' });
const record = { id: 1 } as EmploymentContractRecord;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-04T10:00:00Z'));
  vi.clearAllMocks();
  vi.mocked(loadEmploymentContractDetails).mockResolvedValue(details);
  vi.mocked(loadEmploymentContracts).mockResolvedValue([]);
  vi.mocked(loadHrSalaryGrid).mockResolvedValue({ companyId: 1, revision: 2, updatedAt: '', rows: [{
    id: 'poste-a', positionLabel: 'Poste de démonstration', ccn: 'Officier', enimCategory: '15',
    conventionalAnnualBase: 30000, indexationPercent: 10, annualGross: 33000, annualPremium: 3000, totalAnnualBase: 36000, active: true,
  }] });
  vi.mocked(downloadEmploymentContractSigner).mockResolvedValue({ signature: { id: 2, personId: 3, signerName: 'Benjamin BON',
    mimeType: 'image/png', storageBucket: 'working-time-signatures', storagePath: 'fake.png', fileSizeBytes: 3, sha256: 'a'.repeat(64) },
    blob: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } as Blob });
  vi.mocked(generateEmploymentContractPdf).mockResolvedValue(blob);
  vi.mocked(generateEmploymentContractRenewalPdf).mockResolvedValue(blob);
  vi.mocked(saveEmploymentContract).mockResolvedValue(record);
});
afterEach(() => { vi.useRealTimers(); });

describe('ribbon contract creation from recorded RH data', () => {
  it('lists active profiles with a current or scheduled period once, including rehires, trainees and office staff', () => {
    const people = [
      person,
      { ...person, id: 8, lastName: 'FUTUR_DEPART', departedOn: '2026-11-05' },
      { ...person, id: 9, lastName: 'ANCIEN', departedOn: '2026-11-03' },
      { ...person, id: 10, lastName: 'DEPART_AUJOURDHUI', departedOn: '2026-11-04' },
      { ...person, id: 11, lastName: 'EMBAUCHE_FUTURE', hiredOn: '2026-11-05' },
      { ...person, id: 12, lastName: 'ARCHIVE', active: false },
      { ...person, id: 13, lastName: 'REEMBAUCHE', departedOn: '2025-01-01', employmentPeriods: [
        { hiredOn: '2024-01-01', departedOn: '2025-01-01', contractType: 'CDI', departureReason: '' },
        { hiredOn: '2026-11-01', departedOn: '', contractType: 'CDI', departureReason: '' },
      ] },
      { ...person, id: 14, lastName: 'STAGIAIRE', functionLabel: 'Stagiaire', roleLabel: 'Stagiaire' },
      { ...person, id: 15, lastName: 'SEDENTAIRE', functionLabel: 'Président', roleLabel: 'Sédentaire' },
      { ...person, id: 16, lastName: 'RETOUR', employmentPeriods: [
        { hiredOn: '2026-01-01', departedOn: '2026-11-06', contractType: 'CDD', departureReason: '' },
        { hiredOn: '2026-11-09', departedOn: '', contractType: 'CDI', departureReason: '' },
      ] },
    ];
    render(<EmploymentContractCreationDialog client={client} people={people}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(within(screen.getByLabelText('Collaborateur')).getAllByRole('option').map(option => (option as HTMLOptionElement).value))
      .toEqual(['', '7', '8', '11', '13', '14', '15', '16']);
    expect(screen.getByRole('option', { name: /EMBAUCHE_FUTURE/ })).toHaveTextContent('à partir du 05/11/2026');
    expect(screen.getByRole('option', { name: /RETOUR/ })).toHaveTextContent('à partir du 09/11/2026');
    expect(loadEmploymentContractDetails).not.toHaveBeenCalled();
  });

  it.each([
    ['former staff', { departedOn: '2026-11-03' }],
    ['a departure today', { departedOn: '2026-11-04' }],
    ['a missing hire date', { hiredOn: '' }],
    ['an archived future hire', { active: false, hiredOn: '2026-11-05' }],
    ['an archived profile', { active: false }],
  ] as const)('ignores an initial selection for %s without loading or generating a contract', (_label, patch) => {
    render(<EmploymentContractCreationDialog client={client} people={[{ ...person, ...patch }, { ...person, id: 8, lastName: 'CURRENT' }]}
      initialPersonId={7} onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(screen.getByLabelText('Collaborateur')).toHaveValue('');
    expect(loadEmploymentContractDetails).not.toHaveBeenCalled();
    expect(loadHrSalaryGrid).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Générer le PDF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ouvrir la fiche RH' })).not.toBeInTheDocument();
    expect(generateEmploymentContractPdf).not.toHaveBeenCalled();
    expect(saveEmploymentContract).not.toHaveBeenCalled();
  });

  it('explains when no current or scheduled collaborator can be selected', () => {
    render(<EmploymentContractCreationDialog client={client} people={[{ ...person, active: false }]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(screen.getByText('Aucun collaborateur avec une période en cours ou à venir.')).toBeInTheDocument();
    expect(screen.getByLabelText('Collaborateur')).toBeDisabled();
    expect(loadEmploymentContractDetails).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Générer le PDF' })).not.toBeInTheDocument();
  });

  it('preselects a scheduled rehire and files the future CDD with its recorded dates and today’s signature', async () => {
    const user = userEvent.setup();
    const rehired = { ...person, departedOn: '2026-11-04', employmentPeriods: [
      { hiredOn: '2026-12-01', departedOn: '2027-01-01', contractType: 'CDD', departureReason: '' },
      { hiredOn: '2026-01-01', departedOn: '2026-11-04', contractType: 'CDI', departureReason: '' },
    ] };
    render(<EmploymentContractCreationDialog client={client} people={[rehired]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(screen.getByLabelText('Collaborateur')).toHaveValue('7');
    await user.click(await screen.findByRole('button', { name: 'Générer le PDF' }));
    await waitFor(() => expect(saveEmploymentContract).toHaveBeenCalledWith(client, expect.objectContaining({
      personId: 7, contractType: 'CDD', inputData: expect.objectContaining({
        startDate: '2026-12-01', endDate: '2026-12-31', signatureDate: '2026-11-04',
      }),
    })));
  });

  it('chooses a collaborator and directly generates the saved profile without copying its fields', async () => {
    const user = userEvent.setup(), onGenerated = vi.fn();
    render(<EmploymentContractCreationDialog client={client} people={[person]} onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={onGenerated} />);
    const dialog = screen.getByRole('dialog', { name: 'Générer un contrat' });
    await user.selectOptions(within(dialog).getByLabelText('Collaborateur'), '7');
    const generate = await within(dialog).findByRole('button', { name: 'Générer le PDF' });
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(generate);
    await waitFor(() => expect(onGenerated).toHaveBeenCalledWith(7));
    expect(generateEmploymentContractPdf).toHaveBeenCalledWith(expect.objectContaining({ personId: 7, firstName: 'Alice',
      grossMonthlySalary: '2750.00' }), expect.anything());
    expect(saveEmploymentContract).toHaveBeenCalledWith(client, expect.objectContaining({ inputData: expect.objectContaining({
      salaryGridRowId: 'poste-a', salaryGridRevision: '2', annualGrossSalary: '33000.00',
    }) }));
    expect(saveEmploymentContractBlob).toHaveBeenCalledWith(blob, expect.stringMatching(/\.pdf$/));
  });

  it('uses the current annual gross grid amount and cumulative seniority instead of saved salary or total annual base', async () => {
    const user = userEvent.setup();
    vi.mocked(loadEmploymentContractDetails).mockResolvedValue({ ...details,
      grossMonthlySalary: '9999.00', annualGrossSalary: '119988.00' });
    vi.mocked(loadHrSalaryGrid).mockResolvedValue({ companyId: 1, revision: 9, updatedAt: '', rows: [{
      id: 'poste-a', positionLabel: 'Poste de démonstration', ccn: 'Officier', enimCategory: '15',
      conventionalAnnualBase: 30000, indexationPercent: 10, annualGross: 42000.01,
      annualPremium: 3000, totalAnnualBase: 48000, active: true,
    }] });
    const rehired = { ...person, hiredOn: '2022-11-04', employmentPeriods: [
      { hiredOn: '2020-01-01', departedOn: '2022-01-01', contractType: 'CDD', departureReason: '' },
      { hiredOn: '2022-11-04', departedOn: '', contractType: 'CDI', departureReason: '' },
    ] };
    render(<EmploymentContractCreationDialog client={client} people={[rehired]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Générer le PDF' }));
    await waitFor(() => expect(saveEmploymentContract).toHaveBeenCalledOnce());
    expect(generateEmploymentContractPdf).toHaveBeenCalledWith(expect.objectContaining({
      grossMonthlySalary: '3606.00', startDate: '2022-11-04',
    }), expect.anything());
    expect(saveEmploymentContract).toHaveBeenCalledWith(client, expect.objectContaining({
      inputData: expect.objectContaining({ salaryGridRowId: 'poste-a', salaryGridRevision: '9',
        annualBaseSalary: '42000.01', annualGrossSalary: '43260.01', grossMonthlySalary: '3606.00',
        seniorityRatePercent: 3, seniorityAsOf: '2026-11-04' }),
    }));
  });

  it('uses the saved CDD end date without asking for duration again', async () => {
    const user = userEvent.setup();
    render(<EmploymentContractCreationDialog client={client} people={[{ ...person, contractType: 'CDD' }]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Générer le PDF' }));
    await waitFor(() => expect(generateEmploymentContractPdf).toHaveBeenCalledWith(expect.objectContaining({
      type: 'CDD', startDate: '2026-01-01', endDate: '2026-12-31',
    }), expect.anything()));
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('renews an external CDD with its own dates and no private profile, payroll or previous SeaPilot PDF', async () => {
    const user = userEvent.setup(), onGenerated = vi.fn();
    vi.mocked(loadEmploymentContractDetails).mockResolvedValue(null);
    const cdd = { ...person, contractType: 'CDD', departedOn: '2026-12-31' };
    render(<EmploymentContractCreationDialog client={client} people={[cdd]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={onGenerated} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Choisissez un poste actif');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Enregistrez la durée du CDD');
    await user.click(screen.getByRole('button', { name: 'Avenant de renouvellement' }));
    expect(await screen.findByLabelText('Début du CDD initial')).toHaveValue('2026-01-01');
    expect(screen.getByLabelText('Fin actuelle du CDD incluse')).toHaveValue('2026-12-31');
    expect(screen.getByLabelText('Début du renouvellement')).toHaveAttribute('readonly');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Début du CDD initial'), { target: { value: '2026-08-01' } });
    fireEvent.change(screen.getByLabelText('Fin actuelle du CDD incluse'), { target: { value: '2026-12-31' } });
    expect(screen.getByLabelText('Début du renouvellement')).toHaveValue('2027-01-01');
    fireEvent.change(screen.getByLabelText('Nouvelle date de fin incluse'), { target: { value: '2027-03-31' } });
    await user.type(screen.getByLabelText(/Motif du renouvellement/), 'Mission prolongée');
    let finish!: (value: EmploymentContractRecord) => void;
    vi.mocked(saveEmploymentContract).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await user.click(screen.getByRole('button', { name: 'Générer l’avenant PDF' }));
    await waitFor(() => expect(saveEmploymentContract).toHaveBeenCalledOnce());
    expect(screen.getByLabelText('Collaborateur')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Contrat initial CDD' })).toBeDisabled();
    expect(screen.getByLabelText('Nouvelle date de fin incluse')).toBeDisabled();
    expect(saveEmploymentContractBlob).not.toHaveBeenCalled();
    const input = vi.mocked(saveEmploymentContract).mock.calls[0][1];
    expect(input).toMatchObject({
      personId: 7, contractType: 'CDD', file: blob,
      fileName: 'Avenant-CDD-DEMO-Alice-2027-01-01-au-2027-03-31.pdf',
      title: 'Avenant de renouvellement du CDD n° 1 · du 01/01/2027 au 31/03/2027',
      inputData: {
        firstName: 'Alice', lastName: 'DEMO', documentKind: 'cdd-renewal', renewalNumber: 1, employmentStart: cdd.hiredOn,
        originalStartDate: '2026-08-01', previousEndDate: '2026-12-31', renewalStartDate: '2027-01-01',
        renewedEndDate: '2027-03-31', reason: 'Mission prolongée', signatureDate: '2026-11-04',
        employerRepresentative: 'Benjamin BON', employerSignatureId: 2, employerSignerPersonId: 3,
      },
    });
    expect(input.inputData).not.toHaveProperty('endDate');
    expect(input.inputData).not.toHaveProperty('grossMonthlySalary');
    expect(generateEmploymentContractPdf).not.toHaveBeenCalled();
    expect(generateEmploymentContractRenewalPdf).toHaveBeenCalledOnce();
    await act(async () => { finish(record); });
    expect(saveEmploymentContractBlob).toHaveBeenCalledWith(blob, input.fileName);
    expect(onGenerated).toHaveBeenCalledWith(7);
  });

  it('rejects non-extensions and keeps the dates on a filing error without downloading', async () => {
    const user = userEvent.setup(), onGenerated = vi.fn();
    render(<EmploymentContractCreationDialog client={client} people={[{ ...person, contractType: 'CDD' }]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={onGenerated} />);
    await user.click(screen.getByRole('button', { name: 'Avenant de renouvellement' }));
    expect(await screen.findByLabelText('Fin actuelle du CDD incluse')).toHaveValue('2026-12-31');
    const end = screen.getByLabelText('Nouvelle date de fin incluse');
    fireEvent.change(end, { target: { value: '2026-12-31' } });
    await user.click(screen.getByRole('button', { name: 'Générer l’avenant PDF' }));
    expect(screen.getByRole('alert')).toHaveTextContent('postérieure');
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(downloadEmploymentContractSigner).not.toHaveBeenCalled();
    fireEvent.change(end, { target: { value: '2027-01-31' } });
    vi.mocked(saveEmploymentContract).mockRejectedValueOnce(new Error('Classement refusé'));
    await user.click(screen.getByRole('button', { name: 'Générer l’avenant PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Classement refusé');
    expect(end).toHaveValue('2027-01-31');
    expect(saveEmploymentContractBlob).not.toHaveBeenCalled();
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it('opens an Avenant period directly, without salary lookup, and clears the form on selecting a CDI', async () => {
    const user = userEvent.setup();
    const amendment = { ...person, employmentPeriods: [{ hiredOn: '2026-01-01', departedOn: '', contractType: 'Avenant', departureReason: '' }] };
    render(<EmploymentContractCreationDialog client={client} people={[amendment, { ...person, id: 8 }]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(await screen.findByLabelText('Début du CDD initial')).toHaveValue('');
    expect(loadHrSalaryGrid).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText('Collaborateur'), '8');
    expect(await screen.findByRole('button', { name: 'Générer le PDF' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /avenant/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Début du CDD initial')).not.toBeInTheDocument();
  });

  it('fills all four dates from Parcours dans la compagnie and generates the scheduled renewal without typing', async () => {
    const user = userEvent.setup();
    const amendment = { ...person, employmentPeriods: [
      { hiredOn: '2026-07-01', departedOn: '2026-12-23', contractType: 'CDD', departureReason: '' },
      { hiredOn: '2026-12-24', departedOn: '2026-12-31', contractType: 'Avenant', departureReason: '' },
    ] };
    vi.mocked(loadEmploymentContractDetails).mockResolvedValue(null);
    render(<EmploymentContractCreationDialog client={client} people={[amendment]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(await screen.findByLabelText('Début du CDD initial')).toHaveValue('2026-07-01');
    expect(screen.getByLabelText('Fin actuelle du CDD incluse')).toHaveValue('2026-12-23');
    expect(screen.getByLabelText('Début du renouvellement')).toHaveValue('2026-12-24');
    expect(screen.getByLabelText('Nouvelle date de fin incluse')).toHaveValue('2026-12-31');
    await user.click(screen.getByRole('button', { name: 'Générer l’avenant PDF' }));
    await waitFor(() => expect(generateEmploymentContractRenewalPdf).toHaveBeenCalledWith(expect.objectContaining({
      originalStartDate: '2026-07-01', previousEndDate: '2026-12-23', renewalStartDate: '2026-12-24',
      renewedEndDate: '2026-12-31', renewalNumber: 1, reason: '',
    }), expect.anything()));
  });

  it.each(['2026-11-30', '2027-01-05'])('flags an inconsistent filed end date %s before the next scheduled period', async renewedEndDate => {
    const employee = { ...person, employmentPeriods: [
      { hiredOn: person.hiredOn, departedOn: '2026-10-31', contractType: 'CDD', departureReason: '' },
      { hiredOn: '2026-11-01', departedOn: '2026-12-31', contractType: 'Avenant', departureReason: '' },
      { hiredOn: '2027-01-01', departedOn: '2027-03-31', contractType: 'Avenant', departureReason: '' },
    ] };
    vi.mocked(loadEmploymentContracts).mockResolvedValueOnce([{ ...record, personId: person.id, contractType: 'CDD', inputData: {
      originalStartDate: person.hiredOn, documentKind: 'cdd-renewal', renewalStartDate: '2026-11-01', renewedEndDate, renewalNumber: 1,
    } }]);
    render(<EmploymentContractCreationDialog client={client} people={[employee]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('La période du 01/01/2027 ne commence pas le lendemain');
    expect(screen.queryByRole('button', { name: 'Générer l’avenant PDF' })).not.toBeInTheDocument();
  });

  it('warns for a second renewal and blocks issuance of a third for this initial CDD', async () => {
    const user = userEvent.setup();
    const cdd = { ...person, contractType: 'CDD' };
    const first: EmploymentContractRecord = { ...record, personId: person.id, contractType: 'CDD', inputData: {
      originalStartDate: person.hiredOn, documentKind: 'cdd-renewal', renewedEndDate: '2027-01-31', renewalNumber: 1,
    } };
    const second = { ...first, inputData: { ...first.inputData, renewedEndDate: '2027-03-31', renewalNumber: 2 } };
    vi.mocked(loadEmploymentContracts).mockResolvedValueOnce([first]).mockResolvedValueOnce([second, first]);
    render(<EmploymentContractCreationDialog client={client} people={[cdd]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Avenant de renouvellement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('L. 5542-8');
    expect(screen.getByLabelText('Début du renouvellement')).toHaveValue('2027-02-01');
    expect(screen.getByLabelText('Début du CDD initial')).toHaveAttribute('readonly');
    await user.click(screen.getByRole('button', { name: 'Contrat initial CDD' }));
    await user.click(screen.getByRole('button', { name: 'Avenant de renouvellement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('limite de deux renouvellements');
    expect(screen.queryByRole('button', { name: 'Générer l’avenant PDF' })).not.toBeInTheDocument();
    expect(downloadEmploymentContractSigner).not.toHaveBeenCalled();
  });

  it('uses the new period’s departure when the private end date belongs to a previous hire', async () => {
    const user = userEvent.setup();
    vi.mocked(loadEmploymentContractDetails).mockResolvedValue({ ...details, endDateEmploymentStart: '2025-01-01' });
    const cdd = { ...person, contractType: 'CDD', departedOn: '2027-02-28' };
    render(<EmploymentContractCreationDialog client={client} people={[cdd]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Générer le PDF' }));
    await waitFor(() => expect(generateEmploymentContractPdf).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: person.hiredOn, endDate: cdd.departedOn }), expect.anything()));
  });

  it('offers the profile completion action when the CDD duration has not been saved', async () => {
    const user = userEvent.setup(), onOpenProfile = vi.fn();
    vi.mocked(loadEmploymentContractDetails).mockResolvedValue({ ...details, endDate: '' });
    render(<EmploymentContractCreationDialog client={client} people={[{ ...person, contractType: 'CDD' }]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={onOpenProfile} onGenerated={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Enregistrez la durée du CDD');
    expect(screen.queryByRole('button', { name: 'Générer le PDF' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ouvrir la fiche RH' }));
    expect(onOpenProfile).toHaveBeenCalledWith(7);
  });

  it('locks collaborator selection and closing while the document is being filed', async () => {
    const user = userEvent.setup();
    let finish!: (value: EmploymentContractRecord) => void;
    vi.mocked(saveEmploymentContract).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<EmploymentContractCreationDialog client={client} people={[person]} initialPersonId={7}
      onClose={vi.fn()} onOpenProfile={vi.fn()} onGenerated={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Générer le PDF' }));
    await waitFor(() => expect(saveEmploymentContract).toHaveBeenCalledOnce());
    expect(screen.getByLabelText('Collaborateur')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fermer' })).toBeDisabled();
    await act(async () => { finish(record); });
  });
});
