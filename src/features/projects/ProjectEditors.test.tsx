import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientEditor, ProjectEditor, ProjectPlanningEditor, projectToWriteInput } from './ProjectEditors';
import { emptyProjectLocationPlan } from './projectLocation';
import { localTodayIso } from './projectBareboatContract';
import { DEFAULT_PROJECT_OWNER_IDENTITY } from './projectContractOptions';
import { COMMERCIAL_QUOTE_DURATION_DAYS_KEY } from './projectCommercialOffer';
import { QUOTE_FUEL_EXCLUDED, QUOTE_FUEL_INCLUDED } from './projectQuoteTerms';
import type { ComponentProps } from 'react';
import type { SeaOperationWaypointMapEditor } from '../seaOperations/SeaOperationWaypointMapEditor';

const mutationMocks = vi.hoisted(() => ({
  saveProject: vi.fn(),
  saveProjectPlanningOccurrence: vi.fn(),
  saveClient: vi.fn(),
  saveProjectContractDetails: vi.fn(),
  saveProjectContractHirePeriods: vi.fn(),
  saveProjectTowedAsset: vi.fn(),
}));
const locationMapMock = vi.hoisted(() => vi.fn());
const quoteExportMocks = vi.hoisted(() => ({
  buildProjectQuoteExport: vi.fn(),
  storeGeneratedProjectDocument: vi.fn(),
}));
vi.mock('../seaOperations/SeaOperationWaypointMapEditor', () => ({
  SeaOperationWaypointMapEditor: (props: ComponentProps<typeof SeaOperationWaypointMapEditor>) => {
    locationMapMock(props);
    return <div data-testid="project-location-map">{props.waypointImport?.trigger}{props.waypointImport?.panel}</div>;
  },
}));

vi.mock('./projectMutations', async (importOriginal) => ({
  ...await importOriginal<typeof import('./projectMutations')>(),
  saveProject: mutationMocks.saveProject,
  saveProjectPlanningOccurrence: mutationMocks.saveProjectPlanningOccurrence,
  saveClient: mutationMocks.saveClient,
  saveProjectContractDetails: mutationMocks.saveProjectContractDetails,
  saveProjectContractHirePeriods: mutationMocks.saveProjectContractHirePeriods,
  saveProjectTowedAsset: mutationMocks.saveProjectTowedAsset,
}));

vi.mock('./projectQuoteExport', () => ({
  buildProjectQuoteExport: quoteExportMocks.buildProjectQuoteExport,
}));

vi.mock('./projectDocumentStorage', async (importOriginal) => ({
  ...await importOriginal<typeof import('./projectDocumentStorage')>(),
  storeGeneratedProjectDocument: quoteExportMocks.storeGeneratedProjectDocument,
}));

const quoteExportResult = {
  offer: { blob: new Blob([], { type: 'application/pdf' }), fileName: 'OC-145.pdf', mimeType: 'application/pdf' },
  pdfs: [],
};
quoteExportMocks.buildProjectQuoteExport.mockResolvedValue(quoteExportResult);
quoteExportMocks.storeGeneratedProjectDocument.mockResolvedValue(undefined);

mutationMocks.saveProjectContractDetails.mockResolvedValue(undefined);
mutationMocks.saveProjectPlanningOccurrence.mockResolvedValue(901);
mutationMocks.saveClient.mockResolvedValue(52);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const project = {
  id: 145,
  projectCode: 'P145',
  title: 'OIL SPILL SAIPEM COU',
  description: 'Contrat antipollution',
  startsOn: '2026-08-10',
  endsOn: '2026-08-12',
};
const vessels = [
  { id: 1, name: 'LE ROZEL', acronym: 'LRZ', active: true, fleetExitOn: '', sharePointItemId: '' },
  { id: 2, name: 'SUROIT', acronym: 'SRT', active: true, fleetExitOn: '', sharePointItemId: '' },
];
const towedAsset = {
  id: 8,
  name: 'DENVER',
  assetType: 'AUTOMOTEUR FLUVIAL',
  lengthOverallM: 82,
  breadthOverallM: 8.2,
  maxDraftM: 1,
  lightDisplacementT: 700,
  hasBow: false,
  hasSpud: true,
  flag: 'FR',
  classificationSociety: '',
  registrationNumber: '',
  ownerName: '',
  hullMachineryInsurer: '',
  liabilityInsurer: '',
  photoUrl: '',
  photoStoragePath: '',
  active: true,
};

