import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FleetCertificateRecord } from '../fleetCertificates/fleetCertificateQueries';
import { PortCallsPage } from './PortCallsPage';
import { createGmailDraft, prepareGmailDraftAuthorization, requestGmailDraftAuthorization } from './gmailDraft';
import {
  downloadPortCallCertificate,
  fetchPortCallCaptainContact,
  fetchPortCallCertificates,
  fetchPortCallCrew,
  fetchPortCallProjects,
  fetchPortCallTowedCharacteristics,
  fetchPortCallVesselCharacteristics,
  generatePortCallCrewAttachment,
  type PortCallCertificate,
} from './portCallData';

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'dispatch-user', email: 'dispatch@example.test' } } }),
}));

vi.mock('./gmailDraft', () => ({
  GMAIL_DRAFT_CONFIGURATION_MESSAGE: 'Gmail indisponible',
  createGmailDraft: vi.fn(),
  prepareGmailDraftAuthorization: vi.fn(),
  requestGmailDraftAuthorization: vi.fn(),
}));

vi.mock('./portCallData', () => ({
  fetchPortCallProjects: vi.fn(),
  fetchPortCallTowedCharacteristics: vi.fn(),
  fetchPortCallVesselCharacteristics: vi.fn(),
  fetchPortCallCaptainContact: vi.fn(),
  fetchPortCallCrew: vi.fn(),
  fetchPortCallCertificates: vi.fn(),
  generatePortCallCrewAttachment: vi.fn(),
  downloadPortCallCertificate: vi.fn(),
}));

const client = {};
const vesselId = 32;
const issuerPersonId = 17;
const arrivalDay = '2026-12-03';
const watch = { name: 'Bordée Matin', captainName: 'Hélène MARTIN', incompleteProfiles: [] };
const crew = { issuerWatch: '', watches: [watch], documents: new Map() };
const captainContact = { phone: '+33 2 00 00 00 02', email: 'capitaine@example.test' };
const vesselCharacteristics = {
  lengthOverall: '34.5', beamOverallM: 8.2, draftMeters: 3.14, registrationNumber: 'CI TEST 1', imoNumber: '9000003',
};
const towedAsset = {
  name: 'Barge recette', assetType: 'Barge', lengthOverallM: 42, breadthOverallM: 8.2,
  maxDraftM: 2.45, lightDisplacementT: null, flag: 'FR', classificationSociety: '', registrationNumber: 'CI TEST 2',
};
const vessel = { id: vesselId, name: 'Navire essai', phone: '', email: '' };
const project = {
  id: 601, label: 'P601', startsOn: arrivalDay, endsOn: arrivalDay,
  departurePort: 'Le Havre', arrivalPort: 'Cherbourg', arrivalQuay: 'quai de France', vessels: [vessel],
};

function certificate(id: number, kind: PortCallCertificate['kind'], name: string): PortCallCertificate {
  const record = { id, documentTitle: name, storageBucket: 'fleet-certificates', storagePath: `test/${id}.pdf` } as FleetCertificateRecord;
  return { id, kind, name, available: true, status: 'valid', record };
}

const registration = certificate(1, 'registration', 'Certificat d’enregistrement de navire');
const liability = certificate(2, 'insurance', 'Attestation responsabilité civile');
const hullAndMachinery = certificate(3, 'insurance', 'Attestation corps et machines');
const certificates = [registration, liability, hullAndMachinery];
const workbook = {
  filename: 'Crew list - Navire essai - Bordee Matin.xlsx',
  blob: new Blob(['workbook'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
};
const certificateFiles = new Map(certificates.map((item) => [item.id, {
  filename: `${item.name}.pdf`,
  blob: new Blob([`certificate ${item.id}`], { type: 'application/pdf' }),
}]));

async function prepareCall(departureDateUnknown = false, captainWatch?: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ client, currentPerson: { id: issuerPersonId }, roles: ['armement'] }} />}>
          <Route index element={<PortCallsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('button', { name: 'Nouvelle demande' }));
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Projet' }), '601');
  fireEvent.change(screen.getByLabelText('Date et heure d’arrivée au port'), { target: { value: `${arrivalDay}T09:30` } });
  if (departureDateUnknown) {
    await user.click(screen.getByRole('checkbox', { name: 'Date de départ de l’escale non définie' }));
  } else {
    fireEvent.change(screen.getByLabelText('Date et heure de départ de l’escale'), { target: { value: `${arrivalDay}T17:00` } });
  }
  const gmailButton = screen.getByRole('button', { name: 'Ouvrir dans Gmail' });
  if (captainWatch) {
    expect(screen.getByRole('button', { name: 'Copier le mail' })).toBeDisabled();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Bordée pour la crew list' }), captainWatch);
  }
  await waitFor(() => expect(gmailButton).toBeEnabled());
  return { user, gmailButton };
}

