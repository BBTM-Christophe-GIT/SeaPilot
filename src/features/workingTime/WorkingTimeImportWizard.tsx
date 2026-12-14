import type { SupabaseClient } from '@supabase/supabase-js';
import { CheckCircle2, FileSpreadsheet, LoaderCircle, Replace, ShieldAlert, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RoleKey } from '../permissions/roles';
import {
  formatWorkingTimeImportPhases,
  parseWorkingTimeImportPhaseText,
  type WorkingTimeImportWorkbook,
} from './workingTimeExcelImportModel';
import {
  commitWorkingTimeImport,
  createWorkingTimeImportBatchAndUpload,
  fetchWorkingTimeImportPeople,
  fetchWorkingTimeImportStatus,
  previewWorkingTimeImport,
  sha256WorkingTimeImportFile,
  type WorkingTimeImportEditableRow,
  type WorkingTimeImportPerson,
  type WorkingTimeImportPreviewResult,
  type WorkingTimeImportRowStatus,
} from './workingTimeImportQueries';
import { workingTimeErrorMessage } from './workingTimeQueries';
import { fetchWorkingTimeEditSettings } from './workingTimeEditSettings';

interface WorkingTimeImportWizardProps {
  client: SupabaseClient;
  roles: RoleKey[];
  onImported?: () => Promise<void> | void;
  parseWorkbook?: (file: File) => Promise<WorkingTimeImportWorkbook>;
}

interface EditableRow extends WorkingTimeImportEditableRow {
  phaseText: string;
  localError: string;
  localWarning: string;
}

const TOTAL_MISMATCH_WARNING = 'Le total du classeur diffère des demi-heures détectées. Corrigez les phases ou excluez cette journée après le contrôle.';

function workingTimeImportErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '');
  if (message.includes('canceling statement due to statement timeout')) {
    return 'La validation de l’import a dépassé le délai serveur. Aucune journée n’a été importée : relancez la validation.';
  }
  return workingTimeErrorMessage(error);
}

const STATUS_LABELS: Record<WorkingTimeImportRowStatus, string> = {
  ready: 'Prête', corrected: 'Corrigée', excluded: 'Exclue', duplicate: 'Doublon',
  inconsistent: 'Incohérente', blocked_workflow: 'Workflow verrouillé',
  blocked_validated: 'Déjà validée', imported: 'Importée',
};

const ISSUE_LABELS: Record<string, string> = {
  identical_existing_day: 'Journée strictement identique - conservée',
  will_replace_existing_day: 'Sera remplacée par le XLSM approuvé',
  validated_day: 'Journée déjà validée',
  register_not_editable: 'Registre verrouillé',
  existing_day: 'Journée déjà saisie',
  total_mismatch: 'Écart entre les phases et le total déclaré',
};

function normalizeName(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z]+/g, ' ').trim().toLowerCase();
}

function formatHours(seconds: number): string {
  return `${(seconds / 3600).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`;
}

function phaseSeconds(phases: WorkingTimeImportEditableRow['phases']): number {
  return phases.reduce((total, phase) => total + (phase.endMinute - phase.startMinute) * 60, 0);
}

function totalMismatchWarning(reportedWorkSeconds: number | null, phases: WorkingTimeImportEditableRow['phases']): string {
  return reportedWorkSeconds !== null && reportedWorkSeconds !== phaseSeconds(phases) ? TOTAL_MISMATCH_WARNING : '';
}

function defaultParser(file: File): Promise<WorkingTimeImportWorkbook> {
  return import('./workingTimeExcelImport').then(async ({ parseWorkingTimeXlsm }) => parseWorkingTimeXlsm(await file.arrayBuffer(), file.name));
}