describe('ProjectEditor devis', () => {
  it('requires a principal vessel and saves the streamlined offer as a non-validated project', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const savedProject = { id: 145, projectCode: 'P145', title: 'Offre portuaire', updatedAt: '2026-11-23T10:30:00Z' };
    mutationMocks.saveProject.mockResolvedValue(savedProject);
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P145', error: null }) } as never}
      clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={onSaved} statuses={[]}
      towedAssets={[]} variant="quote" vessels={vessels}
    />);

    const dialog = within(screen.getByRole('dialog', { name: 'Créer un devis' }));
    const steps = within(dialog.getByLabelText('Étapes de création du devis'));
    expect(steps.getAllByRole('button').map((button) => button.getAttribute('aria-controls'))).toEqual([
      'project-step-identification', 'project-step-location', 'project-step-offer', 'project-step-emission',
    ]);
    const identification = within(dialog.getByRole('group', { name: '1 Identification' }));
    expect(identification.getByLabelText('Code projet')).toBeDisabled();
    expect(identification.queryByLabelText('Statut')).not.toBeInTheDocument();
    expect(dialog.queryByLabelText('Type de contrat')).not.toBeInTheDocument();
    await user.type(identification.getByLabelText('Nom du projet *'), savedProject.title);
    await user.click(dialog.getByRole('button', { name: 'Créer le devis' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Sélectionnez le navire principal du devis.');
    expect(mutationMocks.saveProject).not.toHaveBeenCalled();

    const offer = within(dialog.getByRole('group', { name: '3 Offre Commerciale' }));
    expect(offer.queryByRole('combobox', { name: 'Port de livraison' })).not.toBeInTheDocument();
    expect(offer.queryByRole('combobox', { name: 'Port de restitution' })).not.toBeInTheDocument();
    const charterStart = offer.getByLabelText('Début d’affrètement');
    const duration = offer.getByLabelText('Durée de l’affrètement en jours');
    const includedService = offer.getByLabelText('Description de la prestation incluse dans le loyer d’affrètement');
    expect(charterStart.compareDocumentPosition(duration) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(duration.compareDocumentPosition(includedService) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const label of ['Identité armateur', 'Navire secondaire', 'Devise des frais']) {
      expect(offer.queryByLabelText(label)).not.toBeInTheDocument();
    }
    await user.selectOptions(offer.getByLabelText('Navire principal *'), '1');
    fireEvent.change(charterStart, { target: { value: '2026-11-25T09:00' } });
    await user.type(duration, '0');
    await user.click(dialog.getByRole('button', { name: 'Créer le devis' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Saisissez une durée d’affrètement en jours entiers, supérieure à zéro.');
    expect(mutationMocks.saveProject).not.toHaveBeenCalled();
    await user.clear(duration);
    await user.type(duration, '5');
    await user.type(offer.getByLabelText('Frais de mobilisation'), '350');
    expect(offer.getByLabelText('Fuel')).toHaveValue(QUOTE_FUEL_EXCLUDED);
    await user.selectOptions(offer.getByLabelText('Fuel'), QUOTE_FUEL_INCLUDED);
    await user.click(offer.getByRole('radio', { name: /Description libre et annexes/ }));
    expect(offer.getByLabelText('Ajouter des pièces jointes aux conditions')).toBeVisible();
    expect(charterStart).toBeVisible();
    expect(duration).toHaveValue(5);
    await user.click(offer.getByRole('radio', { name: /Conditions détaillées/ }));
    expect(offer.getByLabelText('Frais de mobilisation')).toHaveValue(350);
    await user.click(steps.getByRole('button', { name: /Localisation/ }));
    const location = within(dialog.getByRole('group', { name: '2 Localisation' }));
    expect(location.getByTestId('project-location-map')).toBeVisible();
    expect(location.getByRole('combobox', { name: 'Port de livraison' })).toBeVisible();
    expect(location.getByRole('combobox', { name: 'Port de restitution' })).toBeVisible();
    expect(location.queryByLabelText('Récapitulatif du parcours dans le PDF')).not.toBeInTheDocument();
    expect(location.queryByLabelText('ETD de la localisation')).not.toBeInTheDocument();
    expect(location.queryByLabelText('Numéro des cartes marines')).not.toBeInTheDocument();
    expect(locationMapMock).toHaveBeenLastCalledWith(expect.objectContaining({
      etd: '2026-11-25T09:00', showManualControls: false,
    }));
    expect(location.queryByLabelText('Joindre la localisation au PDF')).not.toBeInTheDocument();
    await user.click(steps.getByRole('button', { name: /Émission du document/ }));
    await user.click(dialog.getByRole('checkbox', { name: 'Joindre la localisation au PDF' }));
    const voyageRecap = within(dialog.getByRole('radiogroup', { name: 'Récapitulatif du parcours dans le PDF' }));
    expect(voyageRecap.queryByText('Récapitulatif du parcours dans le PDF')).not.toBeInTheDocument();
    expect(voyageRecap.getByRole('radio', { name: 'Sans récapitulatif' })).toBeChecked();
    await user.click(voyageRecap.getByRole('radio', { name: 'Distance, durée, carburant, coût et CO₂' }));
    expect(dialog.queryByRole('complementary', { name: 'Complétude du document' })).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Créer le devis' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(savedProject));
    expect(mutationMocks.saveProject).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      charterStartsAt: '2026-11-25T09:00',
      contractType: 'Offre Commerciale',
      locationPlan: expect.objectContaining({ etd: '2026-11-25T09:00', includeInPdf: true, includeVoyageEstimateInPdf: true }),
      mobilisationFee: 350,
      ownerIdentity: DEFAULT_PROJECT_OWNER_IDENTITY,
      primaryVesselId: 1,
      secondaryVesselId: null,
      status: 'Non validé',
      supplytimeData: expect.objectContaining({
        box19_special_fuel: QUOTE_FUEL_INCLUDED,
        [COMMERCIAL_QUOTE_DURATION_DAYS_KEY]: '5',
      }),
    }));
    expect(mutationMocks.saveProjectPlanningOccurrence).not.toHaveBeenCalled();
  });

  it('keeps the server-assigned project code and updates the same project on subsequent exports', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const first = { id: 145, projectCode: 'P145', title: 'Offre portuaire', updatedAt: '2026-11-23T10:30:00Z' };
    const second = { ...first, updatedAt: '2026-11-23T10:31:00Z' };
    let allowExportToFinish!: () => void;
    const continueExport = new Promise<void>((resolve) => { allowExportToFinish = resolve; });
    quoteExportMocks.buildProjectQuoteExport.mockImplementationOnce(async () => {
      await continueExport;
      return quoteExportResult;
    });
    mutationMocks.saveProject.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P144', error: null }) } as never}
      clients={[]} contractTypes={[]} onClose={onClose} onSaved={onSaved} statuses={[]}
      towedAssets={[]} variant="quote" vessels={vessels}
    />);
    const dialog = within(screen.getByRole('dialog', { name: 'Créer un devis' }));
    const steps = within(dialog.getByLabelText('Étapes de création du devis'));
    await user.type(dialog.getByLabelText('Nom du projet *'), first.title);
    await user.click(steps.getByRole('button', { name: /Offre Commerciale/ }));
    await user.selectOptions(dialog.getByLabelText('Navire principal *'), '1');
    await user.click(steps.getByRole('button', { name: /Émission du document/ }));
    await user.click(dialog.getByRole('checkbox', { name: 'Joindre la localisation au PDF' }));
    expect(dialog.getByRole('radio', { name: 'Sans récapitulatif' })).toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'Exporter l’offre commerciale' }));
    await waitFor(() => expect(dialog.getByLabelText('Code projet')).toHaveValue(first.projectCode));
    await waitFor(() => expect(quoteExportMocks.buildProjectQuoteExport).toHaveBeenCalledTimes(1));
    expect(quoteExportMocks.buildProjectQuoteExport.mock.calls[0][1].offer.project.locationPlan).toEqual(
      expect.objectContaining({ includeInPdf: true, includeVoyageEstimateInPdf: false }),
    );
    const closeButton = dialog.getByRole('button', { name: 'Fermer' });
    expect(closeButton).toBeDisabled();
    expect(dialog.getByRole('button', { name: 'Enregistrer le devis' })).toBeDisabled();
    await act(async () => allowExportToFinish());
    await waitFor(() => expect(closeButton).toBeEnabled());
    await user.click(dialog.getByRole('radio', { name: 'Distance et durée' }));
    await user.click(dialog.getByRole('button', { name: 'Exporter l’offre commerciale' }));
    await waitFor(() => expect(mutationMocks.saveProject).toHaveBeenCalledTimes(2));
    expect(mutationMocks.saveProject).toHaveBeenNthCalledWith(2, expect.anything(), expect.objectContaining({
      expectedUpdatedAt: first.updatedAt,
      projectId: first.id,
    }));
    await waitFor(() => expect(quoteExportMocks.buildProjectQuoteExport).toHaveBeenCalledTimes(2));
    const navigationPlan = quoteExportMocks.buildProjectQuoteExport.mock.calls[1][1].offer.project.locationPlan;
    expect(navigationPlan).toMatchObject({ includeInPdf: true });
    expect(navigationPlan).not.toHaveProperty('includeVoyageEstimateInPdf');
    expect(onSaved).not.toHaveBeenCalled();
    await waitFor(() => expect(closeButton).toBeEnabled());
    await user.click(closeButton);
    expect(onClose).toHaveBeenCalledWith(second);
  });
});

