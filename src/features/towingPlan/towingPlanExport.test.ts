import type { SupabaseClient } from '@supabase/supabase-js';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTowingAssets } from './towingPlanAssets';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { equipmentSnapshot, marker, newTowingPlan } from './towingPlanModel';
import { downloadTowedDrawing } from '../projects/projectTowedDrawings';
import { fetchVesselGear } from '../fleet/vesselGear';
import {
  downloadLiftingCertificate, downloadLiftingReport, fetchTowingPlanInventory, fetchTowingPlanVessels,
  type LiftingCertificate, type TowingPlanInventory, type TowingPlanItem,
} from './towingPlanQueries';

vi.mock('./towingPlanAssets', () => ({ loadTowingAssets: vi.fn() }));
vi.mock('../projects/projectTowedDrawings', () => ({ downloadTowedDrawing: vi.fn() }));
vi.mock('../fleet/vesselGear', () => ({ fetchVesselGear: vi.fn() }));
vi.mock('./towingPlanQueries', () => ({
  fetchTowingPlanVessels: vi.fn(), fetchTowingPlanInventory: vi.fn(),
  downloadLiftingCertificate: vi.fn(), downloadLiftingReport: vi.fn(),
}));

const client = {} as SupabaseClient;
const pixel = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));

function fixture() {
  const vessel = { id: 8, company_id: 7, name: 'Suroît', acronym: 'SUR', registration_number: '', call_sign: '', registration_port: '' };
  const cert: LiftingCertificate = {
    id: 'a', storage_path: 'test/a.png', file_name: 'premier.png', item_id: 17, service_version: 2,
    created_at: '2026-07-14', file_size: pixel.length, mime_type: 'image/png',
  };
  const item: TowingPlanItem = {
    id: 17, company_id: 7, vessel_id: 8, kind: 'lifting', reference: 'A17', service_version: 2, assignment_version: 3,
    description: 'Exemple A', active: true, material_type: 'Manilles', serial_number: '001', swl_tonnes: 1.5,
    notes: '', location: '', source_label: '', updated_at: '2026-07-14', latestEntry: null, certificates: [
      cert, { ...cert, id: 'b', storage_path: 'test/b.png', file_name: 'second.png' }, { ...cert, id: 'old', service_version: 1 },
    ],
  };
  const displayed: TowingPlanInventory = {
    vessel, entries: [], items: [item, { ...item, id: 18, reference: 'A18', description: 'Exemple B', certificates: [] }],
    latestInspection: {
      id: 26, company_id: 7, vessel_id: 8, kind: 'lifting', inspection_year: 2026, status: 'published',
      issued_on: '2026-07-01', expires_on: '2027-07-01', revision: 1, inspector_name: 'Test',
      vessel_snapshot: vessel, certificate_id: null, storage_path: 'test/report.pdf', published_at: '2026-07-01', notes: '',
    },
  };
  const fresh = structuredClone(displayed);
  vi.mocked(fetchTowingPlanVessels).mockResolvedValue([vessel]);
  vi.mocked(fetchTowingPlanInventory).mockResolvedValue(fresh);
  vi.mocked(loadTowingAssets).mockResolvedValue({});
  vi.mocked(downloadLiftingCertificate).mockResolvedValue(new Blob([pixel]));
  const plan = newTowingPlan('SUROIT');
  plan.markers[0].items = displayed.items.map(equipmentSnapshot);
  return { displayed, fresh, plan };
}