export function WorkingTimeImportWizard({ client, roles, onImported, parseWorkbook = defaultParser }: WorkingTimeImportWizardProps) {
  const canImport = roles.includes('admin');
  const [people, setPeople] = useState<WorkingTimeImportPerson[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [workbook, setWorkbook] = useState<WorkingTimeImportWorkbook | null>(null);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [personId, setPersonId] = useState<number>(0);
  const [timezoneName, setTimezoneName] = useState('Europe/Paris');
  const [requestReplacement, setRequestReplacement] = useState(true);
  const [replacementAccess, setReplacementAccess] = useState<{ client: SupabaseClient; allowed: boolean } | null>(null);
  const [batchId, setBatchId] = useState<number | null>(null);
  const [preview, setPreview] = useState<WorkingTimeImportPreviewResult | null>(null);
  const [previewStale, setPreviewStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [commitUncertain, setCommitUncertain] = useState(false);
  const [committing, setCommitting] = useState(false);
  const operationId = useRef(0);
  const revision = useRef(0);
  const busyRef = useRef(false);

  useEffect(() => {
    operationId.current += 1;
    revision.current += 1;
    busyRef.current = false;
    setBusy(false); setCommitting(false); setFile(null); setWorkbook(null); setRows([]);
    setBatchId(null); setPreview(null); setPersonId(0); setCommitUncertain(false); setError(''); setSuccess('');
    return () => { operationId.current += 1; };
  }, [client, canImport]);

  useEffect(() => {
    if (!canImport) return;
    let active = true;
    void fetchWorkingTimeImportPeople(client).then((items) => { if (active) setPeople(items); }).catch((caught) => { if (active) setError(workingTimeImportErrorMessage(caught)); });
    void fetchWorkingTimeEditSettings(client).then((settings) => {
      if (active) setReplacementAccess({ client, allowed: settings.canModifyRecordedData });
    }).catch(() => {
      if (active) setReplacementAccess({ client, allowed: false });
    });
    return () => { active = false; };
  }, [canImport, client]);

  const isReplacementAccessLoaded = replacementAccess?.client === client;
  const canReplaceExistingDays = isReplacementAccessLoaded && replacementAccess.allowed;
  const replaceExistingDays = canReplaceExistingDays && requestReplacement;
  const rowStatus = useMemo(() => new Map(preview?.rows.map((row) => [row.localWorkDate, row])), [preview]);
  const localErrors = rows.filter((row) => row.localError).length;
  const localWarnings = rows.filter((row) => row.localWarning).length;
  const canCommit = Boolean(!commitUncertain && preview?.status === 'preview_ready' && !previewStale && preview.summary.readyRows > 0 && preview.summary.inconsistentRows === 0 && !busy);
  const canControl = Boolean(isReplacementAccessLoaded && !commitUncertain && personId && !localErrors && !busy && preview?.status !== 'imported');
  const actionMessage = !personId
    ? 'Sélectionnez la personne RH associée avant de lancer le contrôle.'
      : localErrors
        ? `Corrigez ${localErrors} erreur(s) de format dans les phases de travail.`
        : previewStale
        ? 'Des corrections ont été faites : relancez le contrôle serveur.'
        : preview?.summary.inconsistentRows
          ? `${preview.summary.inconsistentRows} journée(s) incohérente(s) : corrigez les phases ou excluez-les, puis relancez le contrôle.`
          : localWarnings
            ? `${localWarnings} écart(s) de total seront analysés par le serveur. Vous pouvez lancer le contrôle.`
            : replaceExistingDays
              ? 'Les journées différentes seront remplacées par le XLSM approuvé. Les journées strictement identiques seront ignorées.'
              : 'Les journées déjà saisies seront conservées.';

  if (!canImport) return null;

  const markChanged = () => {
    revision.current += 1;
    setPreviewStale(Boolean(preview) || busyRef.current);
    setSuccess('');
  };

  const selectFile = async (selected: File | null) => {
    const currentOperation = ++operationId.current;
    revision.current += 1;
    busyRef.current = false;
    setBusy(false);
    setFile(selected);
    setWorkbook(null);
    setRows([]);
    setPersonId(0);
    setBatchId(null);
    setPreview(null);
    setPreviewStale(false);
    setError('');
    setSuccess('');
    setRequestReplacement(true);
    setCommitUncertain(false);
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith('.xlsm') || selected.size > 20 * 1024 * 1024) {
      setError('Le fichier doit être un classeur XLSM de 20 Mo maximum.');
      return;
    }
    setBusy(true);
    busyRef.current = true;
    try {
      const parsed = await parseWorkbook(selected);
      if (currentOperation !== operationId.current) return;
      const match = people.find((person) => normalizeName(person.name) === normalizeName(parsed.detectedPersonName));
      setWorkbook(parsed);
      setPersonId(match?.id || 0);
      setRows(parsed.rows.map((row) => ({
        date: row.date, sheet: row.sourceSheet, row: row.sourceRow,
        detectedPhases: row.detectedPhases, phases: row.detectedPhases,
        reportedWorkSeconds: row.reportedWorkSeconds, captainName: row.captainName,
        vesselName: row.vesselName, imoNumber: row.imoNumber, flagState: row.flagState,
        comment: row.sourceComment, userNote: '', excluded: false,
        phaseText: formatWorkingTimeImportPhases(row.detectedPhases),
        localError: '',
        localWarning: totalMismatchWarning(row.reportedWorkSeconds, row.detectedPhases),
      })));
    } catch (caught) {
      if (currentOperation === operationId.current) setError(workingTimeImportErrorMessage(caught));
    } finally {
      if (currentOperation === operationId.current) { busyRef.current = false; setBusy(false); }
    }
  };

  const updatePhaseText = (index: number, value: string) => {
    setRows((current) => current.map((row, rowIndex) => {
      if (rowIndex !== index) return row;
      try {
        const phases = parseWorkingTimeImportPhaseText(value);
        return { ...row, phaseText: value, phases, localError: '', localWarning: totalMismatchWarning(row.reportedWorkSeconds, phases) };
      } catch (caught) {
        return { ...row, phaseText: value, localError: workingTimeImportErrorMessage(caught) };
      }
    }));
    markChanged();
  };

  const controlImport = async () => {
    if (busyRef.current || !canControl || !file || !workbook) return;
    const currentOperation = ++operationId.current;
    const controlledRevision = revision.current;
    busyRef.current = true;
    setBusy(true);
    setPreviewStale(true);
    setError('');
    setSuccess('');
    try {
      let targetBatchId = batchId;
      if (!targetBatchId) {
        const hash = await sha256WorkingTimeImportFile(file);
        if (currentOperation !== operationId.current) return;
        targetBatchId = (await createWorkingTimeImportBatchAndUpload(client, file, hash)).batchId;
        if (currentOperation !== operationId.current) return;
        setBatchId(targetBatchId);
      }
      const result = await previewWorkingTimeImport(client, {
        batchId: targetBatchId,
        personId,
        timezoneName,
        workbook,
        rows,
        replaceExistingDays,
      });
      if (currentOperation !== operationId.current) return;
      setPreview(result);
      const changed = controlledRevision !== revision.current;
      setPreviewStale(changed);
      if (!changed) setSuccess('Contrôle serveur terminé. Vérifiez les statuts avant de valider l’import.');
    } catch (caught) {
      if (currentOperation === operationId.current) setError(workingTimeImportErrorMessage(caught));
    } finally {
      if (currentOperation === operationId.current) { busyRef.current = false; setBusy(false); }
    }
  };

  const commitImport = async () => {
    if (busyRef.current || !batchId || !canCommit) return;
    const currentOperation = ++operationId.current;
    busyRef.current = true;
    setCommitting(true);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const summary = await commitWorkingTimeImport(client, batchId);
      if (currentOperation !== operationId.current) return;
      setSuccess(`${summary.importedRows} journée(s) approuvée(s) importée(s), dont ${summary.replacedRows} remplacée(s). ${summary.identicalRows} journée(s) strictement identique(s) conservée(s) sans nouvel import.`);
      setPreview((current) => current ? { ...current, status: 'imported' } : current);
      try { await onImported?.(); }
      catch { if (currentOperation === operationId.current) setError('L’import est enregistré, mais l’actualisation du suivi est indisponible. Rechargez le suivi avant une nouvelle action.'); }
    } catch (caught) {
      if (currentOperation === operationId.current) {
        setPreviewStale(true);
        setCommitUncertain(true);
        setError(`${workingTimeImportErrorMessage(caught)} Vérifiez l’état enregistré avant toute nouvelle validation.`);
      }
    } finally {
      if (currentOperation === operationId.current) { busyRef.current = false; setBusy(false); setCommitting(false); }
    }
  };
  const reconcileImport = async () => {
    if (!batchId || busyRef.current) return;
    busyRef.current = true; setBusy(true);
    const currentOperation = ++operationId.current;
    try {
      const state = await fetchWorkingTimeImportStatus(client, batchId);
      if (currentOperation !== operationId.current) return;
      if (state.status === 'imported' && state.summary) {
        setPreview((current) => current ? { ...current, status: 'imported' } : current);
        setSuccess(`${state.summary.importedRows} journée(s) approuvée(s) importée(s). Le résultat enregistré a été retrouvé sans relancer l’import.`);
        setCommitUncertain(false); setError('');
        try { await onImported?.(); } catch { if (currentOperation === operationId.current) setError('L’import est enregistré, mais l’actualisation du suivi est indisponible.'); }
      } else if (state.status === 'preview_ready') {
        setCommitUncertain(false); setPreviewStale(true);
        setError('L’import n’est pas enregistré. Relancez le contrôle serveur avant de valider.');
      } else setError('L’état de cet import ne permet pas une nouvelle validation. Vérifiez-le avant de poursuivre.');
    } catch (caught) {
      if (currentOperation === operationId.current) setError(workingTimeImportErrorMessage(caught));
    } finally {
      if (currentOperation === operationId.current) { busyRef.current = false; setBusy(false); }
    }
  };

  return (
    <section className="working-time-import" aria-labelledby="working-time-import-title">
      <header className="working-time-import-header">
        <span><FileSpreadsheet aria-hidden="true" size={21} /></span>
        <div><p>Administration</p><h2 id="working-time-import-title">Import annuel XLSM</h2><small>Assistant sécurisé en 8 étapes · macros jamais exécutées</small></div>
      </header>

      <ol className="working-time-import-steps" aria-label="Étapes de l’import">
        {['Dépôt', 'Détection', 'Aperçu', 'Totaux', 'Doublons', 'Corrections', 'Validation', 'Traçabilité'].map((label, index) => <li className={workbook && index < 6 || preview && index < 7 || preview?.status === 'imported' ? 'is-done' : ''} key={label}>{index + 1}<span>{label}</span></li>)}
      </ol>

      <div className="working-time-import-controls">
        <label className="working-time-import-drop">
          <Upload aria-hidden="true" size={23} />
          <span>{file?.name || 'Déposer le classeur annuel XLSM'}</span>
          <small>20 Mo maximum · le code VBA n’est jamais lu ni exécuté</small>
          <input accept=".xlsm,application/vnd.ms-excel.sheet.macroEnabled.12" disabled={committing} onChange={(event) => void selectFile(event.target.files?.[0] || null)} type="file" />
        </label>
        {workbook ? <div className="working-time-import-detection"><strong>{workbook.detectedPersonName}</strong><span>Année proposée {workbook.detectedYear} · {workbook.rows.length} journées · {formatHours(workbook.reportedWorkSeconds)} déclarées</span><span className="is-safe"><ShieldAlert aria-hidden="true" size={15} />Macro {workbook.macroPresent ? 'détectée et neutralisée' : 'absente'}</span></div> : null}
        {workbook ? <label>Personne RH<select aria-label="Personne RH associée" disabled={committing || preview?.status === 'imported'} onChange={(event) => { setPersonId(Number(event.target.value)); markChanged(); }} value={personId}><option value={0}>À associer…</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.functionLabel}</option>)}</select></label> : null}
        {workbook ? <label>Fuseau horaire<input disabled={committing || preview?.status === 'imported'} onChange={(event) => { setTimezoneName(event.target.value); markChanged(); }} value={timezoneName} /></label> : null}
      </div>

      {workbook ? (
        <div className={`working-time-import-replacement ${replaceExistingDays ? 'is-active' : ''}`}>
          <label>
            <input
              checked={replaceExistingDays}
              disabled={!canReplaceExistingDays || committing || preview?.status === 'imported'}
              onChange={(event) => { setRequestReplacement(event.target.checked); markChanged(); }}
              type="checkbox"
            />
            <span><Replace aria-hidden="true" size={18} /><strong>Remplacer les journées existantes différentes</strong></span>
          </label>
          <p>{!isReplacementAccessLoaded ? 'Vérification du droit de modification…' : canReplaceExistingDays
            ? 'Les journées différentes peuvent être remplacées par le fichier XLSM approuvé. Chaque remplacement est tracé.'
            : 'Les heures déjà saisies sont en lecture seule pour votre compte. L’import reste disponible pour les nouvelles journées.'}</p>
        </div>
      ) : null}

      {workbook?.warnings.map((warning) => <p className="working-time-message is-warning" key={warning} role="alert">{warning}</p>)}

      {error ? <p className="working-time-message is-error" role="alert">{error}</p> : null}
      {success ? <p className="working-time-message is-success" role="status"><CheckCircle2 aria-hidden="true" size={17} />{success}</p> : null}
      {commitUncertain ? <button disabled={busy} onClick={() => void reconcileImport()} type="button">Vérifier l’état de l’import</button> : null}

      {rows.length ? <div className="working-time-import-table-wrap"><table className="working-time-import-table"><thead><tr><th>Date</th><th>Phases de travail</th><th>Total retenu / déclaré</th><th>Navire</th><th>Décision</th></tr></thead><tbody>{rows.map((row, index) => {
        const server = rowStatus.get(row.date);
        const issueText = server?.issueCodes.map((issue) => ISSUE_LABELS[issue] || issue).join(' · ');
        return <tr className={row.localError ? 'has-error' : row.localWarning ? 'has-warning' : ''} key={`${row.sheet}-${row.row}`}><td><strong>{row.date}</strong><small>{row.sheet} · ligne {row.row}</small></td><td><input aria-invalid={Boolean(row.localError)} aria-label={`Phases du ${row.date}`} disabled={committing || row.excluded || preview?.status === 'imported'} onChange={(event) => updatePhaseText(index, event.target.value)} value={row.phaseText} />{row.localError ? <small className="is-error">{row.localError}</small> : null}{row.localWarning ? <small className="is-warning">{row.localWarning}</small> : null}</td><td>{formatHours(phaseSeconds(row.phases))}<small>déclaré : {row.reportedWorkSeconds === null ? '—' : formatHours(row.reportedWorkSeconds)}</small></td><td>{server?.vesselName || row.vesselName || 'Planning'}<small>{server?.watchGroup || 'Bordée résolue au contrôle'}</small></td><td><label className="working-time-import-exclude"><input checked={row.excluded} disabled={committing || preview?.status === 'imported'} onChange={(event) => { setRows((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, excluded: event.target.checked } : item)); markChanged(); }} type="checkbox" />Exclure</label>{server ? <span className={`working-time-import-status is-${server.status}`}>{STATUS_LABELS[server.status]}</span> : null}{issueText ? <small>{issueText}</small> : null}</td></tr>;
      })}</tbody></table></div> : null}

      {preview ? <div className="working-time-import-summary"><span><strong>{preview.summary.readyRows}</strong> à importer</span><span><strong>{preview.summary.replacementRows}</strong> à remplacer</span><span><strong>{preview.summary.duplicateRows}</strong> identiques / doublons</span><span><strong>{preview.summary.blockedRows}</strong> verrouillées</span><span><strong>{preview.summary.inconsistentRows}</strong> incohérentes</span><span><strong>{formatHours(preview.summary.effectiveWorkSeconds)}</strong> retenues</span></div> : null}

      {workbook ? <footer className="working-time-import-actions"><p id="working-time-import-action-help">{actionMessage}</p><button aria-describedby="working-time-import-action-help" disabled={!canControl} onClick={() => void controlImport()} type="button">{busy ? <LoaderCircle aria-hidden="true" className="is-spinning" size={17} /> : null}Contrôler l’import</button><button aria-describedby="working-time-import-action-help" className="is-primary" disabled={!canCommit} onClick={() => void commitImport()} type="button">Valider l’import</button></footer> : null}
    </section>
  );
}