describe('ProjectEditor client contact presentation', () => {
  it('shows the selected client postal details for every contract and updates them without mutating or saving the client', async () => {
    const user = userEvent.setup();
    const clients = [{ id: 50, name: 'Compagnie Atlantique', active: true, representedBy: 'Marie MARTIN', address: 'Bâtiment A\n1 quai de la Douane', postalCode: '29200', city: 'Brest', country: 'France', phone: '02 98 00 00 00', email: 'contact@atlantique.example' },
      { id: 51, name: 'Client suivant', active: true, representedBy: 'Yves DUPONT', address: '2 quai du Port', postalCode: '50100', city: 'Cherbourg', country: 'France', phone: '02 33 00 00 00', email: 'contact@suivant.example' }];
    const original = structuredClone(clients);
    render(<ProjectEditor client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never} clients={clients as never} contractTypes={[]} statuses={[]} towedAssets={[]} vessels={vessels} onClose={vi.fn()} onSaved={vi.fn()} />);
    const selector = screen.getByLabelText('Client / affréteur');
    expect(screen.queryByRole('region', { name: 'Coordonnées du client' })).not.toBeInTheDocument();
    await user.selectOptions(selector, '50');
    for (const type of ['Offre Commerciale', 'Contrat de Remorquage', "Contrat d'Affrètement à Temps", "Contrat d'Affrètement Coque Nue", 'BIMCO']) {
      await user.selectOptions(screen.getByLabelText('Type de contrat'), type);
      expect(selector).toHaveValue('50');
      const details = within(screen.getByRole('region', { name: 'Coordonnées du client' }));
      expect(details.getByText('Marie MARTIN')).toBeInTheDocument();
      expect(details.getByText(/Bâtiment A/).closest('address')!.textContent).toBe('Bâtiment A\n1 quai de la Douane\n29200 Brest\nFrance');
      expect(details.getByText('02 98 00 00 00')).toBeInTheDocument(); expect(details.getByText('contact@atlantique.example')).toBeInTheDocument();
    }
    await user.selectOptions(selector, '51');
    const details = within(screen.getByRole('region', { name: 'Coordonnées du client' }));
    expect(details.getByText('Yves DUPONT')).toBeInTheDocument(); expect(details.queryByText('Marie MARTIN')).not.toBeInTheDocument();
    expect(details.getByText('contact@suivant.example')).toBeInTheDocument();
    expect(clients).toEqual(original); expect(mutationMocks.saveClient).not.toHaveBeenCalled(); expect(mutationMocks.saveProject).not.toHaveBeenCalled();
  });

  it('retains the contact data of a newly created client in the project without waiting for a catalogue reload', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [] }) }));
    const user = userEvent.setup(); mutationMocks.saveClient.mockResolvedValue(52);
    render(<ProjectEditor client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never} clients={[]} contractTypes={[]} statuses={[]} towedAssets={[]} vessels={vessels} onClose={vi.fn()} onSaved={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Ajouter un client ou affréteur' }));
    const editor = within(screen.getByRole('dialog', { name: 'Créer un client' }));
    await user.type(editor.getByLabelText('Nom du client *'), 'Nouveau client maritime');
    await user.type(editor.getByLabelText('Prénom'), 'marie'); await user.type(editor.getByLabelText('NOM'), 'martin');
    await user.type(editor.getByLabelText('Adresse'), '10 quai du Port');
    await user.type(editor.getByLabelText('Téléphone'), '02 33 00 00 00'); await user.type(editor.getByLabelText('Courriel'), 'contact@nouveau.example');
    await user.click(editor.getByRole('button', { name: 'Enregistrer dans Supabase' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Créer un client' })).not.toBeInTheDocument());
    expect(screen.getByLabelText('Client / affréteur')).toHaveValue('52');
    const details = within(screen.getByRole('region', { name: 'Coordonnées du client' }));
    for (const value of ['Marie MARTIN', '10 quai du Port', '02 33 00 00 00', 'contact@nouveau.example']) expect(details.getByText(value)).toBeInTheDocument();
    expect(mutationMocks.saveClient).toHaveBeenCalledTimes(1); expect(mutationMocks.saveProject).not.toHaveBeenCalled();
  });
});

describe('ProjectEditor optional location', () => {
  it('forwards commercial ports to the location map and saves manual framing without changing the ports', async () => {
    const user = userEvent.setup(), onSaved = vi.fn();
    const mapViewport = { centerLatitude: 49.654321, centerLongitude: -1.789012, longitudeSpan: .023456789 };
    mutationMocks.saveProject.mockResolvedValue({ id: 145, projectCode: 'P145', title: project.title, updatedAt: '2026-11-01T10:00:00Z' });
    render(<ProjectEditor client={{ rpc: vi.fn() } as never} clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={onSaved}
      project={{ ...project, status: 'Non validé', contractType: 'Offre Commerciale', clientId: null, primaryVesselId: null, secondaryVesselId: null, deliveryPort: 'Brest', redeliveryPort: 'Cherbourg', operationArea: '', updatedAt: '2026-08-01T10:00:00Z', locationPlan: emptyProjectLocationPlan() } as never}
      statuses={['Non validé']} towedAssets={[]} vessels={vessels} />);
    await user.click(screen.getByRole('button', { name: /Localisation/ }));
    expect(locationMapMock).toHaveBeenLastCalledWith(expect.objectContaining({ departurePort: 'Brest', arrivalPort: 'Cherbourg' }));
    const map = locationMapMock.mock.calls.at(-1)![0] as { onMapViewportChange: (value: typeof mapViewport) => void };
    fireEvent.click(screen.getByRole('checkbox', { name: 'Joindre la localisation au PDF' }));
    // Calling the child callback models the final retained pan/zoom frame.
    fireEvent.change(screen.getByLabelText('Numéro des cartes marines'), { target: { value: '7120' } });
    act(() => map.onMapViewportChange(mapViewport));
    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mutationMocks.saveProject).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ deliveryPort: 'Brest', redeliveryPort: 'Cherbourg', locationPlan: expect.objectContaining({ mapViewport, charts: '7120', includeInPdf: true }) }));
  });
  it('numbers Location five for every contract and moves BIMCO Documents to six', async () => {
    const user = userEvent.setup();
    render(<ProjectEditor client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never} clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={vi.fn()} statuses={['Non validé']} towedAssets={[]} vessels={vessels} />);
    for (const contractType of ['Offre Commerciale', 'Contrat de Remorquage', "Contrat d'Affrètement à Temps", "Contrat d'Affrètement Coque Nue", 'BIMCO']) {
      await user.selectOptions(screen.getByLabelText('Type de contrat'), contractType);
      await user.click(screen.getByRole('button', { name: /Localisation/ }));
      expect(screen.getByRole('group', { name: '5 Localisation' })).toBeVisible();
      if (contractType === 'BIMCO') { await user.click(screen.getByRole('button', { name: /Documents/ })); expect(screen.getByRole('group', { name: '6 Documents' })).toBeVisible(); }
    }
  });
  it('clones a saved location without aliasing its points or substituting commercial delivery for ETD', () => {
    const locationPlan = emptyProjectLocationPlan(); locationPlan.etd = '2026-11-03T10:00';
    locationPlan.zones = [{ id: 'zone', name: 'Zone', vertices: [{ latitude: '', longitude: '' }] }];
    const saved = { ...project, contractType: 'Offre Commerciale', deliveryAt: '2026-11-01T08:00', locationPlan };
    const form = projectToWriteInput(saved as never);
    expect(form.locationPlan).toEqual(locationPlan); expect(form.locationPlan).not.toBe(locationPlan);
    form.locationPlan!.zones[0].vertices[0].latitude = '49'; expect(locationPlan.zones[0].vertices[0].latitude).toBe('');
    expect(form.locationPlan!.etd).toBe('2026-11-03T10:00');
  });
  it('saves location-only changes even with an unfinished GPX import open in the project form', async () => {
    const user = userEvent.setup(), onSaved = vi.fn();
    mutationMocks.saveProject.mockResolvedValue({ id: 145, projectCode: 'P145', title: project.title, updatedAt: '2026-11-01T10:00:00Z' });
    render(<ProjectEditor client={{ rpc: vi.fn() } as never} clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={onSaved} project={{ ...project, status: 'Non validé', contractType: 'Offre Commerciale', clientId: null, primaryVesselId: null, secondaryVesselId: null, deliveryPort: '', redeliveryPort: '', operationArea: '', updatedAt: '2026-08-01T10:00:00Z' } as never} statuses={['Non validé']} towedAssets={[]} vessels={vessels} />);
    await user.click(screen.getByRole('button', { name: /Localisation/ }));
    expect(screen.getByRole('group', { name: '5 Localisation' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Joindre la localisation au PDF' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Ajouter un waypoint' }));
    await user.click(screen.getByRole('button', { name: 'Importer les waypoints' }));
    const importer = within(screen.getByRole('region', { name: 'Import de waypoints GPX' }));
    await user.selectOptions(importer.getByLabelText('Contenu à importer'), 'zone');
    const zoneName = importer.getByLabelText('Nom de la zone');
    expect(zoneName).toHaveValue('');
    await user.click(zoneName);
    await user.keyboard('{Enter}');
    expect(mutationMocks.saveProject).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mutationMocks.saveProject).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ locationPlan: expect.objectContaining({ includeInPdf: false, waypoints: [expect.objectContaining({ latitude: '', longitude: '', etaMode: 'automatic' })] }) }));
  });
});

