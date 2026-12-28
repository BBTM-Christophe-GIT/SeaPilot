import type { SupabaseClient } from '@supabase/supabase-js';
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPharmacyTracking, recordPharmacyOrder, receivePharmacyOrder, setPharmacyAssignment } from './pharmacyTracking';
import { PharmacyPage } from './PharmacyPage';
import type { RoleKey } from '../permissions/roles';
import { PHARMACY_EMERGENCY_BAG_KEY, blankPharmacyItem, type PharmacyCategory, type PharmacyControl, type PharmacyDotationRequirement, type PharmacyItem, type PharmacyVessel } from './pharmacyModel';
import { deletePharmacyCategory, downloadPharmacyControl, fetchPharmacyDotationRequirements, fetchPharmacyRegister, fetchPharmacyVesselExpiryCounts, fetchPharmacyVessels, savePharmacyCategory, savePharmacyItem, uploadPharmacyControl } from './pharmacyQueries';
import { buildPharmacyWorkbook } from './pharmacyWorkbook';
import { buildPharmacyPurchaseOrderPdf } from './pharmacyPurchaseOrderPdf';
import { downloadPharmacyPurchaseOrderSignature, fetchPharmacyPurchaseOrderContext, type PharmacyPurchaseOrderContext } from './pharmacyPurchaseOrderQueries';
import { PHARMACY_ALERT_FOCUS_MS } from './usePharmacyAlertPolling';

vi.mock('./pharmacyTracking', async (importOriginal) => ({ ...await importOriginal<typeof import('./pharmacyTracking')>(),
  fetchPharmacyTracking: vi.fn(), recordPharmacyOrder: vi.fn(), setPharmacyAssignment: vi.fn(), receivePharmacyOrder: vi.fn() }));
vi.mock('./pharmacyWorkbook', () => ({ buildPharmacyWorkbook: vi.fn() }));
vi.mock('./pharmacyPurchaseOrderPdf', () => ({ buildPharmacyPurchaseOrderPdf: vi.fn() }));
vi.mock('./pharmacyPurchaseOrderQueries', () => ({ downloadPharmacyPurchaseOrderSignature: vi.fn(), fetchPharmacyPurchaseOrderContext: vi.fn() }));
vi.mock('./pharmacyQueries', async (importOriginal) => ({ ...await importOriginal<typeof import('./pharmacyQueries')>(), fetchPharmacyVessels: vi.fn(), fetchPharmacyVesselExpiryCounts: vi.fn(), fetchPharmacyDotationRequirements: vi.fn(), fetchPharmacyRegister: vi.fn(), savePharmacyItem: vi.fn(), savePharmacyCategory: vi.fn(), deletePharmacyCategory: vi.fn(), uploadPharmacyControl: vi.fn(), downloadPharmacyControl: vi.fn() }));
const client = {} as SupabaseClient;
const vessels: PharmacyVessel[] = [{ id: 1, company_id: 1, name: 'GOURY', acronym: 'GRY', can_manage: true }, { id: 2, company_id: 1, name: 'SUROIT', acronym: 'SUR', can_manage: true }, { id: 3, company_id: 1, name: 'HIRONDELLE DE LA MANCHE', acronym: 'HIR', can_manage: true }];
const vesselExpiryCounts = { 1: { due: 2, expired: 1 }, 2: { due: 7, expired: 0 }, 3: { due: 0, expired: 5 } };
const item: PharmacyItem = { ...blankPharmacyItem(), id: 1, company_id: 1, vessel_id: 1, section: 'DOTATION B', category: '1. CARDIOLOGIE', brand: 'MARQUE SOURCE', designation: 'ARTICLE SOURCE', lot_number: 'N2069', quantity: '4', required_quantity: '4', expires_on: '2099-10-01', expiry_precision: 'month', notes: 'Observation du fichier', revision: 2, source_file: 'Inventaire Pharmacie - GOURY.xlsx', source_sheet: 'DOTATION MEDICALE', source_row: 4, updated_at: '2026-10-20T00:00:00Z' };
const expired: PharmacyItem = { ...item, id: 2, category: '2. SOINS', designation: 'ARTICLE PÉRIMÉ', quantity: '2 boîtes', expires_on: '2000-10-01', notes: 'OK' };
const missing: PharmacyItem = { ...item, id: 3, designation: 'ARTICLE SANS DATE', quantity: '', expires_on: null, expiry_precision: 'unknown' };
const control: PharmacyControl = { id: 20, company_id: 1, vessel_id: 1, issued_on: '2026-01-01', expires_on: '2099-01-01', storage_path: '1/1/control.pdf', file_name: 'Contrôle.pdf', file_size: 100, mime_type: 'application/pdf', created_at: '2026-01-01T00:00:00Z', is_current: true, revision: 1 };
const categoryFixtures: PharmacyCategory[] = ['1. CARDIOLOGIE', '2. SOINS'].map((name, index) => ({ id: 101 + index, company_id: 1, vessel_id: 1, name, revision: 2, created_at: '2026-10-22T00:00:00Z', updated_at: '2026-10-22T00:00:00Z' }));
const parentB = { ...categoryFixtures[0], medical_dotation: 'Dotation B' };
const parentC = { ...categoryFixtures[0], id: 201, medical_dotation: 'Dotation C' };
const articleB = { ...item, medical_dotation: 'Dotation B', section: 'Médicaments source B' };
const articleC = { ...item, id: 21, medical_dotation: 'Dotation C', section: 'Médicaments source B', designation: 'ARTICLE HISTORIQUE C' };
const orderContext: PharmacyPurchaseOrderContext = {
  issued_on: '2026-11-10', vessel_name: 'GOURY', registration_number: 'CH 001', imo_number: '1234567',
  medical_dotation: 'Dotation B', signer_name: 'Camille Exemple', signer_function: 'Capitaine de relève',
  signature_path: '1/12/signature.png', signature_mime_type: 'image/png', requirements: [],
  items: [{ ...articleB, medical_section: 'medicines', stock_unit: 'comprimé', stock_quantity: 9, strength: '500 mg', required_stock_quantity: 10, required_stock_unit: 'comprimé', required_strength: '500 mg', package_size: 10 }],
};
const stockedMedicine = { ...orderContext.items[0], stock_quantity: 10 };
const stockedEquipment: PharmacyItem = {
  ...articleB, id: 2, medical_section: 'equipment', designation: 'Ciseaux', category: 'Instruments',
  stock_quantity: 3, stock_unit: 'pièce', required_stock_quantity: 2, required_stock_unit: 'pièce',
};
function page(roles: RoleKey[] = ['admin'], initial = '/modules/pharmacy') { return render(<MemoryRouter initialEntries={[initial]}><PharmacyPage client={client} roles={roles} /></MemoryRouter>); }

