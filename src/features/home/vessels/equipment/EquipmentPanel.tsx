import { ArrowUpRight, Crosshair, Download, Paperclip } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SupabaseClient } from '@supabase/supabase-js';
import { countVesselExpiries } from '../../../fleet/vesselExpiryAlerts';
import {
  documentCategories, equipmentLabel, equipmentOptions, initialEquipment, type DocumentCategory, type EquipmentData,
  type EquipmentSection, type MachineType,
} from './equipmentModel';
import { downloadEquipmentFile, fetchEquipment, placeLine, saveEquipmentSfi, storeEquipmentFile } from './equipmentQueries';
import { equipmentGroups, equipmentSfi, manualSfiCodes } from './equipmentSfi';
import { EquipmentSfiField } from './EquipmentSfiField';
import { VesselPlansButton } from '../plans/VesselPlansButton';
import './equipment.css';

interface EquipmentPanelProps {
  client: SupabaseClient;
  vesselId: number;
  section: EquipmentSection;
  pickedName?: string;
  initialType?: MachineType;
  modelNames?: readonly string[];
  showPlans?: boolean;
  onChangeWinch?(): void;
  onChangeMachinery?(data: EquipmentData): void;
  onLocate?(part: string): void;
}

export function EquipmentPanel(props: EquipmentPanelProps) {
  const [revision, setRevision] = useState(0);
  return <EquipmentDetail key={[props.vesselId, props.section, props.pickedName, props.initialType, revision].join(':')}
    {...props} reload={() => setRevision(value => value + 1)} />;
}