describe('ProjectEditor document categories', () => {
  it('keeps a confirmed empty company catalog empty instead of inventing upload choices', async () => {
    const query = { select: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [], error: null }) };
    const client = { from: vi.fn(() => query), rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
    const user = userEvent.setup();
    render(<ProjectEditor client={client as never} clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={vi.fn()} statuses={['Non validé']} towedAssets={[]} vessels={vessels} />);
    await waitFor(() => expect(query.order).toHaveBeenCalled());
    await user.click(within(screen.getByLabelText('Étapes de création du projet')).getByRole('button', { name: /Documents/ }));
    const library = screen.getByRole('region', { name: 'Pièces jointes du projet' });
    expect(within(library).queryByRole('heading', { name: 'HSE' })).not.toBeInTheDocument();
    expect(within(library).queryByLabelText(/Ajouter des documents/)).not.toBeInTheDocument();
    await user.click(within(library).getByRole('button', { name: 'Modifier les catégories' }));
    expect(within(library).getByRole('button', { name: 'Ajouter une catégorie' })).toBeEnabled();
  });
});

function renderEditor(canViewCharterHire: boolean) {
  return render(
    <ProjectPlanningEditor
      canViewCharterHire={canViewCharterHire}
      client={{ rpc: vi.fn() } as never}
      initialVesselIds={[1]}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      project={project}
      vessels={vessels}
    />,
  );
}

describe('ProjectPlanningEditor permissions', () => {
  it('never renders charter-hire controls for non Admin/Direction profiles', () => {
    renderEditor(false);
    expect(screen.queryByLabelText('Loyer d’affrètement')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Devise')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un navire' })).toBeInTheDocument();
  });

  it('renders charter-hire controls for Admin/Direction profiles', () => {
    renderEditor(true);
    expect(screen.getByLabelText('Loyer d’affrètement')).toBeInTheDocument();
    expect(screen.getByLabelText('Devise')).toBeInTheDocument();
  });
});

