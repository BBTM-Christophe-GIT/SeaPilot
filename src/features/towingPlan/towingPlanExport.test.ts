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

function twoTugs() {
  const { displayed, fresh, plan } = fixture();
  const second = structuredClone(displayed);
  second.vessel = { ...displayed.vessel, id: 9, name: 'LE ROZEL', acronym: 'RZL' };
  second.latestInspection = { ...displayed.latestInspection!, id: 31, vessel_id: 9,
    vessel_snapshot: second.vessel, storage_path: 'test/report-rzl.pdf' };
  second.items = second.items.map(item => ({
    ...item, vessel_id: 9, id: item.id + 10, reference: 'R' + item.id,
    certificates: item.certificates.slice(0, 1).map(file => ({
      ...file, id: 'rzl', item_id: item.id + 10, storage_path: 'test/rzl.png', file_name: 'rzl.png',
    })),
  }));
  const freshSecond = structuredClone(second);
  vi.mocked(fetchTowingPlanVessels).mockResolvedValue([displayed.vessel, second.vessel]);
  vi.mocked(fetchTowingPlanInventory).mockImplementation(async (_, vessel) => vessel.id === 9 ? freshSecond : fresh);
  plan.secondTug = { kind: 'fleet', id: 9, name: 'LE ROZEL', lengthM: 21, beamM: 7, side: 'port', offset: 0 };
  plan.extraLines = [[marker('wire')]];
  plan.secondTrain = [
    { ...marker('bridle'), items: [equipmentSnapshot(second.items[1])] },
    { ...marker('shackle'), junction: 'shackle', items: [equipmentSnapshot(second.items[0])] },
    marker('winch'),
  ];
  return { displayed, second, freshSecond, plan };
}

