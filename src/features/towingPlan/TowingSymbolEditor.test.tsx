import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import type { SymbolDesigns } from './towingSymbolCatalog';
import { TowingSymbolEditor } from './TowingSymbolEditor';
import { materialSymbols } from './towingSymbols';

const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])], 'câble.png', { type: 'image/png' });
const jpeg = new File([new Uint8Array([255, 216, 255, 0, 0, 0, 0, 0, 0])], 'câble.jpg', { type: 'image/jpeg' });
const imported = 'data:image/png;base64,AA==';

function fixture(initial: SymbolDesigns = {}) {
  const onReading = vi.fn(), onChange = vi.fn();
  function Example() {
    const [designs, setDesigns] = useState(initial);
    return <TowingSymbolEditor designs={designs} onReading={onReading} onChange={next => {
      setDesigns(next);
      onChange(next);
    }}/>;
  }
  render(<Example/>);
  const user = userEvent.setup();
  const row = screen.getByRole('group', { name: 'Câble acier' });
  const choose = (file: File) => user.upload(screen.getByLabelText('Fichier · Câble acier'), file);
  return { onReading, onChange, user, choose, row };
}

function browserImage(width = 10, height = 8) {
  const decode = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Image', class {
    width = width;
    height = height;
    decode = decode;
  });
  const data = new Uint8ClampedArray(10 * 8 * 4);
  const drawImage = vi.fn();
  const context = { canvas: document.createElement('canvas'), drawImage, getImageData: () => ({ data }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(imported);
  return { decode, data, drawImage, encode };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('personnalise les noms sans modifier les autres symboles et rétablit séparément le nom et le dessin', async () => {
  const { onChange, user } = fixture({ wire: { image: imported }, hook: { label: 'Croc de pont' } });
  expect(screen.getAllByRole('textbox')).toHaveLength(materialSymbols.length);
  const name = screen.getByLabelText('Nom · Câble acier');
  expect(name).toHaveAttribute('maxlength', '40');
  await user.clear(name);
  await user.type(name, '  Câble principal  ');
  await user.tab();
  expect(name).toHaveValue('Câble principal');
  expect(onChange).toHaveBeenLastCalledWith({ wire: { label: 'Câble principal', image: imported }, hook: { label: 'Croc de pont' } });
  await user.click(screen.getByRole('button', { name: 'Rétablir l’image · Câble acier' }));
  expect(onChange).toHaveBeenLastCalledWith({ wire: { label: 'Câble principal' }, hook: { label: 'Croc de pont' } });
  await user.click(screen.getByRole('button', { name: 'Rétablir le nom · Câble acier' }));
  expect(name).toHaveValue('Câble acier');
  expect(onChange).toHaveBeenLastCalledWith({ hook: { label: 'Croc de pont' } });
});

it('importe un PNG en retirant seulement les marges transparentes et autorise un nouvel import du même fichier', async () => {
  const { data, drawImage } = browserImage();
  data[3] = 4;
  data[(10 * 3 + 1) * 4 + 3] = 255;
  data[(10 * 4 + 8) * 4 + 3] = 255;
  const { choose, onChange, onReading, row } = fixture({ wire: { label: 'Acier' } });
  await choose(png);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith({ wire: { label: 'Acier', image: imported } }));
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 1, 3, 8, 2, 0, 0, 8, 2);
  expect(row.querySelector('image')).toHaveAttribute('href', imported);
  expect(onReading.mock.calls).toEqual([[true], [false]]);
  await choose(png);
  await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
});

it('réduit le JPEG en conservant ses proportions jusqu’à respecter la taille de stockage', async () => {
  const { drawImage, encode } = browserImage(2400, 1200);
  const final = 'data:image/jpeg;base64,AA==';
  encode.mockReturnValueOnce('data:image/jpeg;base64,' + 'a'.repeat(700_000)).mockReturnValueOnce(final);
  const { choose, onChange } = fixture();
  await choose(jpeg);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith({ wire: { image: final } }));
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 0, 2400, 1200, 0, 0, 768, 384);
});

it('préserve le symbole précédent si le nouveau fichier est trop grand, faux, illisible ou entièrement transparent', async () => {
  const { decode } = browserImage();
  const { choose, onChange, onReading, row } = fixture({ wire: { image: imported } });
  const huge = new File(['x'], 'grand.png', { type: 'image/png' });
  Object.defineProperty(huge, 'size', { value: 5 * 1024 * 1024 + 1 });
  const invalid = new File(['not a png'], 'image.png', { type: 'image/png' });
  await choose(huge);
  expect(await screen.findByRole('alert')).toHaveTextContent('5 Mo');
  await choose(invalid);
  expect(await screen.findByRole('alert')).toHaveTextContent('PNG ou JPEG');
  expect(decode).not.toHaveBeenCalled();
  decode.mockRejectedValueOnce(new Error());
  await choose(png);
  expect(await screen.findByRole('alert')).toHaveTextContent('illisible');
  await choose(png);
  expect(await screen.findByRole('alert')).toHaveTextContent('transparent');
  expect(onChange).not.toHaveBeenCalled();
  expect(onReading).toHaveBeenLastCalledWith(false);
  expect(row.querySelector('image')).toHaveAttribute('href', imported);
  fireEvent.click(screen.getByRole('button', { name: 'Rétablir l’image · Câble acier' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
