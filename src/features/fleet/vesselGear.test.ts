import { expect, it, vi } from 'vitest';
import { previewSupabaseClient } from '../preview/previewSupabaseClient';
import { fetchTowedDrawings, downloadTowedDrawing, saveTowedDrawing } from '../projects/projectTowedDrawings';
import {
  downloadVesselGearPdf, downloadVesselLoadChart, downloadVesselProfile, emptyVesselGearForm, fetchVesselGear, fetchVesselGearForm,
  saveVesselGearForm, type VesselGearForm,
} from './vesselGear';

const id = 'a41344a2-a9f1-4ae3-9059-f48864852c0a';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';
const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
const initial: VesselGearForm = {
  ...emptyVesselGearForm(), davit: 'Tribord',
  entries: [{ id, kind: 'crane', brand: 'A', model: 'B', swlTonnes: 2.15 }],
};

it('retains the revision, returns the davit and reads protected files of the same vessel', async () => {
  const saved = { ...initial, revision: 1, profilePath: '12/' + id + '.png', loadChartPath: '12/' + id + '.pdf' };
  const rpc = vi.fn()
    .mockResolvedValueOnce({ data: saved })
    .mockResolvedValueOnce({ data: saved })
    .mockResolvedValueOnce({ data: png })
    .mockResolvedValueOnce({ data: btoa('%PDF-1.6 test') });
  const client = { rpc } as never;
  expect(await saveVesselGearForm(client, 12, initial, {
    loadChart: new File(['%PDF-1.6 test'], 'chart.pdf', { type: 'application/pdf' }),
    profile: new File([bytes], 'image.png', { type: 'image/png' }),
  })).toEqual(saved);
  expect(rpc).toHaveBeenCalledWith('save_vessel_gear', {
    p_vessel_id: 12, p_form: initial, p_files: { loadChart: btoa('%PDF-1.6 test'), profile: png },
  });
  expect((await fetchVesselGear(client, 12)).gear).toEqual([
    { id, name: 'Grue', details: 'A · B', swl: '2,15 t' },
    { id: 'davit', name: 'Bossoir', details: 'Tribord', swl: '' },
  ]);
  expect(await downloadVesselProfile(client, 12, saved.profilePath)).toEqual(bytes);
  expect((await downloadVesselLoadChart(client, 12, saved.loadChartPath)).type).toBe('application/pdf');
});

it('blocks invalid and cross-vessel data, handles concurrent edits and does not infer a CMU', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ error: { code: 'PT409' } })
    .mockResolvedValueOnce({ data: { ...initial, entries: [{ ...initial.entries[0], swlTonnes: null }] } });
  const client = { rpc } as never;
  await expect(downloadVesselProfile(client, 15, '13/' + id + '.png')).rejects.toThrow('invalide');
  await expect(saveVesselGearForm(client, 15, { ...initial, entries: [...initial.entries, ...initial.entries] })).rejects.toThrow('Vérifiez');
  await expect(saveVesselGearForm(client, 15, initial, {
    loadChart: new File([bytes], 'image.pdf', { type: 'application/pdf' }),
  })).rejects.toThrow('PDF');
  expect(rpc).not.toHaveBeenCalled();
  await expect(saveVesselGearForm(client, 15, initial)).rejects.toThrow('modifiée');
  expect((await fetchVesselGear(client, 15)).gear[0].swl).toBe('');
});

it('rejects foreign manual paths, stale equipment and malformed manuals before saving', async () => {
  const rpc = vi.fn();
  const client = { rpc } as never;
  const foreign = '15/' + id + '.pdf';
  const invalid = new File([bytes], 'manuel.pdf', { type: 'application/pdf' });
  await expect(saveVesselGearForm(client, 1, { ...initial, davitManualPath: foreign })).rejects.toThrow('invalides');
  await expect(saveVesselGearForm(client, 1, { ...initial, entries: [{ ...initial.entries[0], manualPath: foreign }] })).rejects.toThrow('Vérifiez');
  await expect(saveVesselGearForm(client, 1, initial, { manuals: { removed: invalid } })).rejects.toThrow('appareil');
  await expect(saveVesselGearForm(client, 1, initial, { manuals: { [id]: invalid } })).rejects.toThrow('PDF');
  await expect(downloadVesselGearPdf(client, 1, foreign)).rejects.toThrow('invalide');
  expect(rpc).not.toHaveBeenCalled();
});

it('keeps demo vessel and catalog uploads in the fixture, independent of production access', async () => {
  const client = previewSupabaseClient;
  expect(await fetchVesselGearForm(client, 1)).toEqual(emptyVesselGearForm());
  const pdf = (name: string) => new File(['%PDF-1.6 ' + name], name + '.pdf', { type: 'application/pdf' });
  const saved = await saveVesselGearForm(client, 1, initial, {
    loadChart: pdf('test'), manuals: { davit: pdf('bossoir'), [id]: pdf('grue') },
  });
  expect(await fetchVesselGearForm(client, 1)).toEqual(saved);
  expect(new Set([saved.loadChartPath, saved.entries[0].manualPath, saved.davitManualPath]).size).toBe(3);
  expect((await downloadVesselGearPdf(client, 1, saved.entries[0].manualPath!)).size).toBe(pdf('grue').size);
  expect((await downloadVesselGearPdf(client, 1, saved.davitManualPath!)).size).toBe(pdf('bossoir').size);
  expect((await downloadVesselLoadChart(client, 1, saved.loadChartPath!)).type).toBe('application/pdf');
  await expect(saveVesselGearForm(client, 1, initial)).rejects.toThrow('modifiée');
  const drawing = await saveTowedDrawing(client, 9351, 'DENVER', png);
  expect(await fetchTowedDrawings(client)).toContainEqual(expect.objectContaining(drawing));
  expect(await downloadTowedDrawing(client, drawing)).toEqual(bytes);
});