describe('exportTowingPlan', () => {
  beforeEach(() => vi.resetAllMocks());

  it('identifies each increased load and its own justification before export, including old plans', () => {
    const { plan, displayed } = fixture();
    displayed.items[0].mbl_tonnes = 10;
    displayed.items[1].mbl_tonnes = 9;
    plan.markers[0].items = displayed.items.map(equipmentSnapshot);
    plan.markers[0].items[0].adjustment = { breaking: '12 tf', breakingReason: 'Certificat 204' };
    plan.markers[0].items[1].adjustment = { breaking: '11 tf' };
    const warnings = towingPlanWarnings(plan, displayed, {});
    expect(warnings).toContain('Repère 1 (A17) — CRM du registre 10 tf · CRM retenue 12 tf. Justification de la hausse · Certificat 204');
    expect(warnings).toContain('Repère 1 (A18) — CRM du registre 9 tf · CRM retenue 11 tf. Hausse à justifier');
    expect(warnings.join(' ')).not.toContain('matériel modifié');
  });

  it('joint les deux registres et leurs propres certificats par repère puis un seul document APAVE', async () => {
    const { displayed, second, plan } = twoTugs();
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const apave = await pdf.save();
    vi.mocked(loadTowingAssets).mockImplementation(async (_, id) => id === 8 ? { apave } : {});
    vi.mocked(downloadLiftingReport).mockResolvedValue(new Blob([new Uint8Array(apave)]));
    const warnings = towingPlanWarnings(plan, displayed, { apave }, second).join(' ');
    expect(warnings).toContain('Repère 8 (R18) — certificat non fourni');
    expect(warnings).toContain('Ligne 1 — plaque triangulaire');
    expect(warnings).not.toContain('Ligne 3 — plaque triangulaire');
    const result = await exportTowingPlan(client, plan, displayed, { apave }, 'zip', second);
    expect(fetchTowingPlanInventory).toHaveBeenCalledWith(client, second.vessel);
    expect(downloadLiftingReport).toHaveBeenCalledWith(client, 'test/report-rzl.pdf');
    expect(vi.mocked(downloadLiftingCertificate).mock.calls.map(([, certificate]) => certificate.id)).toEqual(['a', 'b', 'rzl']);
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual([
      '01 - Plan de remorquage.pdf', '02 - Repère 1 - A17 - Manilles - SUROIT - premier.pdf',
      '03 - Repère 1 - A17 - Manilles - SUROIT - second.pdf', '04 - Repère 9 - R17 - Manilles - LE ROZEL - rzl.pdf',
      '05 - Inventaire - Registre des Accessoires de Levage - SUROIT.pdf', '06 - Registre des Accessoires de Levage - SUROIT - LEV-26.pdf',
      '07 - Inventaire - Registre des Accessoires de Levage - LE ROZEL.pdf', '08 - Registre des Accessoires de Levage - LE ROZEL - LEV-31.pdf',
      '09 - APAVE.pdf',
    ]);
  });

  it.each([{ length_m: 60 }, { mbl_tonnes: 123.45 }])('refuse une valeur du registre modifiée après aperçu (%o)', async patch => {
    const { displayed, fresh, plan } = fixture();
    Object.assign(fresh.items[0], patch);
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow(/matériel modifié/);
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
  });

  it.each([{ bridle_mbl_tonnes: 8 }, { bridle_mbl_angle_deg: 45 }, { bridle_mbl_tonnes: null }])(
    'bloque l’export lorsque la valeur fabricant de jonction a changé sur le deuxième remorqueur (%o)', async patch => {
      const { displayed, second, freshSecond, plan } = twoTugs();
      const rating = { bridle_mbl_tonnes: 12, bridle_mbl_angle_deg: 60 };
      Object.assign(second.items[0], rating);
      plan.secondTrain![1].items = [equipmentSnapshot(second.items[0])];
      Object.assign(freshSecond.items[0], rating, patch);
      await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf', second)).rejects.toThrow(/Repère 9 .*deux brins modifiées/);
      expect(downloadLiftingCertificate).not.toHaveBeenCalled();
    });

  it('refuse un registre secondaire manquant, celui du premier navire ou un équipement pris sur le mauvais navire', async () => {
    const { displayed, second, plan } = twoTugs();
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf')).rejects.toThrow('registre du deuxième');
    await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf', displayed)).rejects.toThrow('registre du deuxième');
    plan.secondTrain![1].items = [equipmentSnapshot(displayed.items[0])];
    await expect(exportTowingPlan(client, plan, displayed, {}, 'zip', second)).rejects.toThrow('Repère 9 (A17)');
    expect(fetchTowingPlanInventory).not.toHaveBeenCalled();
    expect(downloadLiftingCertificate).not.toHaveBeenCalled();
  });

  it.each(['affectation', 'certificat', 'rapport', 'navire', 'société', 'accès'])(
    'contrôle les deux inventaires avant tout téléchargement en cas de changement du second (%s)', async change => {
      const { displayed, second, freshSecond, plan } = twoTugs();
      if (change === 'affectation') freshSecond.items[0].assignment_version = 4;
      if (change === 'certificat') freshSecond.items[0].certificates[0].storage_path = 'test/other.png';
      if (change === 'rapport') freshSecond.latestInspection!.revision = 2;
      if (change === 'navire') freshSecond.latestInspection!.vessel_id = 8;
      if (change === 'société') freshSecond.vessel.company_id = 20;
      if (change === 'accès') vi.mocked(fetchTowingPlanVessels).mockResolvedValue([displayed.vessel]);
      await expect(exportTowingPlan(client, plan, displayed, {}, 'pdf', second)).rejects.toThrow(/Rechargez|disponible/);
      expect(downloadLiftingCertificate).not.toHaveBeenCalled();
      expect(downloadLiftingReport).not.toHaveBeenCalled();
      expect(loadTowingAssets).not.toHaveBeenCalled();
    },
  );

  it('ne reprend aucun inventaire pour un remorqueur générique et rejette tout emprunt au premier', async () => {
    const { displayed, second, plan } = twoTugs();
    plan.secondTug = { kind: 'generic', name: 'Portuaire', lengthM: 22, beamM: 7, side: 'port', offset: 0 };
    plan.secondTrain = [{ ...marker('wire'), items: [equipmentSnapshot(displayed.items[0])] }, marker('winch')];
    await expect(exportTowingPlan(client, plan, displayed, {}, 'zip', second)).rejects.toThrow(/générique/);
    plan.secondTrain[0].items = [];
    vi.mocked(fetchTowingPlanInventory).mockResolvedValue({ ...displayed, latestInspection: null });
    displayed.latestInspection = null;
    const { blob } = await exportTowingPlan(client, plan, displayed, {}, 'zip', second);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(fetchTowingPlanInventory).toHaveBeenCalledExactlyOnceWith(client, displayed.vessel);
    expect(Object.keys(zip.files).join(' ')).not.toMatch(/LE ROZEL|Repère 8/);
    expect(downloadLiftingReport).not.toHaveBeenCalled();
  });

  it('n’annexe pas le registre du remorqueur de flotte lorsque son train est désactivé', async () => {
    const { displayed, second, plan } = twoTugs();
    delete plan.secondTrain;
    const pdf = await PDFDocument.create();
    pdf.addPage();
    vi.mocked(downloadLiftingReport).mockResolvedValue(new Blob([new Uint8Array(await pdf.save())]));
    const { blob } = await exportTowingPlan(client, plan, displayed, {}, 'zip', second);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(fetchTowingPlanInventory).toHaveBeenCalledExactlyOnceWith(client, displayed.vessel);
    expect(downloadLiftingReport).toHaveBeenCalledExactlyOnceWith(client, 'test/report.pdf');
    expect(Object.keys(zip.files).join(' ')).not.toMatch(/LE ROZEL|LEV-31/);
  });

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
      '03 - Repère 1 - A17 - Manilles - second.pdf',
      '04 - Inventaire - Registre des Accessoires de Levage.pdf', '05 - Registre des Accessoires de Levage - LEV-26.pdf',
      '06 - APAVE.pdf',
    ]);
    expect(await zip.file(names[5])?.async('uint8array')).toEqual(apave);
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
    expect((await PDFDocument.load(await result.blob.arrayBuffer())).getPageCount()).toBe(3);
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