describe('ProjectEditor contract hire periods', () => {
  it('replaces the hire schedule with one daily EUR hire for a commercial offer', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));

    expect(screen.queryByRole('region', { name: 'Barème des loyers d’affrètement' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Loyer en prolongation')).not.toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Loyer d’affrètement/ })).toBeInTheDocument();
    expect(screen.getByText('€ / jour')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Facturation/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Zone d’opération')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Support ROV')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Support plongée')).not.toBeInTheDocument();
  });

  it('separates BIMCO from the categorized document library and accepts several expiring files', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={['Offre commerciale']}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    expect(screen.getAllByRole('option').filter((option) => (
      ['Offre Commerciale', 'Contrat de Remorquage', "Contrat d'Affrètement à Temps", "Contrat d'Affrètement Coque Nue", 'BIMCO'].includes(option.textContent || '')
    )).map((option) => option.textContent)).toEqual([
      'Offre Commerciale',
      'Contrat de Remorquage',
      "Contrat d'Affrètement à Temps",
      "Contrat d'Affrètement Coque Nue",
      'BIMCO',
    ]);
    const contractType = screen.getByLabelText('Type de contrat');
    await user.selectOptions(contractType, 'Contrat de Remorquage');
    expect(screen.getByRole('img', { name: 'CONTRAT DE REMORQUAGE, page 1' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Page suivante' }));
    expect(screen.getByRole('img', { name: 'CONTRAT DE REMORQUAGE, page 2' })).toBeInTheDocument();
    await user.selectOptions(contractType, "Contrat d'Affrètement à Temps");
    expect(screen.getByRole('img', { name: 'CONTRAT D’AFFRÈTEMENT À TEMPS, page 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('1. Lieu de signature')).toHaveValue('Cherbourg-En-Cotentin');
    expect(screen.getByLabelText('1. Date de signature')).toHaveValue(localTodayIso());
    expect(screen.getByLabelText('14. Indemnité de fin de contrat anticipé')).toHaveValue('50% de la durée ferme restante');
    expect(screen.getByLabelText('15. Valeur à assurer (Si applicable)')).toBeInTheDocument();
    expect(screen.getByLabelText('16. Assurance à la charge de')).toHaveValue('Affréteur');
    expect(screen.getByLabelText('17. Loi applicable')).toHaveValue('Française');
    expect(screen.getByLabelText('18. Juridiction compétente')).toHaveValue('Tribunal maritime du Havre');
    expect(screen.getByLabelText(/^13\. Loyer journalier/)).toBeInTheDocument();
    expect(screen.getByLabelText('12. Options de prolongation')).toBeInTheDocument();
    expect(screen.queryByLabelText('Statut')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Description')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    expect(screen.getByLabelText('Sur camion – Déchargement à la charge de l’affréteur')).not.toBeChecked();
    expect(screen.getByLabelText('7. Date de livraison')).toBeInTheDocument();
    expect(screen.getByLabelText('9. Date de restitution')).toBeInTheDocument();
    expect(screen.queryByLabelText('Début du projet')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Fin du projet')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Début d’affrètement')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Contrat d'Affrètement/ }));
    await user.click(screen.getByRole('button', { name: 'Page suivante' }));
    expect(screen.getByRole('img', { name: 'CONTRAT D’AFFRÈTEMENT À TEMPS, page 2' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('12. Options de prolongation'), 'Deux périodes de cinq jours');
    const charterSection = screen.getByRole('region', { name: "Cases du contrat d'affrètement" });
    const timeCharterFields = Array.from(charterSection.querySelectorAll('label')).map((label) => label.textContent);
    await user.selectOptions(contractType, "Contrat d'Affrètement Coque Nue");
    expect(Array.from(charterSection.querySelectorAll('label')).map((label) => label.textContent)).toEqual(timeCharterFields);
    expect(screen.getByLabelText('12. Options de prolongation')).toHaveValue('Deux périodes de cinq jours');
    expect(screen.getByRole('img', { name: 'CONTRAT D’AFFRÈTEMENT COQUE NUE, page 1' })).toBeInTheDocument();
    for (const [type, vesselLabel] of [
      ['Contrat de Remorquage', '5. Remorqueur · Navire principal *'],
      ["Contrat d'Affrètement à Temps", '4. Navire affrété *'],
      ["Contrat d'Affrètement Coque Nue", '4. Navire affrété *'],
    ]) {
      await user.selectOptions(contractType, 'BIMCO');
      await user.click(screen.getByRole('button', { name: /Facturation/ }));
      await user.selectOptions(screen.getByRole('combobox', { name: 'Navire principal *' }), '1');
      await user.selectOptions(contractType, type);
      const vessel = screen.getByRole('combobox', { name: vesselLabel });
      expect(vessel).toBeVisible();
      expect(vessel).toHaveValue('1');
      expect(vessel.closest('fieldset')).toHaveAttribute('id', 'project-step-offer');
      expect(screen.queryByRole('button', { name: /Facturation/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Documents/ }));
      expect(screen.getByRole('group', { name: '4 Documents' })).toBeVisible();
    }
    await user.selectOptions(contractType, 'BIMCO');
    expect(screen.getByText('1 / 29')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Page suivante' }));
    expect(screen.getByText('2 / 29')).toBeInTheDocument();
    await user.selectOptions(contractType, 'Offre Commerciale');
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    await user.selectOptions(contractType, 'BIMCO');
    expect(screen.getByRole('button', { name: /BIMCO/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Documents/ }));
    expect(screen.getByRole('region', { name: 'Pièces jointes du projet' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Offre Commerciale' })).toBeInTheDocument();
    expect(screen.getByText('HSE')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Facturation' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Toilette de Mer' })).toBeInTheDocument();
    expect(screen.getByText('Attestation Expert/BV')).toBeInTheDocument();

    const fileInput = screen.getByLabelText('Ajouter des documents · Offre Commerciale · Contrat');
    await user.upload(fileInput, [
      new File(['contrat'], 'contrat.pdf', { type: 'application/pdf' }),
      new File(['annexe'], 'annexe.pdf', { type: 'application/pdf' }),
    ]);
    expect(screen.getByText('contrat.pdf')).toBeInTheDocument();
    expect(screen.getByText('annexe.pdf')).toBeInTheDocument();
    expect(screen.getByLabelText('Date d’échéance de contrat.pdf')).toHaveAttribute('type', 'date');
  });

  it('shows the firm duration in the offer preview only while both dates are filled', async () => {
    const user = userEvent.setup();
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
      clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={vi.fn()}
      statuses={[]} towedAssets={[]} vessels={vessels}
    />);
    const preview = within(screen.getByRole('region', { name: 'Aperçu du document généré' }));
    expect(preview.queryByText('DURÉE FERME')).not.toBeInTheDocument();
    expect(preview.getByText('CARBURANT')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    fireEvent.input(screen.getByLabelText('Début du projet'), { target: { value: '2026-09-04' } });
    expect(preview.queryByText('DURÉE FERME')).not.toBeInTheDocument();
    fireEvent.input(screen.getByLabelText('Fin du projet'), { target: { value: '2026-09-11' } });
    expect(preview.getByText('DURÉE FERME')).toBeInTheDocument();
    expect(preview.getByText('8 jours calendaires')).toBeInTheDocument();
    fireEvent.input(screen.getByLabelText('Début du projet'), { target: { value: '' } });
    expect(preview.queryByText('DURÉE FERME')).not.toBeInTheDocument();
    expect(preview.getByText('CARBURANT')).toBeInTheDocument();
  });

  it('copies project boundaries to planning timestamps and defaults the Fuel terms', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    fireEvent.input(screen.getByLabelText('Début du projet'), { target: { value: '2026-09-04' } });
    fireEvent.input(screen.getByLabelText('Fin du projet'), { target: { value: '2026-09-11' } });

    expect(screen.getByLabelText('Livraison')).toHaveValue('2026-09-04T10:00');
    expect(screen.getByLabelText('Début d’affrètement')).toHaveValue('2026-09-04T10:00');
    expect(screen.getByLabelText('Restitution')).toHaveValue('2026-09-11T18:00');
    expect(screen.getByLabelText('Fin d’affrètement')).toHaveValue('2026-09-11T18:00');

    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));
    expect(screen.getByLabelText('Fuel')).toHaveValue("A la charge de l'affréteur");
  });

  it.each(['Créer le projet', 'Enregistrer le brouillon'])('saves an undated project with %s without creating a planning operation', async (buttonName) => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const result = { id: 501, projectCode: 'P501', title: 'Projet sans dates', updatedAt: '2026-09-22T10:00:00Z' };
    mutationMocks.saveProject.mockResolvedValueOnce(result);
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet sans dates');
    await user.selectOptions(screen.getByLabelText('Statut'), 'Validé');
    await user.click(screen.getByRole('button', { name: buttonName }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(result));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mutationMocks.saveProject).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.objectContaining({
      title: 'Projet sans dates',
      startsOn: '',
      endsOn: '',
      deliveryAt: '',
      redeliveryAt: '',
      primaryVesselId: null,
      status: buttonName === 'Enregistrer le brouillon' ? 'Non validé' : 'Validé',
    }));
    expect(mutationMocks.saveProjectPlanningOccurrence).not.toHaveBeenCalled();
  });

  it.each([
    { startsOn: '2026-10-01', endsOn: '', vesselIds: [1] },
    { startsOn: '', endsOn: '2026-10-03', vesselIds: [1] },
    { startsOn: '2026-10-01', endsOn: '2026-10-03', vesselIds: [] },
  ])('saves partial planning information without scheduling an operation: %j', async (initialOperation) => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const result = { id: 502, projectCode: 'P502', title: 'Projet à compléter', updatedAt: '2026-09-22T10:00:00Z' };
    mutationMocks.saveProject.mockResolvedValueOnce(result);
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P502', error: null }) } as never}
      clients={[]} contractTypes={[]} initialOperation={initialOperation} onClose={vi.fn()}
      onSaved={onSaved} statuses={[]} towedAssets={[]} vessels={vessels}
    />);

    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet à compléter');
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(result));
    expect(mutationMocks.saveProject).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      startsOn: initialOperation.startsOn,
      endsOn: initialOperation.endsOn,
      primaryVesselId: initialOperation.vesselIds[0] ?? null,
    }));
    expect(mutationMocks.saveProjectPlanningOccurrence).not.toHaveBeenCalled();
  });

  it('keeps the chosen status after a failed draft save and allows retrying normal creation', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mutationMocks.saveProject.mockRejectedValueOnce(new Error('Connexion indisponible'));
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P503', error: null }) } as never}
      clients={[]} contractTypes={[]} onClose={vi.fn()} onSaved={onSaved}
      statuses={[]} towedAssets={[]} vessels={vessels}
    />);
    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet à reprendre');
    await user.selectOptions(screen.getByLabelText('Statut'), 'Validé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion indisponible');
    expect(screen.getByLabelText('Statut')).toHaveValue('Validé');
    expect(onSaved).not.toHaveBeenCalled();
    const result = { id: 503, projectCode: 'P503', title: 'Projet à reprendre', updatedAt: '2026-09-22T10:00:00Z' };
    mutationMocks.saveProject.mockResolvedValueOnce(result);
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(result));
    expect(mutationMocks.saveProject).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ status: 'Validé' }));
  });

  it.each(['mission', 'documents'])('does not silently discard pending operation %s when dates are absent', async (content) => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<ProjectEditor
      client={{ rpc: vi.fn().mockResolvedValue({ data: 'P504', error: null }) } as never}
      clients={[]} contractTypes={[]} initialOperation={{ startsOn: '', endsOn: '', vesselIds: [1] }}
      onClose={vi.fn()} onSaved={onSaved} statuses={[]} towedAssets={[]} vessels={vessels}
    />);
    await user.type(screen.getByLabelText('Nom du projet *'), 'Projet avec mission');
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    if (content === 'mission') {
      await user.type(screen.getByLabelText('Description / mission'), 'Inspection du port');
    } else {
      await user.upload(screen.getByLabelText(/Documents de l’opération/), new File(['mission'], 'mission.pdf', { type: 'application/pdf' }));
    }
    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Pour un projet sans dates');
    expect(mutationMocks.saveProject).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('creates a non-validated planning operation from Delivery, Redelivery and selected vessels', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mutationMocks.saveProject.mockClear();
    mutationMocks.saveProjectPlanningOccurrence.mockClear();
    mutationMocks.saveProject.mockResolvedValueOnce({
      id: 501,
      projectCode: 'P501',
      title: 'Mission automatique',
      updatedAt: '2026-08-20T15:00:00Z',
    });
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P501', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.type(screen.getByLabelText('Nom du projet *'), 'Mission automatique');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Navire principal *' }), '1');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Navire secondaire' }), '2');
    const descriptionEditor = screen.getByRole('textbox', { name: 'Description' });
    descriptionEditor.innerHTML = '<p><strong>Inspection en mer</strong></p><script>alert(1)</script>';
    fireEvent.input(descriptionEditor);
    expect(within(screen.getByRole('region', { name: 'Aperçu du document généré' })).getByText('Inspection en mer').tagName).toBe('STRONG');
    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    fireEvent.change(screen.getByLabelText('Livraison'), { target: { value: '2026-09-04T10:00' } });
    fireEvent.change(screen.getByLabelText('Restitution'), { target: { value: '2026-09-11T18:00' } });
    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));
    [
      ['Description de la prestation incluse dans le loyer d’affrètement', 'Navire et équipage dédiés.'],
      ['Description de la prestation incluse dans les frais de mobilisation', 'Préparation et transit aller.'],
      ['Description de la prestation incluse dans les frais de démobilisation', 'Transit retour et remise en configuration.'],
    ].forEach(([label, value]) => {
      const editor = screen.getByRole('textbox', { name: label });
      editor.innerHTML = value;
      fireEvent.input(editor);
    });
    expect(screen.queryByRole('button', { name: /Facturation/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));

    await waitFor(() => {
      expect(mutationMocks.saveProjectPlanningOccurrence).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          description: 'Inspection en mer',
          endsOn: '2026-09-11',
          projectId: 501,
          startsOn: '2026-09-04',
          status: 'Non validé',
          vesselIds: [1, 2],
        }),
      );
    });
    expect(mutationMocks.saveProject).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ description: '<p><strong>Inspection en mer</strong></p>' }),
    );
    expect(mutationMocks.saveProjectTowedAsset).not.toHaveBeenCalled();
    expect(mutationMocks.saveProjectContractDetails).toHaveBeenCalledWith(
      expect.anything(),
      501,
      expect.objectContaining({
        supplytimeData: expect.objectContaining({
          commercial_charter_hire_service_description: '<p>Navire et équipage dédiés.</p>',
          commercial_demobilisation_service_description: '<p>Transit retour et remise en configuration.</p>',
          commercial_mobilisation_service_description: '<p>Préparation et transit aller.</p>',
        }),
      }),
      null,
    );
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 501, projectCode: 'P501' }));
  });

  it('links an existing optional towed asset below the principal vessel in Identification', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn() } as never}
        clients={[]}
        contract={{ towedAssetId: null } as never}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        project={{ ...project, contractType: 'Offre Commerciale', status: 'Non validé', clientId: null, primaryVesselId: null, secondaryVesselId: null, deliveryPort: '', redeliveryPort: '', operationArea: '' } as never}
        statuses={['Non validé']}
        towedAssets={[towedAsset, { ...towedAsset, id: 9, name: 'AR MOR', lengthOverallM: 30 }]}
        vessels={vessels}
      />,
    );

    const identification = within(screen.getByRole('group', { name: '1 Identification' }));
    const principal = identification.getByRole('combobox', { name: 'Navire principal *' });
    const secondary = identification.getByRole('combobox', { name: 'Navire secondaire' });
    const assetSection = identification.getByRole('region', { name: 'Remorqué' });
    const assetSelect = within(assetSection).getByRole('combobox', { name: 'Nom du remorqué' });
    expect(principal.compareDocumentPosition(assetSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(assetSection.compareDocumentPosition(secondary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(assetSelect).not.toBeRequired();
    expect(assetSelect).toHaveDisplayValue('Sans remorqué');
    expect(within(assetSelect).getAllByRole('option').map(option => option.textContent))
      .toEqual(['Sans remorqué', 'AR MOR', 'DENVER']);
    await user.selectOptions(assetSelect, String(towedAsset.id));
    expect(within(assetSection).getByRole('textbox', { name: 'Nom' })).toHaveValue('DENVER');
    expect(within(assetSection).getByLabelText('Étrave')).toHaveDisplayValue('Non');
    expect(within(assetSection).getByLabelText('Spud')).toHaveDisplayValue('Oui');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mutationMocks.saveProjectContractDetails).toHaveBeenCalledWith(
      expect.anything(), 145, expect.objectContaining({ contractType: 'Offre Commerciale' }), towedAsset.id,
    );
    expect(mutationMocks.saveProjectTowedAsset).not.toHaveBeenCalled();
  });

  it('creates and links a new towed asset after discarding an unfinished entry', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mutationMocks.saveProject.mockResolvedValueOnce({ ...project, updatedAt: '2026-08-20T15:00:00Z' });
    mutationMocks.saveProjectTowedAsset.mockResolvedValueOnce(9);
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P145', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.type(screen.getByRole('textbox', { name: 'Nom du projet *' }), project.title);
    const assetSection = within(screen.getByRole('region', { name: 'Remorqué' }));
    const assetSelect = assetSection.getByRole('combobox', { name: 'Nom du remorqué' });
    const addAsset = assetSection.getByRole('button', { name: 'Ajouter un remorqué' });
    await user.click(addAsset);
    await user.type(assetSection.getByRole('textbox', { name: 'Nom' }), 'Brouillon');
    await user.selectOptions(assetSelect, 'Sans remorqué');
    expect(assetSection.queryByRole('textbox', { name: 'Nom' })).not.toBeInTheDocument();

    await user.click(addAsset);
    const assetName = assetSection.getByRole('textbox', { name: 'Nom' });
    expect(assetName).toHaveValue('');
    await user.type(assetName, 'Ponton de chantier');
    expect(assetSection.getByLabelText('Étrave')).toHaveDisplayValue('Non renseigné');
    expect(assetSection.getByLabelText('Spud')).toHaveDisplayValue('Non renseigné');
    await user.selectOptions(assetSection.getByLabelText('Étrave'), 'Non');
    await user.selectOptions(assetSection.getByLabelText('Spud'), 'Oui');
    await user.click(screen.getByRole('button', { name: 'Créer le projet' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mutationMocks.saveProjectTowedAsset).toHaveBeenCalledExactlyOnceWith(
      expect.anything(), expect.objectContaining({ id: null, name: 'Ponton de chantier', hasBow: false, hasSpud: true }),
    );
    expect(mutationMocks.saveProjectContractDetails).toHaveBeenCalledWith(
      expect.anything(), 145, expect.objectContaining({ title: project.title }), 9,
    );
  });

  it('removes the towed asset from an existing commercial offer', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn() } as never}
        clients={[]}
        contract={{ towedAssetId: towedAsset.id } as never}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        project={{ ...project, contractType: 'Offre Commerciale', status: 'Non validé', clientId: null, primaryVesselId: null, secondaryVesselId: null, deliveryPort: '', redeliveryPort: '', operationArea: '' } as never}
        statuses={['Non validé']}
        towedAssets={[towedAsset]}
        vessels={vessels}
      />,
    );

    const assetSelect = screen.getByRole('combobox', { name: 'Nom du remorqué' });
    expect(assetSelect).toHaveDisplayValue('DENVER');
    await user.selectOptions(assetSelect, 'Sans remorqué');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mutationMocks.saveProjectContractDetails).toHaveBeenCalledWith(
      expect.anything(), 145, expect.objectContaining({ contractType: 'Offre Commerciale' }), null,
    );
    expect(mutationMocks.saveProjectTowedAsset).not.toHaveBeenCalled();
  });

  it('shows contractual defaults and loads an editable towed asset for a towage contract', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={['Affrètement à temps', 'Oil Spill Response', 'Contrat de Remorquage - BBTM']}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[towedAsset]}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));
    expect(screen.getByLabelText('Devise des frais')).toHaveValue('EUR');
    expect(screen.getByRole('option', { name: '€ — EUR' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Aperçu de l’identité armateur')).not.toBeInTheDocument();
    const commercialFields = [
      screen.getByLabelText('Identité armateur'),
      screen.getByRole('spinbutton', { name: /Loyer d’affrètement/ }),
      screen.getByLabelText('Description de la prestation incluse dans le loyer d’affrètement'),
      screen.getByLabelText('Frais de mobilisation'),
      screen.getByLabelText('Description de la prestation incluse dans les frais de mobilisation'),
      screen.getByLabelText('Frais de démobilisation'),
      screen.getByLabelText('Description de la prestation incluse dans les frais de démobilisation'),
      screen.getByLabelText('Devise des frais'),
      screen.getByLabelText('Fuel'),
    ];
    commercialFields.forEach((field) => {
      expect(field.closest('label, .project-editor-rich-field')).toHaveClass('is-wide');
    });
    commercialFields.slice(1).forEach((field, index) => {
      expect(commercialFields[index].compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    const contractType = screen.getByLabelText('Type de contrat');
    await user.selectOptions(contractType, 'Contrat de Remorquage');
    const tugCard = screen.getByRole('region', { name: 'Remorqueur' });
    expect(within(tugCard).getByRole('heading', { name: '5. Remorqueur · Navire principal *' })).toBeVisible();
    expect(within(tugCard).getByRole('combobox', { name: '5. Remorqueur · Navire principal *' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Remorqué' }).nextElementSibling).toBe(tugCard);
    expect(screen.queryByRole('button', { name: /Facturation/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('6. Conditions du remorqué')).toHaveValue(
      'Bonne condition de partance assurée par l’affréteur.',
    );
    expect(screen.getByLabelText('8. Créneau de départ')).toBeInTheDocument();
    expect(screen.getByLabelText('10. Temps prévu pour la connexion et autres opérations connexes')).toBeInTheDocument();
    expect(screen.getByLabelText('11. Temps prévu pour la déconnexion et autres opérations connexes')).toBeInTheDocument();
    expect(screen.getByLabelText('13. Coûts additionnels facultatifs')).toHaveValue(
      'Remorqueur au port : 3400€ HT / 24h.\nRemorqueur en mer : 4900€ HT / 24h (fuel inclus).',
    );
    expect(screen.getByLabelText('15. Conditions de paie')).toHaveValue(
      '- A la signature du contrat : 0%\n- Avant le départ du convoi : 0%\n- A 30 jours réception de facture : 100%',
    );
    expect(screen.getByLabelText('17. Autres conditions particulières')).toHaveValue('TVA 20%');
    expect(screen.getByRole('region', { name: 'Remorqué' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Nom du remorqué'), '8');
    expect(screen.getByLabelText('Type d’engin, de navire ou de colis')).toHaveValue('AUTOMOTEUR FLUVIAL');
    expect(screen.getByLabelText('Longueur hors tout (m)')).toHaveValue(82);
  });

  it('shows commercial reserves in the offer only when Operations contains a selection or free text', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    const preview = within(screen.getByRole('region', { name: 'Aperçu du document généré' }));
    expect(preview.queryByText('RÉSERVES COMMERCIALES')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Opérations/ }));
    const availability = screen.getByRole('checkbox', {
      name: 'Sous réserve de disponibilité du navire et de validation technique et contractuelle.',
    });
    await user.click(availability);
    expect(preview.getByText('RÉSERVES COMMERCIALES')).toBeInTheDocument();
    expect(preview.getByText('Sous réserve de disponibilité du navire et de validation technique et contractuelle.')).toBeInTheDocument();

    await user.click(availability);
    expect(preview.queryByText('RÉSERVES COMMERCIALES')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Autre réserve'), 'Sous réserve de l’accord du port.');
    expect(preview.getByText('Sous réserve de l’accord du port.')).toBeInTheDocument();
  });

  it('shows included-service descriptions in the offer preview only after they are entered', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    const preview = within(screen.getByRole('region', { name: 'Aperçu du document généré' }));
    expect(preview.queryByText('Prestation incluse')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));
    await user.type(
      screen.getByLabelText('Description de la prestation incluse dans le loyer d’affrètement'),
      'Navire et équipage dédiés.',
    );

    expect(preview.getByText('Prestation incluse')).toBeInTheDocument();
    expect(preview.getByText('Navire et équipage dédiés.')).toBeInTheDocument();
  });

  it('switches to a preserved free-text conditions editor with commercial annexes', async () => {
    const user = userEvent.setup();
    render(
      <ProjectEditor
        client={{ rpc: vi.fn().mockResolvedValue({ data: 'P999', error: null }) } as never}
        clients={[]}
        contractTypes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        statuses={['Non validé']}
        towedAssets={[]}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Offre Commerciale/ }));
    await user.click(screen.getByRole('radio', { name: /Description libre et annexes/ }));

    expect(screen.queryByRole('spinbutton', { name: /Loyer d’affrètement/ })).not.toBeInTheDocument();
    const editor = screen.getByRole('textbox', { name: 'Description des conditions' });
    editor.innerHTML = '<p><strong>Forfait global</strong> incluant le transit.</p>';
    fireEvent.input(editor);
    await user.upload(
      screen.getByLabelText('Ajouter des pièces jointes aux conditions'),
      new File(['annexe'], 'Annexe commerciale.pdf', { type: 'application/pdf' }),
    );

    expect(screen.getAllByText('Annexe commerciale.pdf')).toHaveLength(2);
    expect(within(screen.getByRole('region', { name: 'Aperçu du document généré' })).getByText('Forfait global')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Conditions détaillées/ }));
    expect(screen.getByRole('spinbutton', { name: /Loyer d’affrètement/ })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Description libre et annexes/ }));
    expect(screen.getByRole('textbox', { name: 'Description des conditions' })).toHaveTextContent('Forfait global');
    await user.click(screen.getByRole('button', { name: /Identification/ }));
    expect(screen.getByRole('combobox', { name: 'Navire principal *' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Navire secondaire' })).toBeVisible();
  });

  it('does not rewrite an unchanged historical project while its contract snapshot is missing', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();

    render(
      <ProjectEditor
        client={{ rpc: vi.fn() } as never}
        clients={[]}
        contractTypes={[]}
        towedAssets={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        project={{
          ...project,
          contractType: 'BIMCO',
          id: 60,
          clientId: null,
          projectCode: 'P268',
          status: 'Non validé',
          updatedAt: '2026-08-07T08:05:49Z',
        } as never}
        statuses={['Non validé']}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));

    expect(mutationMocks.saveProject).not.toHaveBeenCalled();
    expect(mutationMocks.saveProjectContractDetails).toHaveBeenCalledWith(
      expect.anything(),
      60,
      expect.objectContaining({ ownerIdentity: expect.stringContaining('BBTM'), feeCurrency: 'EUR' }),
      null,
    );
    expect(mutationMocks.saveProjectContractHirePeriods).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 60, projectCode: 'P268' }));
  });

  it('saves a changed hire schedule without rewriting an unchanged project', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mutationMocks.saveProjectContractHirePeriods.mockResolvedValue(undefined);

    render(
      <ProjectEditor
        client={{ rpc: vi.fn() } as never}
        clients={[]}
        contract={{
          charterHire: 4450,
          hireCurrency: 'EUR',
          hirePeriods: [{
            charterHire: 4450,
            standbyHire: 3200,
            weatherStandbyHire: 2200,
            contractId: 3,
            endsOn: '2025-06-20',
            hireCurrency: 'EUR',
            hireUnit: 'Journalier',
            id: 1,
            projectId: 2,
            startsOn: '2024-05-31',
          }],
          hireUnit: 'Journalier',
        } as never}
        contractTypes={[]}
        towedAssets={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        project={{
          ...project,
          contractType: 'BIMCO',
          clientId: null,
          projectCode: 'P144',
          status: 'Non validé',
          updatedAt: '2026-08-10T10:00:00Z',
        } as never}
        statuses={['Non validé']}
        vessels={vessels}
      />,
    );

    await user.click(screen.getByRole('button', { name: /BIMCO/ }));
    await user.click(screen.getByRole('button', { name: /Facturation/ }));
    await user.click(screen.getByRole('button', { name: 'Ajouter une période' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer le projet' }));

    await waitFor(() => {
      expect(mutationMocks.saveProjectContractHirePeriods).toHaveBeenCalledWith(
        expect.anything(),
        145,
        expect.arrayContaining([
          expect.objectContaining({ startsOn: '2024-05-31', charterHire: 4450, standbyHire: 3200, weatherStandbyHire: 2200 }),
          expect.objectContaining({ startsOn: '2025-06-21', charterHire: 4450, standbyHire: 3200, weatherStandbyHire: 2200 }),
        ]),
      );
    });
    expect(mutationMocks.saveProject).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 145, projectCode: 'P144' }));
  });
});

