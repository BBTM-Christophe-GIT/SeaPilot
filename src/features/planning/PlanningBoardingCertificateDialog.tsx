import type { SupabaseClient } from '@supabase/supabase-js';
import { ShipWheel } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import { BoardingCertificatePeriodEditor } from './BoardingCertificatePeriodEditor';
import {
  boardingFunctionOptions, filterBoardingFunction, planningServicePeriods, prepareBoardingPeriod, removeBoardingPeriod, visibleBoardingPeriods,
  type BoardingCertificateInput, type BoardingCertificatePeriod,
} from './boardingCertificatePeriods';
import { BoardingCertificatePersonPicker } from './BoardingCertificatePersonPicker';
import { boardingCertificatePeople, boardingWatchDocuments, fetchCertificateAliases, type CertificateAlias } from './boardingCertificatePeople';
import { formatPlanningDate, isPlanningDate } from './planningDates';
import { planningErrorMessage } from './planningErrors';
import type { BoardingCertificateFormat } from './planningBoardingCertificate';
import type { PlanningOverview } from './planningQueries';
import { downloadPlanningDocumentSignature, planningPreviewSignature } from './planningDocumentSignature';

interface VesselOption {
  id: number;
  label: string;
}

function downloadBlob(blob: Blob, fileName: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

function VesselMultiSelect({
  options,
  selectedIds,
  onChange,
}: {
  options: VesselOption[];
  selectedIds: number[];
  onChange: (ids: number[]) => void;
}) {
  const allSelected = options.length > 0 && selectedIds.length === options.length;
  const summary = allSelected
    ? 'Tous les navires'
    : `${selectedIds.length} navire${selectedIds.length > 1 ? 's' : ''} sélectionné${selectedIds.length > 1 ? 's' : ''}`;

  function toggle(id: number) {
    onChange(selectedIds.includes(id) ? selectedIds.filter((value) => value !== id) : [...selectedIds, id]);
  }

  return (
    <fieldset className="planning-export-multiselect">
      <legend>Navires</legend>
      <details>
        <summary>{summary}</summary>
        <div>
          <label className="is-all">
            <input
              checked={allSelected}
              onChange={(event) => onChange(event.target.checked ? options.map((option) => option.id) : [])}
              type="checkbox"
            />
            Tous les navires
          </label>
          {options.map((option) => (
            <label key={option.id}>
              <input checked={selectedIds.includes(option.id)} onChange={() => toggle(option.id)} type="checkbox" />
              {option.label}
            </label>
          ))}
        </div>
      </details>
    </fieldset>
  );
}

export function PlanningBoardingCertificateDialog({
  client,
  previewMode = false,
  onClose,
  overview,
}: {
  client: SupabaseClient;
  previewMode?: boolean;
  onClose: () => void;
  overview: PlanningOverview;
}) {
  const [aliases, setAliases] = useState<CertificateAlias[] | null>(previewMode ? [] : null);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    if (previewMode) return;
    let active = true;
    void fetchCertificateAliases(client).then(
      rows => { if (active) setAliases(rows); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [client, previewMode]);

  const people = useMemo(() => aliases ? boardingCertificatePeople(overview.people, aliases) : [], [aliases, overview.people]);
  const vessels = useMemo<VesselOption[]>(() => [...overview.vessels].sort(compareFleetAssets)
    .map((vessel) => ({ id: vessel.id, label: vessel.acronym ? `${vessel.name} (${vessel.acronym})` : vessel.name })), [overview.vessels]);
  const [personId, setPersonId] = useState<number | null>(null);
  const person = useMemo(() => people.find(item => item.id === personId), [people, personId]);
  const planned = useMemo(() => person ? planningServicePeriods(overview, person.id, person.aliasPersonIds) : [], [overview, person]);
  const contracts = person?.contracts ?? [];
  const watchDocuments = useMemo(() => person ? boardingWatchDocuments(overview.hrDocuments, person) : [], [overview.hrDocuments, person]);
  const [startMode, setStartMode] = useState('all');
  const [documentId, setDocumentId] = useState('');
  const [functionLabel, setFunctionLabel] = useState('');
  const [date, setDate] = useState('');
  const watchDocument = watchDocuments.find(document => String(document.id) === documentId);
  const startsOn = startMode === 'quart' ? watchDocument?.issuedOn : startMode === 'manual' ? date : undefined;
  const [hireDates, setHireDates] = useState<string[]>([]);
  const selectedContracts = contracts.filter(contract => hireDates.includes(contract.hiredOn));
  const [adding, setAdding] = useState(false);
  const [edits, setEdits] = useState<BoardingCertificatePeriod[] | null>(null);
  const [selectedVesselIds, setSelectedVesselIds] = useState<number[]>(() => vessels.map((vessel) => vessel.id));
  const [format, setFormat] = useState<BoardingCertificateFormat>('pdf');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const scope: BoardingCertificateInput | null = person && selectedVesselIds.length
    && (startMode === 'all' || (startMode === 'hire' ? selectedContracts.length > 0 : isPlanningDate(startsOn)))
    ? {
        personId: person.id,
        ...(person.aliasPersonIds.length ? { aliasPersonIds: person.aliasPersonIds } : {}),
        vesselIds: selectedVesselIds,
        ...(startsOn ? { startsOn } : {}),
        ...(startMode === 'hire' ? { contracts: selectedContracts.map(({ hiredOn, departedOn }) => ({ hiredOn, departedOn })) } : {}),
        ...(edits ? { periods: edits } : {}),
      } : null;
  const periods = edits ?? planned;
  const input = scope && functionLabel ? { ...scope, functionLabel } : scope;
  const available = scope ? visibleBoardingPeriods(periods, scope) : [];
  const functions = boardingFunctionOptions(available, functionLabel);
  const visible = filterBoardingFunction(available, functionLabel);
  const canGenerate = visible.length > 0 && !saving && !adding;

  function changePeriods(next: BoardingCertificatePeriod[] | null) {
    setEdits(next);
    setFeedback(null);
    setAdding(false);
  }

  async function runExport(event: FormEvent) {
    event.preventDefault();
    if (!canGenerate || !input) return;
    setSaving(true);
    setFeedback(null);
    try {
      const signature = previewMode ? planningPreviewSignature() : await downloadPlanningDocumentSignature(client);
      const result = await import('./planningBoardingCertificate').then(({ generateBoardingCertificate }) => generateBoardingCertificate(
        format,
        overview,
        input,
        { signature: signature.buffer.slice(signature.byteOffset, signature.byteOffset + signature.byteLength) as ArrayBuffer },
      ));
      downloadBlob(result.blob, result.fileName);
      setFeedback({ text: `Attestation ${format === 'docx' ? 'Word' : 'PDF'} générée.`, error: false });
    } catch (error) {
      setFeedback({ text: planningErrorMessage(error, 'Impossible de générer l’attestation.'), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppDialog
      description="Vérifiez les périodes « En Mer » avant de générer l’attestation."
      footer={(
        <div className="app-dialog__actions">
          <button className="sp-button sp-button--secondary" disabled={saving} onClick={onClose} type="button">Annuler</button>
          <button className="sp-button sp-button--primary" disabled={!canGenerate} type="submit">{saving ? 'Génération…' : 'Générer l’attestation'}</button>
        </div>
      )}
      icon={<ShipWheel aria-hidden="true" size={22} />}
      isBusy={saving}
      onClose={onClose}
      onSubmit={runExport}
      title="Attestation d'armement"
    >
      <fieldset className="planning-boarding-certificate-grid" disabled={saving} onChange={() => setFeedback(null)}>
        <BoardingCertificatePersonPicker
          disabled={!aliases}
          onChange={id => {
            if (id === personId) return;
            setPersonId(id);
            setDocumentId('');
            setFunctionLabel('');
            if (personId !== null) {
              setStartMode('all');
              setDate('');
              setHireDates([]);
            }
            changePeriods(null);
          }}
          people={people}
          selected={person}
        />
        <label>
          Date de début
          <select
            aria-label="Date de début"
            onChange={event => {
              const mode = event.target.value;
              setStartMode(mode);
              setAdding(false);
              setDocumentId(mode === 'quart' && watchDocuments.length === 1 ? String(watchDocuments[0].id) : '');
              setHireDates(mode === 'hire' && contracts.length === 1 ? [contracts[0].hiredOn] : []);
            }}
            value={startMode}
          >
            <option value="all">Tout l’historique</option>
            <option disabled={!contracts.length} value="hire">Date d’embauche</option>
            <option disabled={!person} value="quart">Date d’émission « quart »</option>
            <option value="manual">Date manuelle</option>
          </select>
        </label>
        {startMode === 'manual' ? (
          <label>Début manuel<input max="9999-12-31" onChange={event => { setAdding(false); setDate(event.target.value); }} required type="date" value={date} /></label>
        ) : null}
        {startMode === 'quart' && watchDocuments.length ? (
          <label>
            Document RH / Brevets
            <select
              aria-label="Document RH / Brevets"
              onChange={event => { setAdding(false); setDocumentId(event.target.value); }}
              value={watchDocument?.id ?? ''}
            >
              <option value="">Choisir un document</option>
              {watchDocuments.map(document => (
                <option key={document.id} value={document.id}>
                  {document.title} · {formatPlanningDate(document.issuedOn)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={startMode === 'manual' || (startMode === 'quart' && watchDocuments.length) ? 'is-wide' : undefined}>
          Fonction occupée
          <select
            aria-label="Fonction occupée"
            disabled={!functions.length || adding}
            onChange={event => setFunctionLabel(event.target.value)}
            value={functionLabel}
          >
            <option value="">Toutes les fonctions</option>
            {functions.map(({ label, days }) => (
              <option key={label} value={label}>{label} · {days} {days > 1 ? 'jours' : 'jour'}</option>
            ))}
          </select>
        </label>
        {startMode === 'hire' ? (
          <fieldset className="boarding-contracts">
            <legend>Périodes d’emploi · RH / Brevets</legend>
            {contracts.length > 1 ? (
              <label>
                <input
                  checked={selectedContracts.length === contracts.length}
                  onChange={event => {
                    setAdding(false);
                    setHireDates(event.target.checked ? contracts.map(contract => contract.hiredOn) : []);
                  }}
                  type="checkbox"
                />
                Tous les contrats
              </label>
            ) : null}
            {contracts.map(({ hiredOn, departedOn, contractType }) => (
              <label key={hiredOn}>
                <input
                  checked={hireDates.includes(hiredOn)}
                  onChange={event => {
                    setAdding(false);
                    setHireDates(event.target.checked ? [...hireDates, hiredOn] : hireDates.filter(value => value !== hiredOn));
                  }}
                  type="checkbox"
                  value={hiredOn}
                />
                {contractType ? contractType + ' · ' : ''}{formatPlanningDate(hiredOn)} – {departedOn ? formatPlanningDate(departedOn) : 'en cours'}
              </label>
            ))}
            {contracts.length > 1 ? <p>Cochez un ou plusieurs contrats. Les jours entre deux contrats sont exclus.</p> : null}
          </fieldset>
        ) : null}
        {startMode === 'quart' && !watchDocuments.length ? (
          <p className="is-wide" role="status">Aucun document « quart » avec une date d’émission dans RH / Brevets. Vous pouvez choisir une date manuelle.</p>
        ) : null}
        {person && !contracts.length && startMode !== 'quart' ? <p className="is-wide">Aucune date d’embauche renseignée dans RH / Brevets. Vous pouvez saisir une date manuellement.</p> : null}
        <VesselMultiSelect onChange={ids => { setAdding(false); setSelectedVesselIds(ids); }} options={vessels} selectedIds={selectedVesselIds} />
        <label>
          Format
          <select aria-label="Format" onChange={event => setFormat(event.target.value as BoardingCertificateFormat)} value={format}>
            <option value="pdf">PDF</option>
            <option value="docx">Word (.docx)</option>
          </select>
        </label>
        {input ? (
          <BoardingCertificatePeriodEditor
            adding={adding}
            functionLabel={functionLabel}
            modified={edits !== null}
            onAdd={draft => {
              const period = prepareBoardingPeriod(periods, input, draft);
              if (typeof period === 'string') return period;
              changePeriods([...periods, period]);
              return null;
            }}
            onAdding={value => { setAdding(value); setFeedback(null); }}
            onRemove={period => changePeriods(removeBoardingPeriod(periods, period))}
            onReset={() => changePeriods(null)}
            periods={visible}
            vessels={overview.vessels.filter(vessel => selectedVesselIds.includes(vessel.id)).sort(compareFleetAssets)}
          />
        ) : null}
        {loadError ? <p className="form-error" role="alert">Impossible de vérifier les doublons. Rouvrez l’attestation pour réessayer.</p>
          : !aliases ? <p role="status">Chargement des marins…</p> : null}
        {!selectedVesselIds.length ? <p className="form-error" role="alert">Sélectionnez au moins un navire.</p> : null}
        {feedback ? <p className={feedback.error ? 'form-error' : 'planning-export-feedback'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p> : null}
      </fieldset>
    </AppDialog>
  );
}
