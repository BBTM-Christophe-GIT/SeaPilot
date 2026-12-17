import { ImagePlus, RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
import { prepareVesselFile } from '../fleet/vesselGearFiles';
import { symbols } from './towingPlanModel';
import type { SymbolDesigns } from './towingSymbolCatalog';
import { materialSymbols, type MaterialSymbol } from './towingSymbols';
import { SymbolSample } from './TowingSymbolSample';
import './towingSymbolEditor.css';

// Inspect a bounded canvas, then draw from the original so thin lines stay sharp.
function visibleArea(source: HTMLImageElement, ctx: CanvasRenderingContext2D) {
  const scale = Math.min(1, 2048 / Math.max(source.width, source.height));
  const width = ctx.canvas.width = Math.max(1, Math.round(source.width * scale));
  const height = ctx.canvas.height = Math.max(1, Math.round(source.height * scale));
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 80) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) throw new Error('Le dessin est transparent. Choisissez une image visible.');
  const dx = source.width / width, dy = source.height / height;
  return { x: left * dx, y: top * dy, width: (right - left + 1) * dx, height: (bottom - top + 1) * dy };
}

async function prepareSymbolImage(file: File) {
  const bytes = await prepareVesselFile(file);
  const source = new Image();
  source.src = 'data:' + file.type + ';base64,' + bytes;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  try { await source.decode(); }
  catch { throw new Error('Le dessin est illisible. Choisissez un fichier PNG ou JPEG valide.'); }
  if (!ctx || !source.width || !source.height) throw new Error('Impossible de préparer cette image.');
  const area = file.type === 'image/png' ? visibleArea(source, ctx)
    : { x: 0, y: 0, width: source.width, height: source.height };
  for (let limit = 1024; limit >= 256; limit *= .75) {
    const scale = Math.min(1, limit / Math.max(area.width, area.height));
    canvas.width = Math.max(1, Math.round(area.width * scale));
    canvas.height = Math.max(1, Math.round(area.height * scale));
    ctx.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL(file.type, .9);
    if (image.startsWith('data:image/') && image.length <= 700_000) return image;
  }
  throw new Error('Choisissez une image de plus petite taille.');
}

interface Props {
  designs: SymbolDesigns;
  onChange: (designs: SymbolDesigns) => void;
  onReading: (reading: boolean) => void;
  disabled?: boolean;
}

export function TowingSymbolEditor({ designs, onChange, onReading, disabled }: Props) {
  const [editing, setEditing] = useState<{ kind: MaterialSymbol; name: string }>();
  const [reading, setReading] = useState<MaterialSymbol>();
  const [error, setError] = useState<{ kind: MaterialSymbol; message: string }>();
  function update(kind: MaterialSymbol, field: 'label' | 'image', value?: string) {
    const next = { ...designs };
    const entry = { ...next[kind] };
    if (value) entry[field] = value;
    else delete entry[field];
    if (entry.label || entry.image) next[kind] = entry;
    else delete next[kind];
    if (field === 'image') setError(undefined);
    onChange(next);
  }
  async function upload(kind: MaterialSymbol, file: File) {
    setError(undefined);
    setReading(kind);
    onReading(true);
    try { update(kind, 'image', await prepareSymbolImage(file)); }
    catch (reason) { setError({ kind, message: reason instanceof Error ? reason.message : 'Import impossible.' }); }
    finally { setReading(undefined); onReading(false); }
  }
  return <fieldset className="tp-fields tp-symbol-editor" disabled={disabled || !!reading} aria-busy={!!reading}>
    <legend>PNG ou JPEG, 5 Mo maximum. Les marges transparentes sont retirées.</legend>
    {materialSymbols.map(kind => {
      const base = symbols[kind];
      const current = designs[kind];
      return <div key={kind} className="tp-design-row" role="group" aria-label={base}>
        <div className="tp-design-preview"><SymbolSample symbol={kind} designs={designs}/></div>
        <div className="tp-design-field">
          <label>{base}
            <input type="text" aria-label={'Nom · ' + base} maxLength={40} placeholder={base}
              value={editing?.kind === kind ? editing.name : current?.label ?? base}
              onChange={e => {
                const name = e.currentTarget.value;
                setEditing({ kind, name });
                update(kind, 'label', name.trim() === base ? undefined : name.trim());
              }}
              onBlur={() => setEditing(undefined)}/>
          </label>
          <Reset title={'Rétablir le nom · ' + base} disabled={!current?.label} onClick={() => update(kind, 'label')}/>
        </div>
        <div className="tp-design-field tp-design-image">
          <ImagePicker name={base} custom={!!current?.image} pending={reading === kind} onFile={file => void upload(kind, file)}/>
          <Reset title={'Rétablir l’image · ' + base} disabled={!current?.image} onClick={() => update(kind, 'image')}/>
        </div>
        {error?.kind === kind && <span role="alert" className="form-error">{error.message}</span>}
      </div>;
    })}
  </fieldset>;
}

function Reset({ title, disabled, onClick }: { title: string; disabled: boolean; onClick: () => void }) {
  return <button type="button" className="sp-button sp-button--secondary tp-design-reset" disabled={disabled}
    onClick={onClick} title={title} aria-label={title}><RotateCcw size={16} aria-hidden="true"/></button>;
}

function ImagePicker({ name, custom, pending, onFile }: {
  name: string; custom: boolean; pending: boolean; onFile: (file: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const label = custom ? 'Remplacer l’image' : 'Importer l’image';
  return <>
    <button type="button" className="sp-button sp-button--secondary" aria-label={label + ' · ' + name}
      onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden="true"/>{pending ? 'Lecture…' : label}</button>
    <input ref={picker} type="file" accept="image/png,image/jpeg" hidden aria-label={'Fichier · ' + name}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onFile(file);
      }}/>
  </>;
}