describe('ClientEditor representative', () => {
  it('formats first and last names and saves their combined display value', async () => {
    const user = userEvent.setup();
    render(
      <ClientEditor
        client={{ rpc: vi.fn() } as never}
        clientRecord={{
          id: 50,
          name: 'COSMA',
          representedBy: 'Marie DUPONT DE LA TOUR',
          updatedAt: '2026-08-20T10:00:00Z',
        } as never}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('Prénom')).toHaveValue('Marie');
    expect(screen.getByLabelText('NOM')).toHaveValue('DUPONT DE LA TOUR');

    await user.clear(screen.getByLabelText('Prénom'));
    await user.type(screen.getByLabelText('Prénom'), 'jEAN-pIERRE');
    await user.clear(screen.getByLabelText('NOM'));
    await user.type(screen.getByLabelText('NOM'), 'dupré martin');
    expect(screen.getByLabelText('Prénom')).toHaveValue('Jean-Pierre');
    expect(screen.getByLabelText('NOM')).toHaveValue('DUPRÉ MARTIN');

    await user.click(screen.getByRole('button', { name: 'Enregistrer dans Supabase' }));
    await waitFor(() => {
      expect(mutationMocks.saveClient).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ representedBy: 'Jean-Pierre DUPRÉ MARTIN' }),
      );
    });
  });

  it('proposes cities from the postal code and saves the country without displaying its field', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('geo.api.gouv.fr/communes')) {
        return { ok: true, json: async () => [
          { nom: 'Les Pieux', population: 3290 },
          { nom: 'Le Rozel', population: 249 },
        ] } as Response;
      }
      return {
        ok: true,
        json: async () => ({ features: [{ properties: { city: 'Les Pieux', postcode: '50340', score: 0.92 } }] }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <ClientEditor
        client={{ rpc: vi.fn() } as never}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText('Pays')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Nom du client *'), 'Armement du Cotentin');
    await user.type(screen.getByLabelText('Code postal'), '50340');

    await waitFor(() => expect(screen.getByLabelText('Ville')).toHaveValue('Les Pieux'));
    expect(screen.getByRole('option', { name: 'Le Rozel' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Ville'), 'Le Rozel');
    await user.click(screen.getByRole('button', { name: 'Enregistrer dans Supabase' }));

    await waitFor(() => expect(mutationMocks.saveClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ city: 'Le Rozel', country: 'France', postalCode: '50340' }),
    ));
  });
});
