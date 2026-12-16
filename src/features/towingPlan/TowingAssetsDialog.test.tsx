import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTowingAssets, TowingAssetsDialog } from './TowingAssetsDialog';

const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));
const secondDrawing = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRfcAAAAASUVORK5CYII='), c => c.charCodeAt(0));

async function reportBytes(title: string) {
  const document = await PDFDocument.create();
  document.addPage().drawText(title);
  return document.save();
}

async function makeKit(pdf: Uint8Array, withLandemer = false) {
  const kit = new JSZip();
  kit.file('LE ROZEL.png', png).file('SUROIT.png', secondDrawing).file('APAVE.pdf', pdf);
  if (withLandemer) kit.file('LANDEMER.png', png);
  return new File([await kit.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'sources.zip');
}

// jsdom does not expose IndexedDB. Match key serialization and the asynchronous commit.
function memoryDatabase() {
  const data = new Map<string, Uint8Array>();
  const database = {
    close: vi.fn(),
    transaction() {
      const store = {
        put(value: Uint8Array, key: string[]) { data.set(JSON.stringify(key), value.slice()); },
        get(key: string[]) { return { result: data.get(JSON.stringify(key))?.slice() }; },
      };
      const transaction = { objectStore: () => store, oncomplete: vi.fn() };
      queueMicrotask(() => transaction.oncomplete());
      return transaction;
    },
  };
  return {
    open: vi.fn(() => {
      const request = { result: database, onsuccess: vi.fn() };
      queueMicrotask(() => request.onsuccess());
      return request;
    }),
  };
}

function dialog(vessel = 'LE ROZEL') {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const view = render(<TowingAssetsDialog userId="admin-a" vessel={vessel} onSaved={onSaved} onClose={onClose} />);
  const submit = screen.getByRole('button', { name: 'Importer' });
  const choose = (label: RegExp, file: File) => fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });
  return { onSaved, onClose, choose, submit, unmount: view.unmount };
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', memoryDatabase());
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ close: vi.fn() }));
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

describe('Sources privées du plan de remorquage', () => {
  it.each([true, false])('sépare les dessins et les comptes, partage le PDF pour un même compte (LANDEMER inclus %s)', async (withLandemer) => {
    const pdf = await reportBytes('Test');
    const { choose, submit, onSaved, onClose } = dialog();
    expect(submit).toBeDisabled();
    choose(/Kit ZIP/, await makeKit(pdf, withLandemer));
    fireEvent.click(submit);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSaved).toHaveBeenCalledWith({ drawing: png, apave: pdf });
    expect(onSaved).toHaveBeenCalledBefore(onClose);
    expect(await loadTowingAssets('admin-a', 'Suroît')).toEqual({ drawing: secondDrawing, apave: pdf });
    expect(await loadTowingAssets('admin-a', 'LANDEMER')).toEqual({ drawing: withLandemer ? png : undefined, apave: pdf });
    expect(await loadTowingAssets('admin-b', 'LE ROZEL')).toEqual({});
    expect(await loadTowingAssets('', 'LE ROZEL')).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepte les imports individuels et conserve les autres sources déjà enregistrées', async () => {
    const pdf = await reportBytes('Premier rapport');
    const jpeg = Uint8Array.of(255, 216, 255, 224, 255, 217);
    const first = dialog();
    first.choose(/Kit ZIP/, await makeKit(pdf));
    first.choose(/Dessin de LE ROZEL/, new File([jpeg], 'remplacement.jpg'));
    fireEvent.click(first.submit);
    await waitFor(() => expect(first.onSaved).toHaveBeenCalledWith({ drawing: jpeg, apave: pdf }));
    first.unmount();
    const next = dialog('SUROIT');
    const replacement = await reportBytes('Nouveau rapport');
    next.choose(/Rapport APAVE · PDF/, new File([replacement.slice()], 'rapport.pdf'));
    fireEvent.click(next.submit);
    await waitFor(() => expect(next.onSaved).toHaveBeenCalledWith({ drawing: secondDrawing, apave: replacement }));
    expect(await loadTowingAssets('admin-a', 'LE ROZEL')).toEqual({ drawing: jpeg, apave: replacement });
  });

  it('refuse un kit incomplet ou corrompu sans enregistrer une partie du contenu', async () => {
    const { choose, submit, onClose } = dialog();
    const zip = new JSZip().file('LE ROZEL.png', png).file('dossier/SUROIT.png', png);
    choose(/Kit ZIP/, new File([await zip.generateAsync({ type: 'arraybuffer' })], 'kit.zip'));
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(/SUROIT.png.*racine/);
    choose(/Kit ZIP/, await makeKit(png));
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF lisible/);
    expect(indexedDB.open).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('refuse un faux dessin et contrôle le poids avant lecture', async () => {
    const { choose, submit, onSaved } = dialog();
    choose(/Dessin de LE ROZEL/, new File(['texte'], 'plan.png'));
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(/PNG ou JPEG/);
    const file = new File([png], 'plan.png');
    Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 + 1 });
    choose(/Dessin de LE ROZEL/, file);
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('20 Mo');
    expect(createImageBitmap).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('limite aussi le poids décompressé de chaque entrée du kit', async () => {
    const { choose, submit, onSaved } = dialog();
    const zip = new JSZip().file('LE ROZEL.png', new Uint8Array(20 * 1024 * 1024 + 1));
    choose(/Kit ZIP/, new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'kit.zip'));
    fireEvent.click(submit);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent('20 Mo');
    expect(indexedDB.open).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('signale un stockage indisponible sans masquer la boîte de dialogue', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await loadTowingAssets('admin-a', 'LE ROZEL')).toEqual({});
    const { choose, submit, onClose, onSaved } = dialog();
    choose(/Dessin de LE ROZEL/, new File([png], 'plan.png'));
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Enregistrement local impossible');
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
