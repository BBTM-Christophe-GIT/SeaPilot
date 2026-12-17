import { expect, it, vi } from 'vitest';
import { downloadTowedDrawing, fetchTowedDrawings, prepareTowedDrawing, validateTowedDrawing } from './projectTowedDrawings';

const drawing = { id: 42, name: 'Ponton', path: '42/1d2b3c4d-1234-41ab-8123-55f999119999.png' };
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

it('lists the vessel company’s drawings and requests the exact immutable revision', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: [drawing], error: null }).mockResolvedValueOnce({ data: png, error: null });
  const client = { rpc } as never;
  expect(await fetchTowedDrawings(client, 17)).toEqual([drawing]);
  expect(rpc).toHaveBeenCalledWith('projects_towed_drawings', { p_company_id: 17 });
  const bytes = await downloadTowedDrawing(client, drawing);
  expect(rpc).toHaveBeenCalledWith('projects_read_towed_drawing', { p_path: drawing.path });
  expect(btoa(String.fromCharCode(...bytes))).toEqual(png);
  expect(await prepareTowedDrawing(new File([bytes], 'image.png', { type: 'image/png' }))).toEqual(png);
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