describe('PharmacyPage', () => {
  beforeEach(() => {
    configure({ asyncUtilTimeout: 5000 });
    // Discard unconsumed one-shot responses if a previous test stopped before its request.
    vi.resetAllMocks();
    vi.mocked(fetchPharmacyTracking).mockResolvedValue({ orders: [], assignments: [] });
    vi.mocked(fetchPharmacyVessels).mockResolvedValue(vessels);
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue(vesselExpiryCounts);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item, expired, missing], controls: [], categories: categoryFixtures });
    vi.mocked(fetchPharmacyDotationRequirements).mockResolvedValue([]);
    vi.mocked(savePharmacyItem).mockResolvedValue(1);
    vi.mocked(savePharmacyCategory).mockResolvedValue(120);
    vi.mocked(deletePharmacyCategory).mockResolvedValue(undefined);
    vi.mocked(uploadPharmacyControl).mockResolvedValue(20);
  });
  it('shows source quantities, month precision and missing control without inventing a date', async () => {
    page();
    expect(await screen.findByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(screen.getByText('10/2099')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Quantité à bord de ARTICLE PÉRIMÉ' })).toHaveValue('2 boîtes');
    expect(screen.getByText('Aucun document déposé pour ce navire.')).toBeInTheDocument();
    expect(screen.getByText('Non renseignée')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Périmés.*1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Stock insuffisant.*0/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    expect(screen.getByText(/DOTATION MEDICALE · ligne 4/)).toBeInTheDocument();
    expect(screen.getByText('Observation du fichier')).toBeInTheDocument();
  });
  it('loads the emergency bag assigned to the vessel and saves its onboard stock', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'B restreinte', medical_emergency_bag: true }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [], controls: [], categories: [] });
    vi.mocked(fetchPharmacyDotationRequirements).mockResolvedValue([{
      catalog_code: 'E001', dotation_key: PHARMACY_EMERGENCY_BAG_KEY, medical_section: 'equipment',
      designation_key: 'compresse sterile', designation: 'Compresse stérile', category: 'Pansement',
      required_quantity: '4', required_stock_quantity: 4, required_stock_unit: 'paquet',
      packaging: 'Paquet de 5', regulatory_notes: 'Conditionnement stérile', source_page: 52,
      dotation_requirement_revision: null, applicability: 'standard',
    }]);
    page(['capitaine']);
    const user = userEvent.setup();
    const dotation = await screen.findByRole('combobox', { name: 'Type de dotation médicale' });
    await waitFor(() => expect(dotation).toBeEnabled());
    await user.selectOptions(dotation, PHARMACY_EMERGENCY_BAG_KEY);
    expect(await screen.findByText('Paquet de 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Modifier Compresse stérile' }));
    const form = await screen.findByRole('dialog', { name: 'Modifier l’article' });
    expect(within(form).getByLabelText('Quantité requise')).toBeDisabled();
    expect(within(form).getByLabelText('Catégorie')).toHaveValue('Pansement');
    await user.type(within(form).getByLabelText('Quantité à bord'), '2');
    await user.type(within(form).getByLabelText('Marque / modèle'), 'Exemple');
    await user.type(within(form).getByLabelText('Conditionnement à bord'), 'Paquet scellé');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(savePharmacyItem).toHaveBeenCalledWith(client, 1, expect.objectContaining({
      medical_dotation: PHARMACY_EMERGENCY_BAG_KEY, stock_quantity: 2, brand: 'Exemple',
      stock_packaging: 'Paquet scellé', required_stock_quantity: 4, update_dotation_requirement: false,
    }), undefined));
  });
  it('does not expose the order command to a Marin or a Captain outside the management scope', async () => {
    const marin = page(['marin']);
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.queryByRole('button', { name: 'Bon de commande PDF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Quantité à bord de ARTICLE SOURCE' })).not.toBeInTheDocument();
    marin.unmount();
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], can_manage: false }]);
    page(['capitaine']);
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.queryByRole('button', { name: 'Bon de commande PDF' })).not.toBeInTheDocument();
    expect(fetchPharmacyPurchaseOrderContext).not.toHaveBeenCalled();
  });

  it('links a local lot to a catalogue reference without changing stock and closes a received line separately', async () => {
    const lot: PharmacyItem = { ...articleB, medical_section: 'equipment', designation: 'SERINGUE 10ML', stock_unit: 'unité', stock_quantity: 3 };
    const reference: PharmacyDotationRequirement = {
      dotation_key: 'dotation b', medical_section: 'equipment', catalog_code: 'E047', category: 'Instruments',
      designation_key: 'seringue 10 ml', designation: 'Seringue 10 ml', required_quantity: '5', required_stock_quantity: 5,
      required_stock_unit: 'unité', applicability: 'standard', dotation_requirement_revision: null,
    };
    const pending = { id: 21, batch_id: 'test', dotation_key: reference.dotation_key, medical_section: reference.medical_section,
      catalog_code: 'E047', item_id: null, quantity: 2, unit: 'unité', designation: reference.designation,
      issued_on: '2026-12-27', issued_at: '2026-12-27T09:00:00Z', signer_name: 'Camille Exemple' };
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [lot], controls: [], categories: [] });
    vi.mocked(fetchPharmacyDotationRequirements).mockResolvedValue([reference]);
    vi.mocked(fetchPharmacyTracking).mockResolvedValueOnce({ assignments: [], orders: [pending] })
      .mockResolvedValueOnce({ assignments: [{ ...pending, item_id: lot.id, revision: 1 }], orders: [pending] });
    page(['capitaine']);
    const user = userEvent.setup();
    const local = await screen.findByRole('button', { name: 'Rapprochement de SERINGUE 10ML' });
    expect(screen.getByText('En Commande', { selector: 'strong' })).toBeInTheDocument();
    await user.click(local);
    const dialog = within(screen.getByRole('dialog'));
    await user.selectOptions(dialog.getByRole('combobox'), 'E047');
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(setPharmacyAssignment).toHaveBeenCalledWith(client, 1, lot.id, 'E047', false, 0);
    const canonical = await screen.findByRole('button', { name: 'Seringue 10 ml' });
    expect(canonical.closest('tr')).toHaveTextContent('Camille Exemple');
    expect(canonical.closest('tr')).toHaveTextContent('Stock insuffisant');
    await user.click(screen.getByRole('button', { name: 'En Commande (1)' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('émis par Camille Exemple');
    await user.click(screen.getByRole('button', { name: 'Marquer reçu' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la réception' }));
    expect(receivePharmacyOrder).toHaveBeenCalledWith(client, 1, 21);
    await waitFor(() => expect(screen.queryByText('En Commande', { selector: 'strong' })).not.toBeInTheDocument());
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });

  it('keeps the reviewed order open and prevents a download when recording fails', async () => {
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue(orderContext);
    vi.mocked(downloadPharmacyPurchaseOrderSignature).mockResolvedValue(new Uint8Array([1]));
    vi.mocked(buildPharmacyPurchaseOrderPdf).mockResolvedValue({ blob: new Blob(['pdf']), filename: 'bon.pdf' });
    vi.mocked(recordPharmacyOrder).mockRejectedValue(new Error('Émission non enregistrée'));
    const user = userEvent.setup();
    page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
    await user.click(await screen.findByRole('button', { name: 'Émettre le PDF signé' }));
    expect(await screen.findByText('Émission non enregistrée')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });

  it('counts an official stock directly for Le Rozel and orders one box for one missing tablet', async () => {
    const rozel = { ...vessels[0], name: 'LE ROZEL', medical_dotation: 'DOTATION B restreinte' };
    const reference: PharmacyDotationRequirement = {
      dotation_key: 'dotation b restreinte', medical_section: 'medicines',
      designation: 'Médicament exemple', designation_key: 'medicament exemple', catalog_code: 'M001',
      category: 'Médicaments', applicability: 'standard', dotation_requirement_revision: null,
      required_quantity: '10', required_stock_quantity: 10, required_stock_unit: 'comprimé', required_strength: '500 mg',
    };
    const counted: PharmacyItem = { ...item, designation: reference.designation, medical_section: 'medicines',
      medical_dotation: rozel.medical_dotation, category: reference.category!, stock_quantity: 9, quantity: '9',
      stock_unit: 'comprimé', strength: '500 mg', lot_number: '', expires_on: null };
    const requirements = [reference, { ...reference, catalog_code: 'M002',
      designation: 'Médicament à compter', designation_key: 'medicament a compter' }];
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([rozel]);
    vi.mocked(fetchPharmacyDotationRequirements).mockResolvedValue(requirements);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [], categories: [], controls: [] })
      .mockResolvedValue({ items: [counted], categories: [], controls: [] });
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue({ ...orderContext,
      vessel_name: rozel.name, medical_dotation: rozel.medical_dotation, items: [counted], requirements });
    vi.mocked(downloadPharmacyPurchaseOrderSignature).mockResolvedValue(new Uint8Array([1, 2]));
    vi.mocked(buildPharmacyPurchaseOrderPdf).mockResolvedValue({ blob: new Blob(['pdf']), filename: 'bon-le-rozel.pdf' });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:rozel'), revokeObjectURL: vi.fn() }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      page(['capitaine']);
      const user = userEvent.setup();
      const input = await screen.findByRole('textbox', { name: 'Quantité à bord de Médicament exemple' });
      expect(screen.getByRole('button', { name: 'Modifier Médicament exemple' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Supprimer Médicament exemple' })).toBeDisabled();
      await user.type(input, '9{Enter}');
      await waitFor(() => expect(savePharmacyItem).toHaveBeenCalledWith(client, 1, expect.objectContaining({
        designation: reference.designation, stock_quantity: 9, stock_unit: 'comprimé', strength: '500 mg',
        medical_dotation: rozel.medical_dotation, initialize_stock_quantity: true,
      }), undefined));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Supprimer Médicament exemple' })).toBeEnabled());
      expect(screen.getByRole('textbox', { name: 'Quantité à bord de Médicament exemple' })).toHaveValue('9');
      await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
      const dialog = await screen.findByRole('dialog', { name: 'Vérifier les quantités du bon' });
      expect(downloadPharmacyPurchaseOrderSignature).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('button', { name: 'Émettre le PDF signé' }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(fetchPharmacyPurchaseOrderContext).toHaveBeenCalledTimes(2);
      expect(buildPharmacyPurchaseOrderPdf).toHaveBeenCalledWith(expect.objectContaining({
        vesselName: 'LE ROZEL', lines: [expect.objectContaining({ designation: reference.designation, quantity: 1, unit: 'boîte' })],
      }));
    } finally {
      download.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('combines a calculated shortage and extra equipment despite inventory filters', async () => {
    const user = userEvent.setup();
    const signature = new Uint8Array([1, 2]);
    const blob = new Blob(['pdf'], { type: 'application/pdf' });
    const filename = 'bon-pharmacie-goury.pdf';
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue({ ...orderContext, items: [...orderContext.items, stockedEquipment] });
    vi.mocked(downloadPharmacyPurchaseOrderSignature).mockResolvedValue(signature);
    vi.mocked(buildPharmacyPurchaseOrderPdf).mockResolvedValue({ blob, filename });
    const createObjectURL = vi.fn(() => 'blob:pharmacy-pdf');
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      page(['armement']);
      await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
      await user.click(screen.getByRole('button', { name: /Périmés.*1/ }));
      expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
      const ribbon = screen.getByRole('navigation', { name: 'Commandes de l’inventaire pharmacie' });
      await user.click(within(ribbon).getByRole('button', { name: 'Bon de commande PDF' }));
      const dialog = await screen.findByRole('dialog', { name: 'Vérifier les quantités du bon' });
      await user.type(within(dialog).getByRole('spinbutton', { name: 'Quantité (pièce) pour Ciseaux' }), '2');
      await user.click(within(dialog).getByRole('button', { name: 'Émettre le PDF signé' }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(vi.mocked(fetchPharmacyPurchaseOrderContext).mock.calls).toEqual([[client, 1], [client, 1]]);
      expect(buildPharmacyPurchaseOrderPdf).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        issuedOn: '2026-11-10', vesselName: 'GOURY', registrationNumber: 'CH 001', imoNumber: '1234567', medicalDotation: 'Dotation B',
        signerName: 'Camille Exemple', signerFunction: 'Capitaine de relève', signature,
        lines: [
          expect.objectContaining({ designation: 'ARTICLE SOURCE', requiredStrength: '500 mg', quantity: 1, unit: 'boîte' }),
          expect.objectContaining({ designation: 'Ciseaux', quantity: 2, unit: 'pièce' }),
        ],
      }));
      expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
      expect(download.mock.contexts[0]).toHaveAttribute('download', filename);
    } finally {
      download.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('lets an authorized Captain order fully stocked medicines and equipment without changing the inventory', async () => {
    const user = userEvent.setup();
    const items = [stockedMedicine, stockedEquipment, { ...stockedEquipment, id: 3, designation: 'Pince' }];
    const freshOrder = { ...orderContext, items, signer_function: 'Capitaine' };
    vi.mocked(fetchPharmacyPurchaseOrderContext)
      .mockResolvedValueOnce({ ...orderContext, items })
      .mockResolvedValueOnce(freshOrder);
    vi.mocked(downloadPharmacyPurchaseOrderSignature).mockResolvedValue(new Uint8Array([1, 2]));
    vi.mocked(buildPharmacyPurchaseOrderPdf).mockResolvedValue({ blob: new Blob(['pdf']), filename: 'bon-complement.pdf' });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:complement'), revokeObjectURL: vi.fn() }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      page(['capitaine']);
      await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
      await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
      const dialog = await screen.findByRole('dialog', { name: 'Vérifier les quantités du bon' });
      expect(within(dialog).getByRole('button', { name: 'Émettre le PDF signé' })).toBeDisabled();
      const search = within(dialog).getByRole('searchbox');
      const medicine = within(dialog).getByRole('spinbutton', { name: 'Quantité (boîte) pour ARTICLE SOURCE' });
      const extra = within(dialog).getByRole('spinbutton', { name: 'Quantité (pièce) pour Pince' });
      await user.type(extra, '1');
      await user.clear(extra);
      await user.type(medicine, '2');
      await user.type(search, 'ciseaux');
      expect(medicine).not.toBeVisible();
      await user.type(within(dialog).getByRole('spinbutton', { name: 'Quantité (pièce) pour Ciseaux' }), '3');
      await user.click(within(dialog).getByRole('button', { name: 'Sur le bon (2)' }));
      expect(medicine).toBeVisible();
      expect(medicine).toHaveValue(2);
      expect(extra).not.toBeVisible();
      expect(downloadPharmacyPurchaseOrderSignature).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('button', { name: 'Émettre le PDF signé' }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(fetchPharmacyPurchaseOrderContext).toHaveBeenCalledTimes(2);
      expect(downloadPharmacyPurchaseOrderSignature).toHaveBeenCalledExactlyOnceWith(client, freshOrder);
      expect(buildPharmacyPurchaseOrderPdf).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        signerFunction: 'Capitaine',
        lines: [
          expect.objectContaining({ section: 'medicines', designation: 'ARTICLE SOURCE', quantity: 2, unit: 'boîte' }),
          expect.objectContaining({ section: 'equipment', designation: 'Ciseaux', quantity: 3, unit: 'pièce' }),
        ],
      }));
      expect(savePharmacyItem).not.toHaveBeenCalled();
    } finally {
      download.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('lets a Captain adjust a suggestion and remove both a calculated and a mandatory manual line before signing', async () => {
    const user = userEvent.setup();
    const items = [
      orderContext.items[0],
      { ...stockedEquipment, stock_quantity: 1 },
      { ...orderContext.items[0], id: 3, designation: 'Produit sans conditionnement', stock_quantity: 4, package_size: null },
    ];
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue({ ...orderContext, items });
    vi.mocked(downloadPharmacyPurchaseOrderSignature).mockResolvedValue(new Uint8Array([1, 2]));
    vi.mocked(buildPharmacyPurchaseOrderPdf).mockResolvedValue({ blob: new Blob(['pdf']), filename: 'bon-modifie.pdf' });
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: vi.fn(() => 'blob:modifie'), revokeObjectURL: vi.fn() }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      page(['capitaine']);
      await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
      await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
      const dialog = within(await screen.findByRole('dialog'));
      expect(dialog.getByRole('spinbutton', { name: /Produit sans conditionnement/ })).toBeRequired();
      await user.click(dialog.getByRole('button', { name: 'Retirer Produit sans conditionnement du bon' }));
      await user.click(dialog.getByRole('button', { name: 'Sur le bon (2)' }));
      const medicine = dialog.getByRole('spinbutton', { name: 'Quantité (boîte) pour ARTICLE SOURCE' });
      expect(medicine).toHaveValue(1);
      await user.clear(medicine);
      await user.type(medicine, '3');
      await user.click(dialog.getByRole('button', { name: 'Retirer Ciseaux du bon' }));
      expect(dialog.getByRole('button', { name: 'Sur le bon (1)' })).toHaveAttribute('aria-pressed', 'true');
      expect(dialog.getByRole('spinbutton')).toBe(medicine);
      expect(medicine).toHaveValue(3);
      await user.click(dialog.getByRole('button', { name: 'Émettre le PDF signé' }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(buildPharmacyPurchaseOrderPdf).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        lines: [expect.objectContaining({ designation: 'ARTICLE SOURCE', quantity: 3, unit: 'boîte' })],
      }));
      expect(recordPharmacyOrder).toHaveBeenCalledWith(client, 1, expect.any(String), orderContext.issued_on,
        [expect.objectContaining({ designation: 'ARTICLE SOURCE', quantity: 3 })]);
      expect(savePharmacyItem).not.toHaveBeenCalled();
    } finally {
      download.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('prioritizes medicines and equipment expiring within 30 days without ordering full stock automatically', async () => {
    const user = userEvent.setup();
    const items: PharmacyItem[] = [
      { ...orderContext.items[0], expires_on: '2026-12-11', expiry_precision: 'day' },
      { ...stockedEquipment, designation: 'Pansement', expires_on: '2026-12-10', expiry_precision: 'day' },
      { ...stockedMedicine, id: 3, designation: 'Médicament', expires_on: '2026-11-18', expiry_precision: 'day' },
    ];
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue({ ...orderContext, items });
    page(['armement']);
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
    const dialog = within(await screen.findByRole('dialog'));
    const [medicine, equipment, shortage] = dialog.getAllByRole('spinbutton');
    expect(medicine).toHaveAccessibleName('Quantité (boîte) pour Médicament');
    expect(equipment).toHaveAccessibleName('Quantité (pièce) pour Pansement');
    expect(medicine).toHaveValue(null);
    expect(equipment).toHaveValue(null);
    expect(dialog.getByText('Péremption proche · 18/11/2026')).toBeVisible();
    expect(dialog.getByText('Péremption proche · 10/12/2026')).toBeVisible();
    expect(dialog.queryByText('Péremption proche · 11/12/2026')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Sur le bon (1)' }));
    expect(dialog.getByRole('spinbutton')).toBe(shortage);
    expect(shortage).toHaveValue(1);
  });

  it('reveals a required quantity hidden by search and rejects fractional boxes before signing', async () => {
    const user = userEvent.setup();
    const unknown = { ...orderContext.items[0], stock_quantity: 4, package_size: null };
    vi.mocked(fetchPharmacyPurchaseOrderContext).mockResolvedValue({ ...orderContext, items: [unknown, stockedEquipment] });
    page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
    const dialog = within(await screen.findByRole('dialog'));
    const required = dialog.getByRole('spinbutton', { name: /ARTICLE SOURCE/ });
    const submit = dialog.getByRole('button', { name: 'Émettre le PDF signé' });
    await user.type(dialog.getByRole('searchbox'), 'ciseaux');
    await user.type(dialog.getByRole('spinbutton', { name: /Ciseaux/ }), '1');
    expect(required).not.toBeVisible();
    await user.click(submit);
    expect(required).toBeVisible();
    expect(required).toBeRequired();
    await user.type(required, '1.5');
    await user.click(submit);
    expect(required).toBeInvalid();
    expect(fetchPharmacyPurchaseOrderContext).toHaveBeenCalledTimes(1);
    expect(downloadPharmacyPurchaseOrderSignature).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing item with unknown packaging', { ...orderContext.items[0], stock_quantity: 4, package_size: null }, orderContext.items[0]],
    ['a fully stocked item', stockedMedicine, { ...stockedMedicine, stock_quantity: 11 }],
  ] as const)('rechecks stock before signing a manual quantity for %s', async (_label, original, changed) => {
    const user = userEvent.setup();
    vi.mocked(fetchPharmacyPurchaseOrderContext)
      .mockResolvedValueOnce({ ...orderContext, items: [original] })
      .mockResolvedValueOnce({ ...orderContext, items: [changed] });
    page(['direction']);
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Bon de commande PDF' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vérifier les quantités du bon' });
    expect(downloadPharmacyPurchaseOrderSignature).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Quantité (boîte) pour ARTICLE SOURCE' }), '2');
    await user.click(within(dialog).getByRole('button', { name: 'Émettre le PDF signé' }));
    expect(await screen.findByText(/La date ou l’inventaire a changé/)).toBeInTheDocument();
    expect(buildPharmacyPurchaseOrderPdf).not.toHaveBeenCalled();
    expect(downloadPharmacyPurchaseOrderSignature).not.toHaveBeenCalled();
  });
  it('filters the inventory from a metric, category and search', async () => {
    const user = userEvent.setup(); page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: /Périmés.*1/ }));
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE PÉRIMÉ' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'État des articles' }), 'all');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), '1. CARDIOLOGIE');
    await user.type(screen.getByRole('textbox', { name: 'Rechercher un article' }), 'SANS DATE');
    expect(screen.getByRole('button', { name: 'ARTICLE SANS DATE' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
  });
  it('downloads the whole selected dotation from the ribbon even when the table search hides it', async () => {
    const user = userEvent.setup();
    const vessel = { ...vessels[1], can_manage: false, medical_dotation: 'Dotation B' };
    const inventory = [{ ...articleB, vessel_id: vessel.id }, { ...expired, vessel_id: vessel.id, medical_dotation: 'Dotation B' }];
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([vessel]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: inventory, controls: [], categories: [] });
    const blob = new Blob(['xlsx']);
    const filename = 'inventaire-pharmacie-suroit.xlsx';
    vi.mocked(buildPharmacyWorkbook).mockResolvedValue({ blob, filename });
    const createObjectURL = vi.fn(() => 'blob:pharmacy-test');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      page(['marin'], '/modules/pharmacy?vessel=2');
      await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
      await user.type(screen.getByRole('textbox', { name: 'Rechercher un article' }), 'Aucun résultat');
      expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
      const ribbon = screen.getByRole('navigation', { name: 'Commandes de l’inventaire pharmacie' });
      await user.click(within(ribbon).getByRole('button', { name: 'Exporter Excel' }));
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      expect(buildPharmacyWorkbook).toHaveBeenCalledExactlyOnceWith(vessel, inventory, 'Dotation B', expect.any(String), expect.any(Array));
      expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
      expect(download.mock.contexts[0]).toHaveAttribute('download', filename);
      await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:pharmacy-test'), { timeout: 1500 });
    } finally {
      download.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('keeps a real Marin fixture read only even if a mocked vessel is incorrectly marked manageable', async () => {
    page(['marin']); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.getByText(/Consultation/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un article' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Déposer le document' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Supprimer / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gérer les catégories' })).not.toBeInTheDocument();
  });
  it('requires vessel authorization for a captain and respects the vessel deep link', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[1], can_manage: false }]);
    page(['capitaine'], '/modules/pharmacy?vessel=2');
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(fetchPharmacyRegister).toHaveBeenCalledWith(client, 2);
    expect(screen.getByRole('button', { name: 'SUROIT' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Ajouter un article' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Supprimer / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gérer les catégories' })).not.toBeInTheDocument();
  });
  it('orders the selectable vessels by length and defaults to the longest instead of BR71', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([
      { ...vessels[0], id: 71, name: 'BR 71', acronym: 'BR71' }, vessels[2], vessels[1], vessels[0],
    ]);
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    const choices = within(screen.getByRole('group', { name: 'Choisir un navire' })).getAllByRole('button');
    expect(choices.map((button) => button.getAttribute('aria-label'))).toEqual(['GOURY', 'SUROIT', 'HIRONDELLE DE LA MANCHE']);
    expect(screen.getByRole('button', { name: 'GOURY' })).toHaveAttribute('aria-pressed', 'true');
    expect(fetchPharmacyRegister).toHaveBeenLastCalledWith(client, 1);
  });
  it('falls back to the first selectable vessel when a deep link requests BR71', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([
      { ...vessels[0], id: 71, name: 'BR71', acronym: 'BR71' }, vessels[1], vessels[0],
    ]);
    page(['admin'], '/modules/pharmacy?vessel=71');
    await waitFor(() => expect(screen.getByRole('button', { name: 'GOURY' })).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(fetchPharmacyRegister).toHaveBeenLastCalledWith(client, 1));
    expect(screen.queryByRole('button', { name: 'BR71' })).not.toBeInTheDocument();
    expect(fetchPharmacyRegister).not.toHaveBeenCalledWith(client, 71);
  });
  it('clears the previous inventory and control when a new client only returns BR71', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item], controls: [control], categories: categoryFixtures });
    const { rerender } = page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await userEvent.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    expect(screen.getByText('Observation du fichier')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger le document' })).toBeInTheDocument();
    const nextClient = {} as SupabaseClient;
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], id: 71, name: 'BR71', acronym: 'BR71' }]);
    rerender(<MemoryRouter initialEntries={['/modules/pharmacy']}><PharmacyPage client={nextClient} roles={['admin']} /></MemoryRouter>);
    expect(await screen.findByText('Aucun navire accessible pour votre profil.')).toBeInTheDocument();
    // The empty-vessel message can render before the effect clears the previous control and details.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'BR71' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Télécharger le document' })).not.toBeInTheDocument();
      expect(screen.queryByText('Observation du fichier')).not.toBeInTheDocument();
    });
    expect(fetchPharmacyRegister).not.toHaveBeenCalledWith(nextClient, 71);
  });
  it('saves an article with the original revision and keeps failed edits open', async () => {
    const user = userEvent.setup();
    vi.mocked(savePharmacyItem).mockRejectedValueOnce(new Error('Cet article a été modifié depuis un autre appareil.'));
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Modifier ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier l’article' });
    await user.clear(within(dialog).getByLabelText('Quantité à bord'));
    await user.type(within(dialog).getByLabelText('Quantité à bord'), '30 × 300 mg');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Cet article a été modifié');
    expect(savePharmacyItem).toHaveBeenCalledWith(client, 1, expect.objectContaining({ quantity: '30 × 300 mg', expires_on: '2099-10-01' }), item);
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Article enregistré.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('clears an old expiry when a manager marks it unknown', async () => {
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Modifier ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Précision de la péremption'), 'unknown');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(savePharmacyItem).toHaveBeenCalledWith(client, 1, expect.objectContaining({ expires_on: null, expiry_precision: 'unknown' }), item));
  });
  it('uploads a control and its expiry, retaining the current control id for concurrency', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item], controls: [control], categories: categoryFixtures });
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Nouveau contrôle' }));
    const dialog = screen.getByRole('dialog');
    const file = new File(['pdf'], 'Controle-2026.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Document Contrôle Pharmacie'), file);
    await user.type(within(dialog).getByLabelText('Date du contrôle'), '2026-10-20');
    await user.type(within(dialog).getByLabelText('Date d’échéance'), '2027-10-20');
    expect((within(dialog).getByLabelText('Document Contrôle Pharmacie') as HTMLInputElement).files).toHaveLength(1);
    expect(within(dialog).getByLabelText('Date d’échéance')).toHaveValue('2027-10-20');
    // jsdom does not include the uploaded FileList in native required-file validation.
    // Native form submission is separately exercised in the real browser QA flow.
    fireEvent.submit(dialog);
    await waitFor(() => expect(uploadPharmacyControl).toHaveBeenCalledWith(client, vessels[0], file, '2027-10-20', '2026-10-20', 20));
    expect(await screen.findByText(/Contrôle pharmacie enregistré/)).toBeInTheDocument();
  });
  it('opens the expiry filter from a notification deep link without resetting it', async () => {
    page(['admin'], '/modules/pharmacy?vessel=1&filter=expiry');
    expect(await screen.findByRole('button', { name: 'ARTICLE PÉRIMÉ' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'État des articles' })).toHaveValue('expiry');
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
  });
  it('displays a document error and preserves the upload form for retry', async () => {
    const user = userEvent.setup();
    vi.mocked(uploadPharmacyControl).mockRejectedValue(new Error('Téléversement indisponible.'));
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Déposer le document' }));
    const dialog = screen.getByRole('dialog');
    await user.upload(within(dialog).getByLabelText('Document Contrôle Pharmacie'), new File(['x'], 'Controle.pdf', { type: 'application/pdf' }));
    await user.type(within(dialog).getByLabelText('Date d’échéance'), '2027-10-20');
    fireEvent.submit(dialog);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Téléversement indisponible.');
    expect(within(dialog).getByRole('button', { name: 'Enregistrer le contrôle' })).toBeEnabled();
  });
  it('does not display an earlier vessel response after switching vessel', async () => {
    let resolveFirst: (value: { items: PharmacyItem[]; controls: PharmacyControl[]; categories: PharmacyCategory[] }) => void = () => undefined;
    vi.mocked(fetchPharmacyRegister).mockImplementation((_db, id) => id === 1 ? new Promise((resolve) => { resolveFirst = resolve; }) : Promise.resolve({ items: [{ ...item, id: 40, vessel_id: 2, designation: 'ARTICLE SUROIT' }], controls: [], categories: [] }));
    const user = userEvent.setup(); page();
    await waitFor(() => expect(fetchPharmacyRegister).toHaveBeenCalledWith(client, 1));
    await user.click(screen.getByRole('button', { name: 'SUROIT' }));
    expect(await screen.findByRole('button', { name: 'ARTICLE SUROIT' })).toBeInTheDocument();
    resolveFirst({ items: [item], controls: [], categories: categoryFixtures });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'ARTICLE SUROIT' })).toBeInTheDocument();
  });
  it('reports download failures without hiding the register', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item], controls: [control], categories: categoryFixtures });
    vi.mocked(downloadPharmacyControl).mockRejectedValue(new Error('Document inaccessible.'));
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await userEvent.click(screen.getByRole('button', { name: 'Télécharger le document' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Document inaccessible.');
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
  });
  it('groups visible articles under their numbered categories in natural order', async () => {
    const user = userEvent.setup();
    const dermatology = { ...item, id: 10, category: '10. DERMATOLOGIE', designation: 'ARTICLE DERMATOLOGIE' };
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [dermatology, expired, missing, item], controls: [], categories: categoryFixtures });
    page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    const table = screen.getByRole('table');
    const headers = within(table).getAllByRole('rowheader').filter((header) => header.getAttribute('scope') === 'rowgroup');
    expect(headers).toHaveLength(3);
    expect(headers[0]).toHaveTextContent(/^1\. CARDIOLOGIE/);
    expect(headers[1]).toHaveTextContent(/^2\. SOINS/);
    expect(headers[2]).toHaveTextContent(/^10\. DERMATOLOGIE/);
    await user.type(screen.getByRole('textbox', { name: 'Rechercher un article' }), 'PÉRIMÉ');
    expect(within(table).getByRole('rowheader', { name: /^2\. SOINS/ })).toBeInTheDocument();
    expect(within(table).queryByRole('rowheader', { name: /^1\. CARDIOLOGIE/ })).not.toBeInTheDocument();
    expect(within(table).queryByRole('rowheader', { name: /^10\. DERMATOLOGIE/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE PÉRIMÉ' })).toBeInTheDocument();
  });
  it('shows independent expiry badges for every vessel without loading their inventory', async () => {
    page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    const goury = screen.getByRole('button', { name: 'GOURY' });
    const suroit = screen.getByRole('button', { name: 'SUROIT' });
    const hirondelle = screen.getByRole('button', { name: 'HIRONDELLE DE LA MANCHE' });
    expect(goury).toHaveAttribute('aria-pressed', 'true');
    expect(suroit).toHaveAttribute('aria-pressed', 'false');
    expect(hirondelle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('combobox', { name: 'Navire' })).not.toBeInTheDocument();
    expect(within(goury).getByRole('img', { name: '2 articles à échéance sous 30 jours' })).toBeInTheDocument();
    expect(within(goury).getByRole('img', { name: '1 article périmé' })).toBeInTheDocument();
    expect(within(suroit).getByRole('img', { name: '7 articles à échéance sous 30 jours' })).toBeInTheDocument();
    expect(within(suroit).queryByRole('img', { name: /périmé/ })).not.toBeInTheDocument();
    expect(within(hirondelle).getByRole('img', { name: '5 articles périmés' })).toBeInTheDocument();
    expect(within(hirondelle).queryByRole('img', { name: /échéance/ })).not.toBeInTheDocument();
    expect(fetchPharmacyVesselExpiryCounts).toHaveBeenCalledWith(client);
    expect(fetchPharmacyRegister).not.toHaveBeenCalledWith(client, 2);
    expect(fetchPharmacyRegister).not.toHaveBeenCalledWith(client, 3);
  });
  it('renders an article with no date alert and retains its stock alert in the stock filter', async () => {
    const lowStock = { ...item, id: 9, designation: 'ARTICLE À RENOUVELER', no_expiry: true, expires_on: null, stock_quantity: 6, required_stock_quantity: 9, stock_unit: 'comprimé', package_size: 3, strength: '300 mg' };
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item, lowStock], controls: [], categories: categoryFixtures });
    page(['capitaine'], '/modules/pharmacy?vessel=1&filter=low&item=9');
    const name = await screen.findByRole('button', { name: lowStock.designation });
    const row = within(name.closest('tr')!);
    expect(row.getByText('Sans date de péremption')).toBeInTheDocument();
    expect(row.queryByText('Date à vérifier')).not.toBeInTheDocument();
    expect(row.getByText('Stock insuffisant')).toBeInTheDocument();
    expect(row.getByRole('textbox', { name: `Quantité à bord de ${lowStock.designation}` })).toHaveValue('6');
    expect(row.getByText('comprimé')).toBeInTheDocument();
    expect(row.getByText('300 mg par unité')).toBeInTheDocument();
    expect(row.getByText('3 par boîte')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: item.designation })).not.toBeInTheDocument();
  });
  it('labels outside-dotation items and only puts dated expiry in attention', async () => {
    const extraItem = { ...item, id: 9, designation: 'ARTICLE HORS DOTATION', outside_dotation: true, quantity: '0', expires_on: null };
    const expiringExtra = { ...extraItem, id: 10, designation: 'ARTICLE HORS DOTATION PÉRIMÉ', expires_on: '2000-01-01' };
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [item, extraItem, expiringExtra], controls: [], categories: categoryFixtures });
    page(['marin'], '/modules/pharmacy?vessel=1&filter=outside_dotation&item=9');
    const name = await screen.findByRole('button', { name: extraItem.designation });
    const row = within(name.closest('tr')!);
    expect(row.getByText('(hors dotation obligatoire)').tagName).toBe('EM');
    expect(row.getByText('Hors dotation')).toBeInTheDocument();
    expect(row.queryByText('Stock insuffisant')).not.toBeInTheDocument();
    expect(row.queryByText('Date à vérifier')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: item.designation })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'État des articles' }), 'attention');
    expect(screen.queryByRole('button', { name: extraItem.designation })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: expiringExtra.designation })).toBeInTheDocument();
  });
  it('shows an unmet shared catalogue entry without inventing stock, and prefills a local article', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[1], medical_dotation: 'C Restreint' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [], controls: [], categories: [] });
    vi.mocked(fetchPharmacyDotationRequirements).mockResolvedValue([{
      dotation_key: 'dotation c restreinte', medical_section: 'equipment', designation: 'Sérum physiologique', designation_key: 'serum physiologique',
      required_quantity: '20', required_stock_quantity: 20, required_stock_unit: 'ampoule', required_strength: '5 mL', dotation_requirement_revision: 3,
    }]);
    page(['capitaine'], '/modules/pharmacy?vessel=2');
    const button = await screen.findByRole('button', { name: 'Modifier Sérum physiologique' });
    const row = within(button.closest('tr')!);
    expect(row.getByText('20 ampoules')).toBeInTheDocument();
    expect(row.getByText('Stock à renseigner')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Stock insuffisant.*0/ })).toBeInTheDocument();
    await userEvent.click(button);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByLabelText('Désignation')).toHaveValue('Sérum physiologique');
    expect(dialog.getByLabelText('Branche')).toHaveValue('equipment');
    expect(dialog.getByLabelText('Quantité à bord')).toHaveValue('');
    expect(dialog.getByLabelText('Quantité requise')).toHaveValue('20');
  });
  it('uses the shell alerts for expiry badges and manual refresh without a separate poll', async () => {
    const refresh = vi.fn();
    const context = { client, roles: ['capitaine'], previewMode: false, pharmacyAlerts: {
      data: [{ id: 'item-2', kind: 'item', item_id: 2, vessel_id: 2, days_until_expiry: -1 }],
      loading: false, error: '', refresh,
    } };
    render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}>
      <Route index element={<PharmacyPage />} />
    </Route></Routes></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'SUROIT' })).getByRole('img', { name: '1 article périmé' })).toBeInTheDocument();
    expect(fetchPharmacyVesselExpiryCounts).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    expect(refresh).toHaveBeenCalledOnce();
  });
  it('refreshes all vessel counts when reloading and saving the selected inventory', async () => {
    const user = userEvent.setup(); page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({ ...vesselExpiryCounts, 2: { due: 3, expired: 0 } });
    const initialCalls = vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await waitFor(() => expect(vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length).toBeGreaterThan(initialCalls));
    expect(await within(screen.getByRole('button', { name: 'SUROIT' })).findByRole('img', { name: '3 articles à échéance sous 30 jours' })).toBeInTheDocument();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('button', { name: 'Modifier ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog');
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({ ...vesselExpiryCounts, 3: { due: 0, expired: 4 } });
    const beforeSaveCalls = vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Article enregistré.');
    await waitFor(() => expect(vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length).toBeGreaterThan(beforeSaveCalls));
    expect(within(screen.getByRole('button', { name: 'HIRONDELLE DE LA MANCHE' })).getByRole('img', { name: '4 articles périmés' })).toBeInTheDocument();
  });
  it('treats an empty successful alarm result as zero for all accessible vessels', async () => {
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({});
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    for (const vessel of vessels) {
      const button = screen.getByRole('button', { name: vessel.name });
      expect(within(button).queryByRole('img', { name: /échéance|périmé/ })).not.toBeInTheDocument();
    }
    expect(screen.queryAllByText('Comptages indisponibles')).toHaveLength(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('refreshes stale vessel badges after focus and immediately after a pharmacy change', async () => {
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({ ...vesselExpiryCounts, 2: { due: 6, expired: 0 } });
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + PHARMACY_ALERT_FOCUS_MS);
    try { fireEvent(window, new Event('focus')); } finally { now.mockRestore(); }
    expect(await within(screen.getByRole('button', { name: 'SUROIT' })).findByRole('img', { name: '6 articles à échéance sous 30 jours' })).toBeInTheDocument();
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({ ...vesselExpiryCounts, 2: { due: 4, expired: 0 } });
    fireEvent(window, new Event('pharmacy:changed'));
    expect(await within(screen.getByRole('button', { name: 'SUROIT' })).findByRole('img', { name: '4 articles à échéance sous 30 jours' })).toBeInTheDocument();
  });
  it('shows a count failure separately from the inventory and retries with refresh', async () => {
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockRejectedValue(new Error('Comptages pharmacie indisponibles.'));
    const user = userEvent.setup(); page();
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Comptages pharmacie indisponibles.');
    expect(screen.getByRole('button', { name: 'ARTICLE PÉRIMÉ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualiser l’inventaire' })).toBeEnabled();
    expect(within(screen.getByRole('button', { name: 'SUROIT' })).queryByRole('img', { name: /échéance|périmé/ })).not.toBeInTheDocument();
    vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue(vesselExpiryCounts);
    await user.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    expect(await within(screen.getByRole('button', { name: 'SUROIT' })).findByRole('img', { name: '7 articles à échéance sous 30 jours' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
  });
  it.each(['admin', 'direction', 'armement', 'capitaine'] as const)('offers a removal action on every line for an authorized %s fixture', async (role) => {
    page([role]); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.getByRole('button', { name: 'Gérer les catégories' })).toBeEnabled();
    const actions = screen.getAllByRole('button', { name: /^Supprimer / });
    expect(actions).toHaveLength(3);
    for (const action of actions) expect(action).toBeEnabled();
  });
  it('names the article and vessel in the confirmation and cancels without writing', async () => {
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ARTICLE SOURCE' });
    expect(dialog).toHaveTextContent('ARTICLE SOURCE'); expect(dialog).toHaveTextContent('GOURY');
    expect(dialog).toHaveTextContent('L’article sera retiré de l’inventaire actif. Son historique sera conservé.');
    expect(savePharmacyItem).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it('removes the confirmed line, refreshes expiry counts and keeps its source available among retired articles', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item, expired, missing], controls: [], categories: categoryFixtures })
      .mockResolvedValue({ items: [item, { ...expired, active: false, revision: 3 }, missing], controls: [], categories: categoryFixtures });
    const changed = vi.fn(); window.addEventListener('pharmacy:changed', changed);
    try {
      const user = userEvent.setup(); page();
      await user.click(await screen.findByRole('button', { name: 'ARTICLE PÉRIMÉ' }));
      await user.click(screen.getByRole('button', { name: 'Supprimer ARTICLE PÉRIMÉ' }));
      const beforeCounts = vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length;
      vi.mocked(fetchPharmacyVesselExpiryCounts).mockResolvedValue({ ...vesselExpiryCounts, 1: { due: 2, expired: 0 } });
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
      expect(await screen.findByText(/ARTICLE PÉRIMÉ.*supprimé de l’inventaire de GOURY/)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'ARTICLE PÉRIMÉ' })).not.toBeInTheDocument();
      expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Périmés.*0/ })).toBeInTheDocument();
      expect(screen.getByText('2 articles actifs')).toBeInTheDocument();
      expect(changed).toHaveBeenCalledOnce();
      await waitFor(() => expect(vi.mocked(fetchPharmacyVesselExpiryCounts).mock.calls.length).toBeGreaterThan(beforeCounts));
      await waitFor(() => expect(within(screen.getByRole('button', { name: 'GOURY' })).queryByRole('img', { name: /périmé/ })).not.toBeInTheDocument());
      expect(savePharmacyItem).toHaveBeenCalledExactlyOnceWith(client, expired.vessel_id, {
        section: expired.section, category: expired.category, brand: expired.brand, designation: expired.designation,
        lot_number: expired.lot_number, quantity: expired.quantity, required_quantity: expired.required_quantity,
        expires_on: expired.expires_on, expiry_text: expired.expiry_text, expiry_precision: expired.expiry_precision,
        notes: expired.notes, active: false, medical_dotation: expired.medical_dotation, medical_section: expired.medical_section,
      }, expired);
      await user.click(screen.getByRole('checkbox', { name: 'Inclure les articles retirés' }));
      expect(screen.getByRole('button', { name: 'Supprimer ARTICLE PÉRIMÉ' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'ARTICLE PÉRIMÉ' }));
      expect(screen.getByText(/Inventaire Pharmacie - GOURY.xlsx/)).toBeInTheDocument();
      expect(screen.getByText(/DOTATION MEDICALE · ligne 4/)).toBeInTheDocument();
    } finally { window.removeEventListener('pharmacy:changed', changed); }
  });
  it('keeps the removal confirmation and original revision when another device changed the article', async () => {
    vi.mocked(savePharmacyItem).mockRejectedValueOnce(new Error('Cet article a été modifié depuis un autre appareil. Actualisez l’inventaire.'));
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Cet article a été modifié depuis un autre appareil.');
    expect(within(dialog).getByRole('button', { name: 'Supprimer' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(savePharmacyItem).toHaveBeenCalledExactlyOnceWith(client, 1, expect.objectContaining({ active: false }), expect.objectContaining({ id: item.id, revision: item.revision }));
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(1);
  });
  it('prevents duplicate removals and closing the dialog while the guarded RPC is pending', async () => {
    let finish: (id: number) => void = () => undefined;
    vi.mocked(savePharmacyItem).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item], controls: [], categories: categoryFixtures })
      .mockResolvedValue({ items: [{ ...item, active: false }], controls: [], categories: categoryFixtures });
    page(); fireEvent.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Supprimer' });
    fireEvent.click(confirm); fireEvent.click(confirm);
    expect(savePharmacyItem).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute('aria-busy', 'true');
    expect(within(dialog).getByRole('button', { name: 'Suppression…' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Fermer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'SUROIT' })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => { finish(item.id); });
    expect(await screen.findByText(/ARTICLE SOURCE.*supprimé de l’inventaire de GOURY/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('retains confirmed removal when refreshing the register fails instead of inviting a second deletion', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item, expired], controls: [], categories: categoryFixtures })
      .mockRejectedValueOnce(new Error('Connexion de lecture indisponible.'));
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByText(/L’actualisation est indisponible/)).toHaveTextContent('L’historique est conservé.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(screen.getByText('1 articles actifs')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Inclure les articles retirés' }));
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer ARTICLE SOURCE' })).toBeDisabled();
    expect(savePharmacyItem).toHaveBeenCalledTimes(1);
  });
  it('disables removal for an already retired article while retaining its details and edit action', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [{ ...item, active: false }, expired], controls: [], categories: categoryFixtures });
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE PÉRIMÉ' });
    expect(screen.queryByRole('button', { name: 'Supprimer ARTICLE SOURCE' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Inclure les articles retirés' }));
    const remove = screen.getByRole('button', { name: 'Supprimer ARTICLE SOURCE' });
    expect(remove).toBeDisabled(); expect(remove).toHaveAttribute('title', 'Article déjà retiré');
    expect(screen.getByRole('button', { name: 'Modifier ARTICLE SOURCE' })).toBeEnabled();
    await user.click(remove);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it('discards the confirmation when changing vessel and targets only the newly selected vessel', async () => {
    const suroitItem = { ...item, id: 40, vessel_id: 2, designation: 'ARTICLE SUROIT', revision: 7 };
    vi.mocked(fetchPharmacyRegister).mockImplementation(async (_db, id) => ({ items: id === 1 ? [item] : [suroitItem], controls: [], categories: categoryFixtures }));
    const user = userEvent.setup(); page(['capitaine']);
    await user.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    await user.click(screen.getByRole('button', { name: 'SUROIT' }));
    expect(await screen.findByRole('button', { name: 'ARTICLE SUROIT' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Supprimer ARTICLE SUROIT' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ARTICLE SUROIT' });
    expect(dialog).toHaveTextContent('SUROIT');
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(savePharmacyItem).toHaveBeenCalledExactlyOnceWith(client, 2, expect.objectContaining({ designation: 'ARTICLE SUROIT', active: false }), suroitItem);
  });
  it('does not apply a stale confirmation to a newly refreshed item revision', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item], controls: [], categories: categoryFixtures })
      .mockResolvedValue({ items: [{ ...item, revision: 3, quantity: '12' }], controls: [], categories: categoryFixtures });
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Supprimer ARTICLE SOURCE' }));
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Quantité à bord de ARTICLE SOURCE' })).toHaveValue('12'));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer ARTICLE SOURCE' });
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Cet article a été modifié.');
    expect(savePharmacyItem).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
  });
  it('keeps a newly created empty category and its item-form suggestion when the follow-up refresh fails', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item, expired, missing], controls: [], categories: categoryFixtures })
      .mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Gérer les catégories' }));
    const dialog = screen.getByRole('dialog', { name: 'Gérer les catégories' });
    await user.selectOptions(within(dialog).getByLabelText('Branche du catalogue'), 'medicines');
    await user.type(within(dialog).getByLabelText('Nouvelle catégorie'), '  3. TROUSSE VIDE  ');
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter' }));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('L’actualisation est indisponible');
    const row = within(dialog).getByRole('button', { name: 'Renommer 3. TROUSSE VIDE' }).closest('li')!;
    expect(row).toHaveTextContent('0 article');
    expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, '3. TROUSSE VIDE', undefined, '', 'medicines');
    expect(within(dialog).getByLabelText('Nouvelle catégorie')).toHaveValue('');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Ajouter' })).toBeEnabled());
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toContainElement(screen.getByRole('option', { name: '3. TROUSSE VIDE' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    const form = screen.getByRole('dialog', { name: 'Ajouter un article' });
    await user.selectOptions(within(form).getByLabelText('Branche'), 'medicines');
    expect([...form.querySelectorAll('datalist option')].map((option) => option.getAttribute('value'))).toContain('3. TROUSSE VIDE');
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it('follows a renamed category in the active filter and selected article, including retired source rows', async () => {
    vi.mocked(savePharmacyCategory).mockResolvedValue(categoryFixtures[0].id);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item, { ...missing, active: false }, expired], controls: [], categories: categoryFixtures })
      .mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), '1. CARDIOLOGIE');
    await user.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    const dialog = screen.getByRole('dialog', { name: 'Gérer les catégories' });
    await user.click(within(dialog).getByRole('button', { name: 'Renommer 1. CARDIOLOGIE' }));
    const input = within(dialog).getByLabelText('Nouveau nom de 1. CARDIOLOGIE');
    await user.clear(input); await user.type(input, '3. URGENCES');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer 1. CARDIOLOGIE' }));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Catégorie « 3. URGENCES » renommée');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Renommer 3. URGENCES' })).toBeEnabled());
    expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, '3. URGENCES', categoryFixtures[0], '', 'unclassified');
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('3. URGENCES');
    expect(screen.queryByRole('option', { name: '1. CARDIOLOGIE' })).not.toBeInTheDocument();
    const details = screen.getByRole('complementary', { name: 'Contrôle et détails du navire' });
    expect(within(details).getByText('3. URGENCES')).toBeInTheDocument();
    expect(within(details).getByText(/Inventaire Pharmacie - GOURY.xlsx/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Inclure les articles retirés' }));
    expect(screen.getByRole('button', { name: 'ARTICLE SANS DATE' })).toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it('deletes only the category and clears its filter while preserving every active and retired article', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item, { ...missing, active: false }, expired], controls: [], categories: categoryFixtures })
      .mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const changed = vi.fn(); window.addEventListener('pharmacy:changed', changed);
    try {
      const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
      await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), '1. CARDIOLOGIE');
      await user.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
      await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
      await user.click(screen.getByRole('button', { name: 'Supprimer 1. CARDIOLOGIE' }));
      const confirmation = screen.getByRole('dialog', { name: 'Supprimer la catégorie 1. CARDIOLOGIE' });
      expect(confirmation).toHaveTextContent('2 articles, y compris les articles retirés');
      await user.click(within(confirmation).getByRole('button', { name: 'Supprimer' }));
      const dialog = await screen.findByRole('dialog', { name: 'Gérer les catégories' });
      expect(within(dialog).getByRole('status')).toHaveTextContent('Les articles et leur historique sont conservés.');
      expect(within(dialog).queryByRole('button', { name: 'Renommer 1. CARDIOLOGIE' })).not.toBeInTheDocument();
      expect(deletePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, categoryFixtures[0]);
      expect(changed).toHaveBeenCalledOnce();
      await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
      expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('');
      expect(screen.queryByRole('option', { name: '1. CARDIOLOGIE' })).not.toBeInTheDocument();
      expect(screen.getByRole('rowheader', { name: /Sans catégorie/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'ARTICLE PÉRIMÉ' })).toBeInTheDocument();
      expect(screen.getByText('2 articles actifs')).toBeInTheDocument();
      await user.click(screen.getByRole('checkbox', { name: 'Inclure les articles retirés' }));
      expect(screen.getByRole('button', { name: 'ARTICLE SANS DATE' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Supprimer ARTICLE SANS DATE' })).toBeDisabled();
      expect(savePharmacyItem).not.toHaveBeenCalled();
    } finally { window.removeEventListener('pharmacy:changed', changed); }
  });
  it('rejects a category rename whose captured revision changed during a refresh', async () => {
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [item], controls: [], categories: categoryFixtures })
      .mockResolvedValue({ items: [item], controls: [], categories: [{ ...categoryFixtures[0], revision: 3 }, categoryFixtures[1]] });
    const user = userEvent.setup(); page();
    await user.click(await screen.findByRole('button', { name: 'Gérer les catégories' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Renommer 1. CARDIOLOGIE' }));
    const name = within(dialog).getByLabelText('Nouveau nom de 1. CARDIOLOGIE');
    await user.clear(name); await user.type(name, 'Autre nom');
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Enregistrer 1. CARDIOLOGIE' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer 1. CARDIOLOGIE' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Cette catégorie a été modifiée.');
    expect(name).toHaveValue('Autre nom'); expect(savePharmacyCategory).not.toHaveBeenCalled();
  });
  it('does not apply an old pending category result after changing client and vessel', async () => {
    let finish: (id: number) => void = () => undefined;
    vi.mocked(savePharmacyCategory).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { rerender } = page();
    const manage = await screen.findByRole('button', { name: 'Gérer les catégories' });
    await waitFor(() => expect(manage).toBeEnabled());
    fireEvent.click(manage);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Branche du catalogue'), { target: { value: 'medicines' } });
    fireEvent.change(within(dialog).getByLabelText('Nouvelle catégorie'), { target: { value: 'Ancienne opération' } });
    const add = within(dialog).getByRole('button', { name: 'Ajouter' });
    fireEvent.click(add); fireEvent.click(add);
    expect(savePharmacyCategory).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'SUROIT' })).toBeDisabled();
    const nextClient = {} as SupabaseClient;
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[1] }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [{ ...item, vessel_id: 2, designation: 'ARTICLE SUROIT' }], controls: [], categories: [{ ...categoryFixtures[0], vessel_id: 2, name: 'CATÉGORIE SUROIT' }] });
    rerender(<MemoryRouter><PharmacyPage client={nextClient} roles={['capitaine']} /></MemoryRouter>);
    await screen.findByRole('button', { name: 'ARTICLE SUROIT' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => { finish(120); });
    expect(screen.getByRole('button', { name: 'SUROIT' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('option', { name: 'Ancienne opération' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ancienne opération.*ajoutée/)).not.toBeInTheDocument();
    expect(fetchPharmacyRegister).toHaveBeenLastCalledWith(nextClient, 2);
    fireEvent.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    expect(screen.getByRole('button', { name: 'Renommer CATÉGORIE SUROIT' })).toBeInTheDocument();
  });
  it('uses the assigned type as the first rank and cascades category choices without guessing from source sections', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [articleB, { ...articleB, id: 11, section: 'Matériel source B', designation: 'ARTICLE MATÉRIEL B' }, articleC], categories: [parentB, parentC, { ...parentC, id: 202, name: 'CATÉGORIE C VIDE' }], controls: [] });
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    const types = screen.getByRole('combobox', { name: 'Type de dotation médicale' });
    expect(types).toHaveValue('dotation b');
    expect(within(types).getByRole('option', { name: 'Dotation B · actuelle' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ARTICLE HISTORIQUE C' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'CATÉGORIE C VIDE' })).not.toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(table.querySelector('.pharmacy-dotation-row')).toHaveTextContent('Dotation B');
    expect(within(table).getAllByRole('rowheader', { name: /^1\. CARDIOLOGIE/ })).toHaveLength(1);
    expect(table.querySelector('.pharmacy-category-row')).toHaveTextContent('2 articles');
    expect(table.querySelector('.pharmacy-category-row')).not.toHaveTextContent('Médicaments source B');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), parentB.name);
    await user.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    expect(within(screen.getByRole('complementary')).queryByText('Médicaments source B')).not.toBeInTheDocument();
    await user.selectOptions(types, 'dotation c');
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('');
    expect(screen.getByRole('option', { name: 'CATÉGORIE C VIDE' })).toBeInTheDocument();
    expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE HISTORIQUE C' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un article' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ajouter un article' })).toHaveAttribute('title', expect.stringContaining('Dotation B'));
    await user.click(screen.getByRole('button', { name: 'Modifier ARTICLE HISTORIQUE C' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Type de dotation médicale')).toHaveValue('Dotation C');
  });
  it('keeps a newly assigned empty type selected and creates its own category rather than showing the old catalogue', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation C' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [articleB], categories: [parentB], controls: [] }).mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gérer les catégories' })).toBeEnabled());
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: parentB.name })).not.toBeInTheDocument();
    expect(screen.getAllByText('Aucun article ne correspond aux filtres dans cette branche.')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('GOURY · Dotation C');
    expect(dialog).toHaveTextContent('Aucune catégorie dans cette dotation.');
    await user.selectOptions(within(dialog).getByLabelText('Branche du catalogue'), 'medicines');
    await user.type(within(dialog).getByLabelText('Nouvelle catégorie'), parentB.name);
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter' }));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('L’actualisation est indisponible');
    expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, parentB.name, undefined, 'Dotation C', 'medicines');
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    await user.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Type de dotation médicale')).toHaveValue('Dotation C');
    await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('Branche'), 'medicines');
    expect([...screen.getByRole('dialog').querySelectorAll('datalist option')].map((option) => option.getAttribute('value'))).toEqual([parentB.name]);
  });
  it.each(['rename', 'delete'] as const)('isolates a category %s from the identically named category and article in another type', async (operation) => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(savePharmacyCategory).mockResolvedValue(parentB.id);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [articleB, articleC], categories: [parentB, parentC], controls: [] }).mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), parentB.name);
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    if (operation === 'rename') {
      await user.click(screen.getByRole('button', { name: `Renommer ${parentB.name}` }));
      const input = screen.getByLabelText(`Nouveau nom de ${parentB.name}`);
      await user.clear(input); await user.type(input, 'URGENCES B');
      await user.click(screen.getByRole('button', { name: `Enregistrer ${parentB.name}` }));
      expect(await screen.findByRole('button', { name: 'Renommer URGENCES B' })).toBeInTheDocument();
      expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, 'URGENCES B', parentB, 'Dotation B', 'unclassified');
    } else {
      await user.click(screen.getByRole('button', { name: `Supprimer ${parentB.name}` }));
      const confirm = screen.getByRole('dialog');
      expect(confirm).toHaveTextContent('1 article, y compris les articles retirés');
      await user.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
      expect(await screen.findByRole('dialog', { name: 'Gérer les catégories' })).toBeInTheDocument();
      expect(deletePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, parentB);
    }
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Fermer' }).at(-1)!).toBeEnabled());
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue(operation === 'rename' ? 'URGENCES B' : '');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type de dotation médicale' }), 'dotation c');
    expect(screen.getByRole('option', { name: parentC.name })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'URGENCES B' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE HISTORIQUE C' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    expect(screen.getByRole('button', { name: `Renommer ${parentC.name}` })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('1 article');
  });
  it('closes the captured category context and ignores its pending result after selecting another type', async () => {
    let finish: (id: number) => void = () => undefined;
    vi.mocked(savePharmacyCategory).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [articleB, articleC], categories: [parentB, parentC], controls: [] });
    page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    const manage = screen.getByRole('button', { name: 'Gérer les catégories' });
    await waitFor(() => expect(manage).toBeEnabled());
    fireEvent.click(manage);
    const dialog = await screen.findByRole('dialog', { name: 'Gérer les catégories' });
    fireEvent.change(within(dialog).getByLabelText('Branche du catalogue'), { target: { value: 'medicines' } });
    fireEvent.change(within(dialog).getByLabelText('Nouvelle catégorie'), { target: { value: 'NOUVELLE B' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }));
    expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, 'NOUVELLE B', undefined, 'Dotation B', 'medicines');
    fireEvent.change(screen.getByRole('combobox', { name: 'Type de dotation médicale' }), { target: { value: 'dotation c' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => { finish(300); });
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(screen.queryByRole('option', { name: 'NOUVELLE B' })).not.toBeInTheDocument();
    expect(screen.queryByText(/NOUVELLE B.*ajoutée/)).not.toBeInTheDocument();
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'ARTICLE HISTORIQUE C' })).toBeInTheDocument();
  });
  it('resets type and category to the newly selected vessel assignment', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }, { ...vessels[1], medical_dotation: 'Dotation C' }]);
    vi.mocked(fetchPharmacyRegister).mockImplementation(async (_db, id) => id === 1
      ? { items: [articleB, articleC], categories: [parentB, parentC], controls: [] }
      : { items: [{ ...articleC, vessel_id: 2, designation: 'ARTICLE SUROIT C' }], categories: [{ ...parentC, vessel_id: 2 }], controls: [] });
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), parentB.name);
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    fireEvent.click(screen.getByRole('button', { name: 'SUROIT' }));
    await screen.findByRole('button', { name: 'ARTICLE SUROIT C' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('');
    expect(screen.queryByRole('option', { name: 'Dotation B · historique' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un article' })).toBeEnabled();
  });
  it('opens an alert article in its historical type and lets a manual type choice remain after refreshing the unchanged assignment', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation C' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [{ ...articleB, expires_on: '2000-10-01' }, articleC], categories: [parentB, parentC], controls: [] });
    const user = userEvent.setup(); page(['capitaine'], '/modules/pharmacy?vessel=1&filter=expiry&item=1');
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation b');
    expect(screen.getByRole('combobox', { name: 'État des articles' })).toHaveValue('expiry');
    expect(screen.getByText('Détail de l’article')).toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).getByText('Dotation B')).toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).queryByText('Section d’origine')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type de dotation médicale' }), 'dotation c');
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser l’inventaire' })).toBeEnabled());
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(2);
    expect(fetchPharmacyVessels).toHaveBeenCalledTimes(2);
  });
  it('handles a new alert item on the same vessel and ignores an inaccessible item id', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation C' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [{ ...articleB, expires_on: '2000-10-01' }, { ...articleC, expires_on: '2001-10-01' }], categories: [parentB, parentC], controls: [] });
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/modules/pharmacy?vessel=1&filter=expiry&item=1']}><PharmacyPage client={client} roles={['capitaine']} /><Link to="/modules/pharmacy?vessel=1&filter=expiry&item=21">Alerte suivante</Link><Link to="/modules/pharmacy?vessel=1&filter=expiry&item=999">Alerte inaccessible</Link></MemoryRouter>);
    await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.click(screen.getByRole('link', { name: 'Alerte suivante' }));
    await screen.findByRole('button', { name: 'ARTICLE HISTORIQUE C' });
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(within(screen.getByRole('complementary')).getByText('ARTICLE HISTORIQUE C')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Alerte inaccessible' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser l’inventaire' })).toBeEnabled());
    expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(3);
  });
  it('refreshes the vessel assignment from Fleet and preserves the previous catalogue under its historical type', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValueOnce([{ ...vessels[0], medical_dotation: 'Dotation B' }]).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation C' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [articleB], categories: [parentB], controls: [] });
    const user = userEvent.setup(); page(['capitaine']); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), parentB.name);
    await user.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    await user.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c'));
    expect(screen.getByRole('combobox', { name: 'Type de dotation médicale' })).toHaveValue('dotation c');
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('');
    expect(screen.queryByRole('option', { name: parentB.name })).not.toBeInTheDocument();
    expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(2);
    expect(fetchPharmacyVessels).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Ajouter un article' })).toBeEnabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type de dotation médicale' }), 'dotation b');
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: parentB.name })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ARTICLE SOURCE' }));
    expect(screen.getByText(/DOTATION MEDICALE · ligne 4/)).toBeInTheDocument();
  });
  it('updates a captain permission change discovered by manual refresh before exposing further mutations', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValueOnce([vessels[0]]).mockResolvedValue([{ ...vessels[0], can_manage: false }]);
    const user = userEvent.setup(); page(['capitaine']); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.getByRole('button', { name: 'Gérer les catégories' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Actualiser l’inventaire' }));
    await screen.findByText(/Consultation/);
    expect(screen.queryByRole('button', { name: 'Gérer les catégories' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier ARTICLE SOURCE' })).not.toBeInTheDocument();
    expect(fetchPharmacyRegister).toHaveBeenCalledTimes(2);
  });
  it('shows the two medical branches, keeps legacy rows unclassified, and cascades branch before category', async () => {
    const medicine = { ...articleB, medical_section: 'medicines' as const };
    const equipment = { ...articleB, id: 31, designation: 'ARTICLE MATÉRIEL', medical_section: 'equipment' as const };
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [medicine, equipment], categories: [{ ...parentB, medical_section: 'medicines' }, { ...parentB, id: 301, medical_section: 'equipment' }], controls: [] });
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    expect(screen.getByRole('combobox', { name: 'Branche' })).toHaveValue('all');
    expect([...screen.getByRole('table').querySelectorAll('.pharmacy-branch-row')].map((row) => row.textContent)).toEqual(['Médicaments', 'Matériel médical et objets de pansement']);
    expect(screen.queryByRole('option', { name: 'À classer' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('rowheader', { name: /^1\. CARDIOLOGIE/ })).toHaveLength(2);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'equipment');
    expect(screen.getByRole('button', { name: 'ARTICLE MATÉRIEL' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ARTICLE SOURCE' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Catégorie' }), parentB.name);
    await user.click(screen.getByRole('button', { name: 'ARTICLE MATÉRIEL' }));
    expect(within(screen.getByRole('complementary')).getByText('Matériel médical et objets de pansement')).toBeInTheDocument();
    expect(within(screen.getByRole('complementary')).queryByText('Médicaments source B')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'medicines');
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('');
    expect(screen.queryByText('Détail de l’article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ARTICLE SOURCE' })).toBeInTheDocument();
  });
  it('exposes shared empty categories without importing another vessel stock and prefills the chosen article branch', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValue({ items: [], categories: [{ ...parentB, medical_section: 'equipment' }], controls: [] });
    const user = userEvent.setup(); page(); await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un article' })).toBeEnabled());
    expect(screen.getAllByText('Aucun article ne correspond aux filtres dans cette branche.')).toHaveLength(1);
    expect(screen.getByText('Aucun article enregistré sur ce navire.')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /^1\. CARDIOLOGIE/ })).toHaveTextContent('0 article');
    expect(screen.getByRole('option', { name: parentB.name })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'medicines');
    expect(screen.queryByRole('option', { name: parentB.name })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'equipment');
    await user.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    const form = screen.getByRole('dialog');
    expect(within(form).getByLabelText('Branche')).toHaveValue('equipment');
    expect([...form.querySelectorAll('datalist option')].map((option) => option.getAttribute('value'))).toEqual([parentB.name]);
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it.each(['rename', 'delete'] as const)('keeps an identically named equipment category unchanged after a medicine category %s', async (operation) => {
    const category = { ...parentB, medical_section: 'medicines' as const };
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(savePharmacyCategory).mockResolvedValue(category.id);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [{ ...articleB, medical_section: 'medicines' }, { ...articleB, id: 31, designation: 'ARTICLE MATÉRIEL', medical_section: 'equipment', quantity: '8', category_id: 301 }], categories: [category, { ...parentB, id: 301, medical_section: 'equipment' }], controls: [] }).mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'medicines');
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('communes aux navires de la société');
    if (operation === 'rename') {
      await user.click(screen.getByRole('button', { name: `Renommer ${category.name}` }));
      const name = screen.getByLabelText(`Nouveau nom de ${category.name}`); await user.clear(name); await user.type(name, 'SOINS MÉDICAMENTS');
      await user.click(screen.getByRole('button', { name: `Enregistrer ${category.name}` }));
      expect(await screen.findByRole('button', { name: 'Renommer SOINS MÉDICAMENTS' })).toBeInTheDocument();
      expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, 'SOINS MÉDICAMENTS', category, 'Dotation B', 'medicines');
    } else {
      await user.click(screen.getByRole('button', { name: `Supprimer ${category.name}` }));
      const confirm = screen.getByRole('dialog');
      expect(confirm).toHaveTextContent('1 article, y compris les articles retirés, sur GOURY');
      expect(confirm).toHaveTextContent('Sur tous les navires de la société partageant cette dotation et cette branche');
      await user.click(within(confirm).getByRole('button', { name: 'Supprimer' }));
      await screen.findByRole('dialog', { name: 'Gérer les catégories' });
    }
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fermer' }).at(-1)!).toBeEnabled());
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'equipment');
    expect(screen.getByRole('button', { name: 'ARTICLE MATÉRIEL' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Quantité à bord de ARTICLE MATÉRIEL' })).toHaveValue('8');
    expect(screen.getByRole('rowheader', { name: /^1\. CARDIOLOGIE/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'SOINS MÉDICAMENTS' })).not.toBeInTheDocument();
  });
  it('reads a common catalogue change on another vessel while keeping that vessel own stock and source', async () => {
    let sharedName = parentB.name;
    vi.mocked(fetchPharmacyVessels).mockResolvedValue(vessels.slice(0, 2).map((vessel) => ({ ...vessel, medical_dotation: 'Dotation B' })));
    vi.mocked(fetchPharmacyRegister).mockImplementation(async (_db, vesselId) => ({ items: [{ ...articleB, id: vesselId, vessel_id: vesselId, designation: vesselId === 1 ? 'ARTICLE GOURY' : 'ARTICLE SUROIT', quantity: vesselId === 1 ? '4' : '12', category: sharedName, medical_section: 'medicines', category_id: parentB.id, source_file: `${vesselId}.xlsx` }], categories: [{ ...parentB, vessel_id: vesselId, name: sharedName, medical_section: 'medicines' }], controls: [] }));
    vi.mocked(savePharmacyCategory).mockImplementation(async (_db, _vessel, name) => { sharedName = name; return parentB.id; });
    const user = userEvent.setup(); page(['capitaine']); await screen.findByRole('button', { name: 'ARTICLE GOURY' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'medicines');
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    await user.click(screen.getByRole('button', { name: `Renommer ${parentB.name}` }));
    const name = screen.getByLabelText(`Nouveau nom de ${parentB.name}`); await user.clear(name); await user.type(name, 'CATÉGORIE COMMUNE');
    await user.click(screen.getByRole('button', { name: `Enregistrer ${parentB.name}` }));
    await screen.findByRole('button', { name: 'Renommer CATÉGORIE COMMUNE' });
    await waitFor(() => expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fermer' }).at(-1)!).toBeEnabled());
    await user.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.getByRole('textbox', { name: 'Quantité à bord de ARTICLE GOURY' })).toHaveValue('4');
    await user.click(screen.getByRole('button', { name: 'SUROIT' }));
    await screen.findByRole('button', { name: 'ARTICLE SUROIT' });
    expect(screen.getByRole('rowheader', { name: /^CATÉGORIE COMMUNE/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Quantité à bord de ARTICLE SUROIT' })).toHaveValue('12');
    expect(screen.queryByRole('button', { name: 'ARTICLE GOURY' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ARTICLE SUROIT' }));
    expect(screen.getByText(/^2\.xlsx/)).toBeInTheDocument();
    expect(savePharmacyItem).not.toHaveBeenCalled();
  });
  it('allows choosing another creation branch inside a dialog opened from a precise inventory branch filter', async () => {
    vi.mocked(fetchPharmacyVessels).mockResolvedValue([{ ...vessels[0], medical_dotation: 'Dotation B' }]);
    vi.mocked(fetchPharmacyRegister).mockResolvedValueOnce({ items: [{ ...articleB, medical_section: 'medicines' }], categories: [{ ...parentB, medical_section: 'medicines' }], controls: [] }).mockRejectedValueOnce(new Error('Lecture indisponible.'));
    const user = userEvent.setup(); page(); await screen.findByRole('button', { name: 'ARTICLE SOURCE' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'medicines');
    await user.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Branche du catalogue')).toHaveValue('medicines');
    await user.selectOptions(within(dialog).getByLabelText('Branche du catalogue'), 'equipment');
    await user.type(within(dialog).getByLabelText('Nouvelle catégorie'), 'MATÉRIEL COMMUN');
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter' }));
    expect(await within(dialog).findByRole('button', { name: 'Renommer MATÉRIEL COMMUN' })).toBeInTheDocument();
    expect(savePharmacyCategory).toHaveBeenCalledExactlyOnceWith(client, 1, 'MATÉRIEL COMMUN', undefined, 'Dotation B', 'equipment');
    await waitFor(() => expect(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!).toBeEnabled());
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.getByRole('combobox', { name: 'Branche' })).toHaveValue('medicines');
    expect(screen.queryByRole('option', { name: 'MATÉRIEL COMMUN' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Branche' }), 'equipment');
    expect(screen.getByRole('rowheader', { name: /^MATÉRIEL COMMUN/ })).toHaveTextContent('0 article');
  });
});
