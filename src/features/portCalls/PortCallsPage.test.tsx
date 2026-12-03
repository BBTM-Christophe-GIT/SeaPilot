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
  fetchPortCallHarbourEmail,
  fetchPortCallProjects,
  fetchPortCallTowedCharacteristics,
  fetchPortCallVesselCharacteristics,
  generatePortCallCrewAttachment,
  savePortCallHarbourEmail,
  type PortCallCertificate,
} from './portCallData';

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'dispatch-user', email: 'dispatch@example.test', user_metadata: { full_name: 'Marine DUPONT' } } } }),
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
  fetchPortCallHarbourEmail: vi.fn(),
  fetchPortCallCertificates: vi.fn(),
  generatePortCallCrewAttachment: vi.fn(),
  savePortCallHarbourEmail: vi.fn(),
  downloadPortCallCertificate: vi.fn(),
}));

const client = {};
const vesselId = 32;
const issuerPersonId = 17;
const issuer = { id: issuerPersonId, firstName: 'Arthur', lastName: 'Marest' };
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

async function openRequest(currentPerson: typeof issuer | null = issuer) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ client, currentPerson, roles: ['armement'] }} />}>
          <Route index element={<PortCallsPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('button', { name: 'Nouvelle demande' }));
  return user;
}

async function prepareCall(departureDateUnknown = false, captainWatch?: string) {
  const user = await openRequest();
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Projet' }), '601');
  fireEvent.change(screen.getByLabelText('Date et heure d’arrivée au port'), { target: { value: `${arrivalDay}T09:30` } });
  if (departureDateUnknown) {
    await user.click(screen.getByRole('checkbox', { name: 'Date de départ de l’escale non définie' }));
  } else {
    fireEvent.change(screen.getByLabelText('Date et heure de départ de l’escale'), { target: { value: `${arrivalDay}T17:00` } });
  }
  const gmailButton = screen.getByRole('button', { name: 'Ouvrir dans Gmail' });
  if (captainWatch) {
    const watchPicker = await screen.findByRole('combobox', { name: 'Bordée pour la crew list' });
    expect(screen.getByRole('button', { name: 'Copier le mail' })).toBeDisabled();
    await user.selectOptions(watchPicker, captainWatch);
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
    vi.mocked(fetchPortCallHarbourEmail).mockResolvedValue('');
    vi.mocked(savePortCallHarbourEmail).mockResolvedValue(undefined);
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

  it('indique les informations manquantes et lève le blocage quand les dates sont corrigées', async () => {
    const user = await openRequest();
    const picker = await screen.findByRole('combobox', { name: 'Projet' });
    expect(screen.getByText('Sélectionnez un projet du planning pour générer le mail.')).toBeVisible();
    await user.selectOptions(picker, '601');

    const issuesName = 'Informations à compléter pour générer le mail';
    const issues = screen.getByRole('status', { name: issuesName });
    expect(within(issues).getAllByRole('listitem')).toHaveLength(2);
    const arrival = screen.getByLabelText('Date et heure d’arrivée au port');
    expect(arrival).toHaveAccessibleDescription('Renseignez la date et l’heure d’arrivée au port.');
    fireEvent.change(arrival, { target: { value: `${arrivalDay}T09:30` } });
    expect(issues).not.toHaveTextContent('Renseignez la date et l’heure d’arrivée au port.');
    expect(issues).toHaveTextContent('Renseignez la date et l’heure de départ de l’escale');

    fireEvent.change(screen.getByLabelText('Date et heure de départ de l’escale'), { target: { value: `${arrivalDay}T08:30` } });
    expect(issues).toHaveTextContent('Le départ doit être postérieur à l’arrivée.');
    await user.click(screen.getByRole('checkbox', { name: 'Date de départ de l’escale non définie' }));
    expect(screen.queryByRole('status', { name: issuesName })).not.toBeInTheDocument();
    expect(await screen.findByText('La date de départ reste à confirmer.', { exact: false })).toBeVisible();
  });

  it('nomme les pièces manquantes pour Gmail quand le mail peut déjà être copié', async () => {
    vi.mocked(fetchPortCallCertificates).mockResolvedValue([liability]);
    vi.mocked(fetchPortCallCrew).mockResolvedValue({ ...crew, watches: [] });
    const user = await openRequest(null);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Projet' }), '601');
    fireEvent.change(screen.getByLabelText('Date et heure d’arrivée au port'), { target: { value: `${arrivalDay}T09:30` } });
    await user.click(screen.getByRole('checkbox', { name: 'Date de départ de l’escale non définie' }));

    const issues = await screen.findByRole('status', { name: 'Pièces manquantes pour ouvrir le mail dans Gmail' });
    expect(issues).toHaveTextContent('Certificat d’enregistrement indisponible.');
    expect(issues).toHaveTextContent('Aucune crew list disponible pour ce navire à cette date.');
    expect(issues).not.toHaveTextContent('Aucun certificat d’assurance disponible.');
    const preview = screen.getByRole('region', { name: 'Aperçu du mail' });
    expect(within(preview).getByText('Navire essai', { exact: true, selector: 'strong' })).toBeVisible();
    expect(preview).not.toHaveTextContent('Marine DUPONT');
    expect(screen.getByRole('button', { name: 'Copier le mail' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Ouvrir dans Gmail' })).toBeDisabled();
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
    expect(length).toHaveAccessibleDescription('Saisissez une longueur du convoi en mètres avec au plus une décimale.');
    fireEvent.change(length, { target: { value: '81,2' } });
    expect(gmailButton).toBeEnabled();
    const preview = screen.getByRole('region', { name: 'Aperçu du mail' });
    expect(preview).toHaveTextContent('81,2 m');

    const services = screen.getByRole('group', { name: 'Besoin de services portuaires' });
    const wasteCollection = within(services).getByRole('checkbox', { name: 'Collecte des déchets' });
    const shorePower = within(services).getByRole('checkbox', { name: 'Courant de terre' });
    const quantity = () => within(services).queryByRole('textbox', { name: 'Quantité de déchets' });
    expect(wasteCollection).not.toBeChecked();
    expect(shorePower).not.toBeChecked();
    expect(quantity()).not.toBeInTheDocument();
    await user.click(wasteCollection);
    expect(wasteCollection).toHaveFocus();
    const quantityInput = within(services).getByRole('textbox', { name: 'Quantité de déchets' });
    expect(within(preview).getByText('Collecte des déchets', { exact: true })).toBeVisible();
    await user.type(quantityInput, '1,5 m³');
    expect(preview).toHaveTextContent('Collecte des déchets – 1,5 m³');
    await user.click(wasteCollection);
    expect(quantity()).not.toBeInTheDocument();
    expect(preview).not.toHaveTextContent('Collecte des déchets');
    expect(preview).not.toHaveTextContent('1,5 m³');
    await user.click(wasteCollection);
    expect(quantity()).toHaveValue('1,5 m³');
    await user.click(shorePower);
    expect(preview).toHaveTextContent('Collecte des déchets – 1,5 m³');
    expect(preview).toHaveTextContent('Courant de terre');
    await user.click(shorePower);
    expect(preview).not.toHaveTextContent('Courant de terre');

    const recipient = screen.getByRole('textbox', { name: 'e-mail de la Capitainerie' });
    await user.type(recipient, 'adresse-invalide');
    expect(recipient).toBeInvalid();
    expect(gmailButton).toBeDisabled();
    await user.tab();
    expect(savePortCallHarbourEmail).not.toHaveBeenCalled();
    await user.clear(recipient);
    await user.type(recipient, 'capitainerie@example.test');
    await user.tab();
    await waitFor(() => expect(savePortCallHarbourEmail).toHaveBeenCalledExactlyOnceWith(
      client, vi.mocked(fetchPortCallHarbourEmail).mock.calls[0][1], 'capitainerie@example.test',
    ));
    expect(preview).toHaveTextContent('Destinataire capitainerie@example.test');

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
    expect(draft.mail.text).toContain('- Collecte des déchets – 1,5 m³');
    expect(draft.mail.text).not.toContain('Courant de terre');
    expect(draft.mail.html).toContain('<li>Collecte des déchets – 1,5 m³</li>');
    expect(draft.mail.html).not.toContain('Courant de terre');
    expect(draft.mail.text).toContain('81,2 m');
    expect(draft.mail.text).toContain(vesselCharacteristics.imoNumber);
    expect(draft.mail.text).toContain(towedAsset.name);
    expect(draft.mail.text).toMatch(/^Bonjour,\n\nNavire essai, en partance[\s\S]+1 Documentation[\s\S]+2 Convoi\n\nCaractéristiques Navire essai/u);
    expect(draft.mail.text).toContain('Sincères salutations,\n\nHélène MARTIN - Capitaine Navire essai');
    expect(draft.mail.html).toContain('>Sincères salutations,</p><table');
    expect(createGmailDraft).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      accountEmail: 'dispatch@example.test',
      token: 'test-google-token',
      mail: expect.objectContaining({
        recipientEmail: 'capitainerie@example.test',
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
    expect(within(preview).getByText('Hélène MARTIN - Capitaine Navire essai', { exact: true })).toBeVisible();
    expect(preview).not.toHaveTextContent('Numéro IMO');
    expect(preview).not.toHaveTextContent(captainContact.email);
    expect(fetchPortCallCaptainContact).not.toHaveBeenCalled();
  });

  it('attend la bordée puis signe au nom de son capitaine', async () => {
    vi.mocked(fetchPortCallProjects).mockResolvedValue([{ ...project, vessels: [{ ...vessel, phone: '+33 2 00 00 00 01' }] }]);
    const eveningWatch = { ...watch, name: 'Bordée Soir', captainName: 'Pierre LEPRETRE' };
    vi.mocked(fetchPortCallCrew).mockResolvedValue({ ...crew, watches: [watch, eveningWatch] });

    const { user, gmailButton } = await prepareCall(false, eveningWatch.name);

    expect(screen.getByRole('button', { name: 'Copier le mail' })).toBeEnabled();
    const preview = screen.getByRole('region', { name: 'Aperçu du mail' });
    expect(within(preview).getByText('Sincères salutations,', { exact: true })).toBeVisible();
    expect(within(preview).getByText('Pierre LEPRETRE - Capitaine Navire essai', { exact: true })).toBeVisible();
    expect(preview).not.toHaveTextContent(issuer.firstName);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Bordée pour la crew list' }), watch.name);
    expect(within(preview).getByText('Hélène MARTIN - Capitaine Navire essai', { exact: true })).toBeVisible();
    expect(gmailButton).toBeEnabled();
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