describe('Pièces jointes du brouillon Gmail de la demande d’escale', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_GMAIL_CLIENT_ID', '123456-test.apps.googleusercontent.com');
    vi.mocked(fetchPortCallProjects).mockResolvedValue([project]);
    vi.mocked(fetchPortCallVesselCharacteristics).mockResolvedValue(vesselCharacteristics);
    vi.mocked(fetchPortCallTowedCharacteristics).mockResolvedValue([towedAsset]);
    vi.mocked(fetchPortCallCaptainContact).mockResolvedValue(captainContact);
    vi.mocked(fetchPortCallCrew).mockResolvedValue(crew);
    vi.mocked(fetchPortCallCertificates).mockResolvedValue(certificates);
    vi.mocked(generatePortCallCrewAttachment).mockResolvedValue(workbook);
    vi.mocked(downloadPortCallCertificate).mockImplementation(async (_client, item) => {
      const attachment = certificateFiles.get(item.id);
      if (!attachment) throw new Error('Certificat absent de la recette');
      return attachment;
    });
    vi.mocked(prepareGmailDraftAuthorization).mockResolvedValue({ initTokenClient: vi.fn() });
    vi.mocked(requestGmailDraftAuthorization).mockResolvedValue('test-google-token');
    vi.mocked(createGmailDraft).mockResolvedValue({ id: 'draft-id', url: 'https://mail.google.com/mail/#drafts' });
  });

  it('joint la crew list de l’unique bordée et tous les certificats affichés même sans date de départ', async () => {
    const popup = vi.spyOn(window, 'open').mockReturnValue(null);
    const { user, gmailButton } = await prepareCall(true);
    const filesRegion = screen.getByRole('region', { name: 'Pièces jointes' });
    certificates.forEach((item) => expect(within(filesRegion).getByRole('button', { name: item.name })).toBeVisible());
    expect(await screen.findByRole('button', { name: 'Télécharger toutes les pièces' })).toBeEnabled();
    const length = screen.getByLabelText('Longueur totale du convoi (m, facultatif)');
    fireEvent.change(length, { target: { value: '81,23' } });
    expect(gmailButton).toBeDisabled();
    fireEvent.change(length, { target: { value: '81,2' } });
    expect(gmailButton).toBeEnabled();
    expect(screen.getByRole('region', { name: 'Aperçu du mail' })).toHaveTextContent('81,2 m');

    await user.click(gmailButton);

    expect(await screen.findByRole('link', { name: 'Ouvrir mes brouillons Gmail' })).toBeVisible();
    expect(popup).not.toHaveBeenCalled();
    expect(fetchPortCallCaptainContact).toHaveBeenCalledWith(client, {
      projectId: project.id, vesselId, date: arrivalDay, watchGroup: watch.name,
    });
    expect(fetchPortCallCrew).toHaveBeenCalledWith(client, { vesselId, date: arrivalDay, issuerPersonId, publishedOnly: false });
    expect(generatePortCallCrewAttachment).toHaveBeenCalledWith(client, crew, watch.name);
    expect(downloadPortCallCertificate).toHaveBeenCalledTimes(certificates.length);
    expect(fetchPortCallTowedCharacteristics).toHaveBeenCalledWith(client, { projectId: project.id, vesselId });
    const [draft] = vi.mocked(createGmailDraft).mock.calls[0];
    expect(draft.mail.text).toContain('81,2 m');
    expect(draft.mail.text).toContain(vesselCharacteristics.imoNumber);
    expect(draft.mail.text).toContain(towedAsset.name);
    expect(draft.mail.text).toMatch(/^Bonjour,\n\nNotre remorqueur[\s\S]+1 Documentation[\s\S]+2 Convoi\n\nCaractéristique Navire essai/u);
    expect(draft.mail.text).toContain('Sincères salutations,\nHélène MARTIN - Capitaine\n\nNavire essai');
    expect(createGmailDraft).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      accountEmail: 'dispatch@example.test',
      token: 'test-google-token',
      mail: expect.objectContaining({
        text: expect.stringContaining('La date de départ reste à confirmer.'),
        html: expect.stringContaining(captainContact.email),
      }),
      attachments: [workbook, ...certificates.map((item) => certificateFiles.get(item.id))],
    }));
  });

  it('ouvre directement la rédaction lorsque Gmail fournit son lien et laisse le lien accessible', async () => {
    const composeUrl = 'https://mail.google.com/mail/u/dispatch%40example.test/#drafts?compose=TestComposeReference';
    const draftsUrl = 'https://mail.google.com/mail/?authuser=dispatch%40example.test#drafts';
    const popup = vi.spyOn(window, 'open').mockReturnValue(null);
    vi.mocked(createGmailDraft).mockResolvedValue({ id: 'draft-id', url: draftsUrl, composeUrl });

    const { user, gmailButton } = await prepareCall();
    await user.click(gmailButton);

    expect(await screen.findByRole('link', { name: 'Ouvrir la rédaction Gmail' })).toHaveAttribute('href', composeUrl);
    expect(screen.getByRole('link', { name: 'Ouvrir mes brouillons Gmail' })).toHaveAttribute('href', draftsUrl);
    expect(popup).toHaveBeenCalledExactlyOnceWith(composeUrl, '_blank', 'noopener,noreferrer');
    expect(createGmailDraft).toHaveBeenCalledTimes(1);
  });

  it('garde le numéro du navire si un des deux champs est renseigné', async () => {
    const vesselPhone = '+33 2 00 00 00 01';
    vi.mocked(fetchPortCallProjects).mockResolvedValue([{ ...project, vessels: [{ ...vessel, phone: vesselPhone }] }]);
    vi.mocked(fetchPortCallVesselCharacteristics).mockResolvedValue({ ...vesselCharacteristics, imoNumber: '' });
    await prepareCall();
    const preview = screen.getByRole('region', { name: 'Aperçu du mail' });
    expect(preview).toHaveTextContent(vesselPhone);
    expect(preview).toHaveTextContent(/Sincères salutations,\s*Hélène MARTIN - Capitaine/u);
    expect(preview).not.toHaveTextContent('Numéro IMO');
    expect(preview).not.toHaveTextContent(captainContact.email);
    expect(fetchPortCallCaptainContact).not.toHaveBeenCalled();
  });

  it('attend que la bordée soit choisie avant de permettre la copie du mail', async () => {
    vi.mocked(fetchPortCallProjects).mockResolvedValue([{ ...project, vessels: [{ ...vessel, phone: '+33 2 00 00 00 01' }] }]);
    const eveningWatch = { ...watch, name: 'Bordée Soir', captainName: 'Arthur MARET' };
    vi.mocked(fetchPortCallCrew).mockResolvedValue({ ...crew, watches: [watch, eveningWatch] });

    await prepareCall(false, eveningWatch.name);

    expect(screen.getByRole('button', { name: 'Copier le mail' })).toBeEnabled();
    expect(screen.getByRole('region', { name: 'Aperçu du mail' })).toHaveTextContent(/Sincères salutations,\s*Arthur MARET - Capitaine/u);
  });

  it('ne transmet aucun brouillon si une des assurances ne peut pas être récupérée', async () => {
    const download = vi.mocked(downloadPortCallCertificate).getMockImplementation()!;
    vi.mocked(downloadPortCallCertificate).mockImplementation((supabase, item) => item.id === hullAndMachinery.id
      ? Promise.reject(new Error('Attestation corps et machines indisponible'))
      : download(supabase, item));
    const { user, gmailButton } = await prepareCall();

    await user.click(gmailButton);

    expect(await screen.findByRole('alert')).toHaveTextContent('Attestation corps et machines indisponible');
    expect(createGmailDraft).not.toHaveBeenCalled();
  });
});
