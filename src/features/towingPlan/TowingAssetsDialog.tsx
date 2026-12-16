import type JSZip from 'jszip';
import { FolderInput } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { normalizeFleetName } from '../fleet/fleetDisplay';

export type TowingAssets = { drawing?: Uint8Array; apave?: Uint8Array };

const storeName = 'sources';
const apave = 'APAVE.pdf';
const drawings = ['LE ROZEL.png', 'SUROIT.png', 'LANDEMER.png'];
const megabyte = 1024 * 1024;
const zipLimit = 110;
const drawingLimit = 20;
const reportLimit = 50;
const tooLarge = (name: string, limit: number) => new Error(`« ${name} » dépasse la limite de ${limit} Mo.`);

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('seapilot-towing-assets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Commit the entire kit in one transaction. Reading in that transaction also keeps
// the other drawing or shared PDF intact when importing an individual source.
async function assetsFor(userId: string, vessel: string, changes?: Map<string, Uint8Array>): Promise<TowingAssets> {
  const name = `${normalizeFleetName(vessel)}.png`;
  if (!userId.trim() || !drawings.includes(name)) throw new Error('Choisissez un navire et vérifiez votre connexion.');
  const db = await openDatabase();
  try {
    return await new Promise<TowingAssets>((resolve, reject) => {
      const transaction = db.transaction(storeName, changes ? 'readwrite' : 'readonly');
      const store = transaction.objectStore(storeName);
      transaction.onabort = () => reject(transaction.error);
      for (const [fileName, bytes] of changes ?? []) store.put(bytes, [userId, fileName]);
      const drawing = store.get([userId, name]);
      const report = store.get([userId, apave]);
      transaction.oncomplete = () => resolve({ drawing: drawing.result, apave: report.result });
    });
  } finally { db.close(); }
}

export async function loadTowingAssets(userId: string, vessel: string): Promise<TowingAssets> {
  // A browser with local persistence disabled can still open the plan.
  try { return await assetsFor(userId, vessel); } catch { return {}; }
}

async function validateReport(bytes: Uint8Array) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false }).catch(() => null);
  if (!pdf?.getPageCount()) throw new Error('Le rapport APAVE doit être un PDF lisible, non protégé et contenant au moins une page.');
}

async function validateDrawing(name: string, bytes: Uint8Array) {
  const png = /\.png$/i.test(name);
  const signature = png ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255];
  if (!/\.(png|jpe?g)$/i.test(name) || !signature.every((byte, i) => bytes[i] === byte)) {
    throw new Error(`« ${name} » doit être une image PNG ou JPEG.`);
  }
  const image = await createImageBitmap(new Blob([bytes.slice()], { type: png ? 'image/png' : 'image/jpeg' })).catch(() => null);
  if (!image) throw new Error(`Le dessin « ${name} » est illisible.`);
  image.close();
}

// JSZip's browser stream API lets us enforce the actual decompressed size.
function readEntry(entry: JSZip.JSZipObject) {
  const limit = entry.name === apave ? reportLimit : drawingLimit;
  const file = entry as JSZip.JSZipObject & { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> };
  return new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const stream = file.internalStream('uint8array');
    stream.on('data', chunk => {
      size += chunk.length;
      if (size > limit * megabyte) {
        stream.pause();
        reject(tooLarge(entry.name, limit));
      } else chunks.push(chunk);
    }).on('error', () => reject(new Error(`Le fichier « ${entry.name} » est illisible.`))).on('end', () => {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      resolve(bytes);
    }).resume();
  });
}

async function readFile(file: File, limit: number) {
  if (!file.size) throw new Error(`Le fichier « ${file.name} » est vide.`);
  if (file.size > limit * megabyte) throw tooLarge(file.name, limit);
  return new Uint8Array(await file.arrayBuffer());
}

async function readKit(file: File, changes: Map<string, Uint8Array>) {
  const { default: Zip } = await import('jszip');
  const zip = await Zip.loadAsync(await readFile(file, zipLimit)).catch(() => null);
  if (!zip) throw new Error('Le kit doit être une archive ZIP lisible et non protégée.');
  for (const name of [...drawings, apave]) {
    const entry = zip.file(name);
    if (!entry && name === 'LANDEMER.png') continue;
    if (!entry || entry.unsafeOriginalName !== name) throw new Error(`Placez « ${name} » à la racine du kit ZIP.`);
    const bytes = await readEntry(entry);
    if (name === apave) await validateReport(bytes);
    else await validateDrawing(name, bytes);
    changes.set(name, bytes);
  }
}

export function TowingAssetsDialog({ userId, vessel, onSaved, onClose }: {
  userId: string; vessel: string; onSaved: (assets: TowingAssets) => void; onClose: () => void;
}) {
  const [kit, setKit] = useState<File>();
  const [drawing, setDrawing] = useState<File>();
  const [report, setReport] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (busy || !(kit || drawing || report)) return;
    setBusy(true);
    setError('');
    try {
      const changes = new Map<string, Uint8Array>();
      if (kit) await readKit(kit, changes);
      if (drawing) {
        const bytes = await readFile(drawing, drawingLimit);
        await validateDrawing(drawing.name, bytes);
        changes.set(`${normalizeFleetName(vessel)}.png`, bytes);
      }
      if (report) {
        const bytes = await readFile(report, reportLimit);
        await validateReport(bytes);
        changes.set(apave, bytes);
      }
      const saved = await assetsFor(userId, vessel, changes).catch(() => {
        throw new Error('Enregistrement local impossible. Vérifiez le stockage autorisé et l’espace disponible dans ce navigateur.');
      });
      onSaved(saved);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Import impossible. Vérifiez les fichiers sélectionnés.');
      setBusy(false);
    }
  }

  return <AppDialog title="Importer les sources" eyebrow={vessel} icon={<FolderInput aria-hidden="true" size={20} />}
    description="Ces fichiers restent dans ce navigateur, associés à votre compte. Le rapport APAVE est commun aux trois navires."
    isBusy={busy} onClose={onClose} onSubmit={event => { event.preventDefault(); void save(); }}
    footer={<div className="app-dialog__actions">
      <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={onClose}>Annuler</button>
      <button type="submit" className="sp-button sp-button--primary" disabled={busy || !(kit || drawing || report)}>{busy ? 'Import en cours…' : 'Importer'}</button>
    </div>}>
    <div className="tp-assets">
      <label>Kit ZIP · 110 Mo maximum<input type="file" accept=".zip" disabled={busy} onChange={event => setKit(event.target.files?.[0])} /></label>
      <p>À la racine du ZIP, placez LE ROZEL.png, SUROIT.png et APAVE.pdf. LANDEMER.png est facultatif.</p>
      <p>Vous pouvez aussi importer les fichiers séparément. Ils remplacent ceux du kit.</p>
      <label>Dessin de {vessel} · PNG ou JPEG · 20 Mo maximum<input type="file" accept=".png,.jpg,.jpeg" disabled={busy} onChange={event => setDrawing(event.target.files?.[0])} /></label>
      <label>Rapport APAVE · PDF · 50 Mo maximum<input type="file" accept=".pdf" disabled={busy} onChange={event => setReport(event.target.files?.[0])} /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  </AppDialog>;
}