describe('exportTowingPlan', () => {
  beforeEach(() => vi.resetAllMocks());

  it('numérote aussi les certificats des autres lignes et contrôle le dessin du remorqué', async () => {
    const { plan, displayed, fresh } = fixture();
    displayed.latestInspection = fresh.latestInspection = null;
    plan.extraLines = [[{ ...marker('dyneema'), items: plan.markers[0].items }]];
    plan.markers[0].items = [];
    plan.target = { kind: 'towed', id: 21, name: 'Ponton', x: 45, y: 134, rotation: 90, path: '21/11111111-2222-3333-4444-555555555555.png' };
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel.slice());
    const result = await exportTowingPlan(client, plan, displayed, { targetImage: pixel }, 'zip');
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(Object.keys(zip.files)).toContain('02 - Repère 7 - A17 - Manilles - premier.pdf');
    expect(downloadTowedDrawing).toHaveBeenCalledWith(client, plan.target);
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('remorqué');
  });

  it('exporte un profil seul et refuse tout changement de son contenu après prévisualisation', async () => {
    const { plan, displayed, fresh } = fixture();
    displayed.latestInspection = fresh.latestInspection = null;
    plan.target = { kind: 'towed', id: 21, name: 'Ponton', x: 45, y: 134, rotation: 0, path: '',
      profilePath: '21/11111111-2222-3333-4444-555555555555.png' };
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel.slice());
    const result = await exportTowingPlan(client, plan, displayed, { targetProfileImage: pixel }, 'zip');
    expect(result.blob.size).toBeGreaterThan(0);
    expect(downloadTowedDrawing).toHaveBeenCalledTimes(1);
    expect(downloadTowedDrawing).toHaveBeenCalledWith(client, plan.target, 'profile');
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel.slice(1));
    await expect(exportTowingPlan(client, plan, displayed, { targetProfileImage: pixel }, 'pdf')).rejects.toThrow('profil a changé');
  });

  it('interrompt l’export si la CMU d’un treuil a changé', async () => {
    const { plan, displayed } = fixture();
    const winch = { id: 'winch1', name: 'Treuil 1', details: '', swl: '5 t' };
    plan.gear = [{ ...winch, x: 25, y: 50, profileX: 25, profileY: 50 }];
    vi.mocked(fetchVesselGear).mockResolvedValue({ gear: [{ ...winch, swl: '4 t' }], profilePath: undefined, planPath: undefined });
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('Treuil 1 a changé');
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
  });

  it('reports an expired register and an overdue selected item separately', () => {
    const { displayed, plan } = fixture();
    displayed.latestInspection!.expires_on = '2020-03-19';
    displayed.items[0].inspection_due_on = '2020-02-02';
    const warnings = towingPlanWarnings(plan, displayed, {}).join(' ');
    expect(warnings).toContain('Registre LEV-26 échu le 19/03/2020');
    expect(warnings).toContain('Repère 1 (A17) — échéance de contrôle dépassée le 02/02/2020');
  });

  it('exports numbered PDFs from current private sources, both items of a bridle and every current certificate', async () => {
    const { plan, displayed } = fixture();
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const apave = await pdf.save();
    vi.mocked(loadTowingAssets).mockResolvedValue({ apave: apave.slice(), drawing: pixel.slice() });
    vi.mocked(downloadLiftingReport).mockResolvedValue(new Blob([new Uint8Array(apave)]));
    const result = await exportTowingPlan(client, plan, displayed, { apave, drawing: pixel, logo: pixel }, 'zip');
    expect(fetchTowingPlanInventory).toHaveBeenCalledWith(client, displayed.vessel);
    expect(loadTowingAssets).toHaveBeenCalledWith(client, displayed.vessel.id);
    expect(vi.mocked(downloadLiftingCertificate).mock.calls.map(([, certificate]) => certificate.id)).toEqual(['a', 'b']);
    expect(downloadLiftingReport).toHaveBeenCalledWith(client, 'test/report.pdf');
    expect(result.fileName).toContain('SUROIT - Plan de remorquage type');
    expect(result.fileName).toMatch(/V01 - Préversion\.zip$/);
    expect(result.blob.type).toBe('application/zip');
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const names = Object.keys(zip.files);
    expect(names).toEqual([
      '01 - Plan de remorquage.pdf', '02 - Repère 1 - A17 - Manilles - premier.pdf',
      '03 - Repère 1 - A17 - Manilles - second.pdf', '04 - Repère 1 - A18 - Manilles - Certificat absent.pdf',
      '05 - Inventaire - Registre des Accessoires de Levage.pdf', '06 - Registre des Accessoires de Levage - LEV-26.pdf',
      '07 - APAVE.pdf',
    ]);
    expect(await zip.file(names[6])?.async('uint8array')).toEqual(apave);
  });

  it('allows a preview missing attachments, flags empty markers except the fixed winch, and adds no fictitious certificate', async () => {
    const { displayed, fresh, plan } = fixture();
    displayed.latestInspection = fresh.latestInspection = null;
    displayed.items[0].certificates = fresh.items[0].certificates = [];
    const warnings = towingPlanWarnings(plan, displayed, {}).join(' ');
    expect(warnings).toContain('Repères 2, 3, 4, 5 —');
    expect(warnings).toContain('A18');
    expect(warnings).toContain('Vue de pont absente des pièces partagées de SUROIT.');
    expect(warnings).toContain('Document APAVE absent des pièces partagées.');
    expect(warnings).toContain('inventaire');
    const result = await exportTowingPlan(client, plan, displayed, { demo: true }, 'pdf');
    expect(loadTowingAssets).toHaveBeenCalledWith(client, displayed.vessel.id);
    expect(result.blob.type).toBe('application/pdf');
    expect((await PDFDocument.load(await result.blob.arrayBuffer())).getPageCount()).toBe(5);
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
    expect(downloadLiftingReport).not.toHaveBeenCalled();
  });

  it.each(['drawing', 'apave'] as const)('rejects a changed, added or removed shared %s before downloading certificates', async key => {
    const { plan, displayed } = fixture();
    const previous = Uint8Array.of(1, 2, 3);
    const preview = { [key]: previous };
    vi.mocked(loadTowingAssets)
      .mockResolvedValueOnce({ [key]: Uint8Array.of(1, 2, 4) })
      .mockResolvedValueOnce({ [key]: previous.slice(0, 2) })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(preview);
    await expect(exportTowingPlan(client, plan, displayed, preview, 'pdf')).rejects.toThrow('depuis l’aperçu');
    await expect(exportTowingPlan(client, plan, displayed, preview, 'zip')).rejects.toThrow('depuis l’aperçu');
    await expect(exportTowingPlan(client, plan, displayed, preview, 'zip')).rejects.toThrow('depuis l’aperçu');
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('depuis l’aperçu');
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
    expect(downloadLiftingReport).not.toHaveBeenCalled();
  });

  it('aborts on lost shared access even when the preview had no reference files', async () => {
    const { plan, displayed } = fixture();
    const denied = new Error('Accès aux documents de ce remorqueur refusé.');
    vi.mocked(loadTowingAssets).mockRejectedValue(denied);
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toBe(denied);
    await expect(exportTowingPlan(client, plan, displayed, { drawing: pixel }, 'zip')).rejects.toBe(denied);
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
  });

  it.each([{ active: false }, { assignment_version: 4 }, { service_version: 3 }, { vessel_id: 9 }, { reference: 'X' }, { swl_tonnes: 10 }, { mbl_tonnes: 30 }])(
    'rejects stale equipment %o before downloading anything', async change => {
      const { displayed, fresh, plan } = fixture();
      Object.assign(fresh.items[0], change);
      expect(towingPlanWarnings(plan, fresh, {})[0]).toContain('matériel modifié');
      await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('Repère 1 (A17)');
      expect(downloadLiftingCertificate).not.toHaveBeenCalled();
    },
  );

  it('refuses a new or removed certificate, changed register or lost vessel access', async () => {
    for (const change of ['new', 'removed', 'report', 'access']) {
      const { displayed, fresh, plan } = fixture();
      if (change === 'new') fresh.items[1].certificates.push({ ...fresh.items[0].certificates[0], id: 'c', item_id: 18 });
      if (change === 'removed') fresh.items[0].certificates.shift();
      if (change === 'report') fresh.latestInspection!.storage_path = 'test/other.pdf';
      if (change === 'access') vi.mocked(fetchTowingPlanVessels).mockResolvedValue([]);
      await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('Rechargez le plan');
      expect(downloadLiftingCertificate).not.toHaveBeenCalled();
    }
  });

  it('stops the entire export when a known attachment is inaccessible or truncated', async () => {
    const { displayed, plan } = fixture();
    vi.mocked(downloadLiftingCertificate).mockRejectedValueOnce(new Error('Forbidden')).mockResolvedValueOnce(new Blob(['x']));
    vi.mocked(downloadLiftingReport).mockRejectedValueOnce(new Error('Not found'));
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('premier.png');
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('premier.png');
    await expect(exportTowingPlan(client, plan, displayed, {}, 'zip')).rejects.toThrow('Rapport LEV-26');
  });
});