function EquipmentDetail({ client, vesselId, section, modelNames = [], pickedName, initialType, onChangeWinch, onChangeMachinery, onLocate, reload, showPlans }:
  EquipmentPanelProps & { reload(): void }) {
  const [data, setData] = useState<EquipmentData>();
  const [selected, setSelected] = useState<string>();
  const [other, setOther] = useState('');
  const [lineId, setLineId] = useState<number | null>();
  const [category, setCategory] = useState<DocumentCategory>('Plan');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const notifyLoaded = useEffectEvent((value: EquipmentData) => {
    if (section === 'machinery') onChangeMachinery?.(value);
  });
  useEffect(() => {
    let active = true;
    fetchEquipment(client, vesselId, section).then(value => {
      if (active) {
        setData(value);
        notifyLoaded(value);
      }
    }).catch(() => {
      if (active) setError('Impossible de charger les équipements de ce navire.');
    });
    return () => { active = false; };
  }, [client, vesselId, section]);

  const feedback = error
    ? <div role="alert">{error} <button type="button" className="sp-button sp-button--secondary" onClick={reload}>Recharger</button></div>
    : <span role="status">{status || (!data ? 'Chargement des équipements…' : '')}</span>;
  if (!data) return feedback;

  const options = equipmentOptions(data, section, modelNames, pickedName);
  const choice = selected ?? initialEquipment(options, pickedName, initialType);
  const selectedOption = options.find(option => option.id === choice);
  const key = choice || other.trim();
  const part = modelNames.find(name => equipmentLabel(name) === key);
  const winch = section === 'winch';
  const codes = manualSfiCodes(data);
  const manual = codes.get(key);
  const placedId = data.lines.find(line => line.winch === key)?.id ?? null;
  const nextId = lineId === undefined ? placedId : lineId;
  const current = data.lines.find(line => line.id === nextId);
  const due = current?.inspection_due_on;
  const expiry = countVesselExpiries([{ vessel_id: vesselId, expires_on: due || null }])[vesselId];
  const documents = data.documents.filter(doc => doc.equipment === key);
  const register = '/modules/lifting/remorques?vessel=' + (data.registerVesselId || vesselId);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try { await task(); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Opération non confirmée.'); return false; }
    finally { setBusy(false); }
  }

  const saveCode = (code: string | null) => run(async () => {
    await saveEquipmentSfi(client, vesselId, key, code, manual ?? null);
    const sfi = (data.sfi ?? []).filter(row => row.equipment !== key);
    if (code) sfi.push({ equipment: key, code });
    const updated = { ...data, sfi };
    const listed = equipmentOptions(updated, section, modelNames, pickedName).some(option => option.id === key);
    setData(updated);
    onChangeMachinery?.(updated);
    setSelected(listed ? key : '');
    setOther(listed ? '' : key);
    setStatus(code ? 'Code SFI enregistré.' : 'Classement automatique rétabli.');
  });

  const saveLine = () => run(async () => {
    await placeLine(client, vesselId, key, placedId, current);
    setData({ ...data, lines: data.lines.map(line => {
      if (line.id === nextId) return { ...line, winch: key };
      return line.id === placedId ? { ...line, winch: null } : line;
    }) });
    setLineId(undefined);
    setStatus(nextId ? 'Remorque placée.' : 'Treuil libéré.');
    onChangeWinch?.();
  });

  const upload = (files: File[]) => run(async () => {
    // Keep at most one encoded file in memory. Confirm successful additions
    // even if another file in the same selection is invalid.
    const failures: string[] = [];
    for (const [index, file] of files.entries()) {
      setStatus('Ajout du fichier ' + (index + 1) + ' sur ' + files.length + '…');
      try {
        const doc = await storeEquipmentFile(client, vesselId, section, key, category, file);
        setData(previous => previous && { ...previous, documents: [doc, ...previous.documents] });
        setSelected(key);
      } catch (reason) {
        failures.push(file.name + ' · ' + (reason instanceof Error ? reason.message : 'Ajout impossible.'));
      }
    }
    if (failures.length) {
      setError(failures.join(' '));
      setStatus('');
    } else setStatus(files.length > 1 ? 'Fichiers ajoutés.' : 'Fichier ajouté.');
  });

  return <div className="home-equipment" aria-busy={busy}>
    {options.length ? <label>{winch ? 'Treuil' : 'Équipement'}
      <select value={choice} disabled={busy} onChange={event => {
        setSelected(event.target.value);
        setOther('');
        setLineId(undefined);
        setError('');
        setStatus('');
      }}>
        {winch ? options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)
          : Array.from(equipmentGroups(options, codes), ([family, entries]) =>
            <optgroup key={family} label={family}>
              {entries.map(option => <option key={option.id} value={option.id}>
                {option.sfi && option.sfi.code + ' · '}{option.label}
              </option>)}
            </optgroup>)}
        {!winch && <option value="">Autre équipement…</option>}
      </select>
    </label> : <p>Aucun treuil repéré sur le plan ou dans la fiche flotte.</p>}
    {!winch && !choice && <label>Nom ou repère de l’équipement
      <input maxLength={180} value={other} placeholder="Pompe de cale tribord" disabled={busy}
        onChange={event => { setOther(event.target.value); setStatus(''); setError(''); }} />
    </label>}
    {!winch && key && <EquipmentSfiField key={key} busy={busy} manual={manual}
      automatic={equipmentSfi(selectedOption?.label ?? key)?.code} onSave={saveCode} onEdit={() => setStatus('')} />}
    {!winch && feedback}
    {selectedOption?.detail && <small>{selectedOption.detail}</small>}
    {part && onLocate && <button type="button" className="sp-button sp-button--secondary" onClick={() => onLocate(part)}>
      <Crosshair size={16} aria-hidden /> Localiser sur le navire
    </button>}
    {showPlans && selectedOption && <VesselPlansButton client={client} vesselId={vesselId}
      element={{ section, element_key: selectedOption.id, element_name: selectedOption.label }} />}
    {winch && <>
      {key && (data.lines.length ? <>
        <label>Remorque
          <select disabled={busy || !data.canAssign} value={nextId ?? ''} onChange={event => {
            setLineId(Number(event.target.value) || null);
            setStatus('');
          }}>
            <option value="">Aucune remorque</option>
            {data.lines.map(line => {
              const elsewhere = line.winch && line.winch !== key && options.find(option => option.id === line.winch)?.label;
              return <option key={line.id} value={line.id} disabled={!!elsewhere}>
                {line.reference} · {line.description}{elsewhere ? ' · ' + elsewhere : ''}
              </option>;
            })}
          </select>
        </label>
        {current && <small className={expiry?.expired ? 'is-expired' : expiry?.due ? 'is-due' : undefined}>
          {due ? (expiry?.expired ? 'Contrôle échu le ' : 'Contrôle avant le ') + due.split('-').reverse().join('/') : 'Contrôle à planifier'}
        </small>}
        {data.canAssign && nextId !== placedId && <button type="button" disabled={busy}
          className="sp-button sp-button--primary" onClick={saveLine}>
          {nextId ? 'Placer la remorque' : 'Libérer le treuil'}
        </button>}
      </> : <small>Aucune remorque active dans le registre.</small>)}
      <Link to={register + (nextId ? '&item=' + nextId : '')}>Registre des remorques <ArrowUpRight size={16} aria-hidden /></Link>
    </>}
    {key && <>
      <label>Classement
        <select value={category} disabled={busy} onChange={event => setCategory(event.target.value as DocumentCategory)}>
          {documentCategories.map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <input type="file" multiple hidden ref={fileInput} accept={category === 'Photo' ? 'image/png,image/jpeg' : 'application/pdf,image/png,image/jpeg'}
        onChange={event => {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          if (files.length) void upload(files);
        }} />
      <button type="button" disabled={busy} className="sp-button sp-button--secondary" onClick={() => fileInput.current?.click()}>
        <Paperclip aria-hidden size={16} /> Ajouter des fichiers
      </button>
      <small>{category !== 'Photo' && 'PDF jusqu’à 10 Mo · '}PNG ou JPEG jusqu’à 5 Mo</small>
    </>}
    {winch && feedback}
    {documentCategories.map(item => {
      const files = documents.filter(doc => doc.category === item);
      return files.length > 0 && <div key={item} className="home-equipment__group">
        <strong>{item}</strong>
        {files.map(file => <button key={file.id} className="sp-button sp-button--secondary" type="button"
          disabled={busy} onClick={() => run(() => downloadEquipmentFile(client, vesselId, section, file))}>
          <Download size={16} aria-hidden /><span>{file.name}</span>
        </button>)}
      </div>;
    })}
  </div>;
}
