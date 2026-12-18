import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TowingLayoutPaper } from './TowingLayoutPaper';
import { newTowingPlan } from './towingPlanModel';

const { makeTowingDrawing, getDocument } = vi.hoisted(() => ({ makeTowingDrawing: vi.fn(), getDocument: vi.fn() }));
vi.mock('./towingPlanDrawing', () => ({ makeTowingDrawing }));
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument }));

const plan = newTowingPlan('LE ROZEL');
const assets = {
  drawing: new Uint8Array([1]), logo: new Uint8Array([2]), targetImage: new Uint8Array([3]),
  profileImage: new Uint8Array([4]), targetProfileImage: new Uint8Array([5]),
  secondDrawing: new Uint8Array([7]), secondProfileImage: new Uint8Array([8]),
  catalog: { revision: 1, designs: { line: { label: 'Aussière' } } },
};

function mockPaper(rendered = Promise.resolve()) {
  const data = new Uint8Array([6]);
  makeTowingDrawing.mockResolvedValueOnce(data);
  const destroy = vi.fn().mockResolvedValue(undefined);
  const cancel = vi.fn();
  const getViewport = vi.fn().mockReturnValue({ width: 3360, height: 2376 });
  const paint = vi.fn(({ canvas }: { canvas: HTMLCanvasElement }) => ({ canvas, promise: rendered, cancel }));
  const getPage = vi.fn().mockResolvedValue({ getViewport, render: paint });
  getDocument.mockReturnValueOnce({ promise: Promise.resolve({ getPage }), destroy });
  return { data, getPage, paint, getViewport, destroy, cancel };
}

function spyCanvas() {
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  return drawImage;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('recadre le PDF exporté dans les coordonnées des poignées et regroupe les déplacements rapides', async () => {
  const draw = spyCanvas();
  const pdf = mockPaper();
  const { rerender } = render(<TowingLayoutPaper plan={plan} assets={assets}/>);
  const moved = { ...plan, title: 'Après déplacement' };
  rerender(<TowingLayoutPaper plan={moved} assets={assets}/>);
  const canvas = screen.getByRole('img');
  expect(canvas).toHaveAttribute('aria-busy', 'true');
  await waitFor(() => expect(canvas).toHaveAttribute('aria-busy', 'false'));
  expect(makeTowingDrawing).toHaveBeenCalledTimes(1);
  expect(makeTowingDrawing).toHaveBeenCalledWith(moved, assets.drawing, assets.logo, assets.targetImage,
    assets.profileImage, assets.catalog.designs, assets.targetProfileImage, assets.secondDrawing, assets.secondProfileImage);
  expect(getDocument).toHaveBeenCalledWith({ data: pdf.data });
  expect(pdf.getPage).toHaveBeenCalledWith(1);
  expect(pdf.getViewport).toHaveBeenCalledWith({ scale: 8 * 25.4 / 72, offsetX: -80, offsetY: -376 });
  const buffer = pdf.paint.mock.calls[0][0].canvas;
  expect(buffer).not.toBe(canvas);
  expect(buffer).toMatchObject({ width: 3200, height: 1280 });
  expect(canvas).toMatchObject({ width: 3200, height: 1280 });
  expect(draw).toHaveBeenCalledWith(buffer, 0, 0);
  expect(pdf.destroy).toHaveBeenCalledTimes(1);
});

it('conserve le dernier rendu complet et ignore les résultats annulés', async () => {
  const draw = spyCanvas();
  mockPaper();
  const { rerender, unmount } = render(<TowingLayoutPaper plan={plan} assets={assets}/>);
  const canvas = screen.getByRole('img');
  await waitFor(() => expect(draw).toHaveBeenCalledTimes(1));

  let finish!: () => void;
  const stale = mockPaper(new Promise<void>(resolve => { finish = resolve; }));
  rerender(<TowingLayoutPaper plan={{ ...plan }} assets={assets}/>);
  await waitFor(() => expect(stale.paint).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('img')).toBe(canvas);
  expect(draw).toHaveBeenCalledTimes(1);
  const latest = mockPaper();
  rerender(<TowingLayoutPaper plan={{ ...plan }} assets={{ targetProfileImage: assets.targetProfileImage }}/>);
  expect(stale.cancel).toHaveBeenCalledOnce();
  expect(stale.destroy).toHaveBeenCalledOnce();
  await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
  await act(async () => finish());
  expect(draw).toHaveBeenCalledTimes(2);
  expect(draw).toHaveBeenLastCalledWith(latest.paint.mock.calls[0][0].canvas, 0, 0);
  expect(makeTowingDrawing).toHaveBeenLastCalledWith(plan, undefined, undefined, undefined, undefined, undefined, assets.targetProfileImage, undefined, undefined);
  unmount();
  expect(stale.destroy).toHaveBeenCalledOnce();
  expect(latest.destroy).toHaveBeenCalledOnce();
});

it('signale un PDF indisponible puis récupère au rendu suivant', async () => {
  const draw = spyCanvas();
  const pdf = mockPaper();
  pdf.getPage.mockRejectedValueOnce(new Error('PDF illisible'));
  const { rerender } = render(<TowingLayoutPaper plan={plan} assets={assets}/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Impossible d’actualiser le schéma');
  expect(pdf.destroy).toHaveBeenCalledOnce();
  mockPaper();
  rerender(<TowingLayoutPaper plan={{ ...plan }} assets={assets}/>);
  await waitFor(() => expect(draw).toHaveBeenCalledOnce());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
