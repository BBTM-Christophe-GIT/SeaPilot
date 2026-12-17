import { expect, it, vi } from 'vitest';
import * as generator from './towedSchematic';
import {
  downloadTowedDrawing, fetchTowedDrawings, prepareTowedDrawing, saveTowedDrawing, saveTowedDrawings, validateTowedDrawing,
} from './projectTowedDrawings';

const drawing = { id: 42, name: 'Ponton', path: '42/1d2b3c4d-1234-41ab-8123-55f999119999.png' };
const profilePath = '42/7d2b3c4d-1234-41ab-8123-55f999119999.png';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

it('lists the vessel company’s drawings and requests the exact immutable revision', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: [drawing], error: null }).mockResolvedValueOnce({ data: png, error: null });
  const client = { rpc } as never;
  expect(await fetchTowedDrawings(client, 17)).toEqual([drawing]);
  expect(rpc).toHaveBeenCalledWith('projects_towed_drawing_sources', { p_company_id: 17 });
  const bytes = await downloadTowedDrawing(client, drawing);
  expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: drawing.path });
  expect(btoa(String.fromCharCode(...bytes))).toEqual(png);
  expect(await prepareTowedDrawing(new File([bytes], 'image.png', { type: 'image/png' }))).toEqual(png);
});

it('generates only missing views and never conceals a failed file read', async () => {
  const automatic = { v: 1 as const, length: 30, breadth: 10, draft: .7, bow: true, spud: null };
  const pair = { ...drawing, lengthOverallM: 30, path: '', automatic };
  const rpc = vi.fn().mockResolvedValueOnce({ data: [pair, { ...pair, profilePath }] })
    .mockResolvedValueOnce({ error: { code: '42501' } });
  const client = { rpc } as never;
  const render = vi.spyOn(generator, 'schematicPng').mockResolvedValue(new Uint8Array([5]));
  try {
    const [generated, mixed] = await fetchTowedDrawings(client);
    await downloadTowedDrawing(client, generated, 'profile');
    await downloadTowedDrawing(client, mixed);
    expect(render.mock.calls).toEqual([[automatic, 'profile'], [automatic, 'plan']]);
    expect(rpc).toHaveBeenCalledTimes(1);
    await expect(downloadTowedDrawing(client, mixed, 'profile')).rejects.toThrow('indisponible');
    expect(rpc).toHaveBeenLastCalledWith('projects_read_towed_drawing', { p_path: profilePath });
    await expect(downloadTowedDrawing(client, { ...mixed, path: drawing.path })).rejects.toThrow('référence');
    await expect(downloadTowedDrawing(client, { ...pair, lengthOverallM: 31 })).rejects.toThrow('référence');
    expect(render).toHaveBeenCalledTimes(2);
  } finally {
    render.mockRestore();
  }
});

it('loads the profile-only asset and keeps its recorded length with the revision', async () => {
  const profile = { ...drawing, path: '', profilePath, lengthOverallM: 44.6 };
  const rpc = vi.fn().mockResolvedValueOnce({ data: [profile] }).mockResolvedValueOnce({ data: png });
  const client = { rpc } as never;
  expect(await fetchTowedDrawings(client, 17)).toEqual([profile]);
  await expect(downloadTowedDrawing(client, profile)).rejects.toThrow('indisponible');
  await expect(downloadTowedDrawing(client, { ...profile, id: 41 }, 'profile')).rejects.toThrow('référence');
  await downloadTowedDrawing(client, profile, 'profile');
  expect(rpc).toHaveBeenLastCalledWith('projects_read_towed_drawing', { p_path: profilePath });
  expect(rpc).toHaveBeenCalledTimes(2);
});

it('saves a pair atomically, retaining the unchanged view when replacing its counterpart', async () => {
  const both = { ...drawing, profilePath };
  const rpc = vi.fn().mockResolvedValue({ data: { path: drawing.path, profilePath } });
  const client = { rpc } as never;
  expect(await saveTowedDrawings(client, 42, 'Ponton', { plan: png, profile: png })).toEqual(both);
  expect(rpc).toHaveBeenLastCalledWith('projects_save_towed_drawings', { p_asset_id: 42, p_plan: png, p_profile: png });
  expect(await saveTowedDrawing(client, 42, 'Ponton', png, 'profile')).toEqual(both);
  expect(rpc).toHaveBeenLastCalledWith('projects_save_towed_drawings', { p_asset_id: 42, p_plan: null, p_profile: png });
  await expect(saveTowedDrawings(client, 42, 'Ponton', {})).rejects.toThrow('Sélectionnez');
  expect(rpc).toHaveBeenCalledTimes(2);
  rpc.mockResolvedValueOnce({ data: { path: drawing.path } });
  await expect(saveTowedDrawings(client, 42, 'Ponton', { profile: png })).rejects.toThrow('enregistrer');
});

it('refuses mismatched assets and inaccessible or invalid files', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: null, error: { code: '42501' } }).mockResolvedValueOnce({ data: btoa('invalid'), error: null });
  const client = { rpc } as never;
  await expect(downloadTowedDrawing(client, { ...drawing, id: 3 })).rejects.toThrow('référence');
  expect(rpc).not.toHaveBeenCalled();
  await expect(fetchTowedDrawings(client, 17)).rejects.toThrow('charger');
  await expect(downloadTowedDrawing(client, drawing)).rejects.toThrow('valide');
  await expect(prepareTowedDrawing(new File(['garbage'], 'bad.png', { type: 'image/png' }))).rejects.toThrow('valide');
  expect(() => validateTowedDrawing(new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }))).toThrow('PNG');
  expect(() => validateTowedDrawing(new File([new Uint8Array(5242881)], 'big.png', { type: 'image/png' }))).toThrow('5 Mo');
});
