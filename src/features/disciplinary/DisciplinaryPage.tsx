import { FilePenLine, FolderOpen, Plus, Save, Search, Upload, Download, ShieldCheck, ExternalLink, ArrowLeft, Paperclip } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useSearchParams, useLocation } from 'react-router-dom';
import type { AppShellOutletContext } from '../shell/AppShell';
import { fetchWorkingTimeProfileSignatures } from '../workingTime/workingTimeSignatureQueries';
import { DisciplinaryForm, Field } from './DisciplinaryForm';
import { DisciplinaryLetterEditor } from './DisciplinaryLetterEditor';
import { DisciplinaryLetters } from './DisciplinaryLetters';
import { DisciplinaryProcedure } from './DisciplinaryProcedure';
import { buildDisciplinaryDocx, downloadBlob, imageFileDataUrl } from './disciplinaryDocx';
import { buildDisciplinaryPdf } from './disciplinaryPdf';
import { ATTACHMENT_TYPES, DRIVE_MAX_BYTES, createDisciplinaryDocumentUrl, documentDrivePath, safeDrivePart, validateDisciplinaryPath, validateDriveUrl, writeDisciplinaryBlobFile } from './disciplinaryDrive';
import { fetchDisciplinaryData, fetchDisciplinaryDocuments, registerDisciplinaryDocument, saveDisciplinaryCase } from './disciplinaryQueries';
import { caseLetter, frenchDate, generateLetter, initialForm, invalidDisciplinaryDate, isEmployed, isLetterReviewed, requiresInterview, letterIssues, LETTER_KINDS, personName, SANCTIONS, todayParis, withActiveLetter, type DisciplinaryCase, type DisciplinaryDocument, type DisciplinaryLetter, type DisciplinaryPerson, type LetterKind } from './disciplinaryModel';
import { AppDialog } from '../../components/AppDialog';
import { isPlanningDate } from '../planning/planningDates';
import { DisciplinaryAttachment, type Attachment } from './DisciplinaryAttachment';
import { DisciplinarySteps, StepFollowUp } from './DisciplinarySteps';
import { DisciplinaryTimeline } from './DisciplinaryTimeline';
import { EMPTY_CASE_HISTORY, LETTER_STEP, STEP_TABS, stepForCase, stepsForCase, type ProcedureStep, caseStatus, isProcedureStep, fetchCaseHistory, mutateDisciplinaryCase, type CaseHistory, type FollowUp, type Reviewer, type WorkflowAction } from './disciplinaryWorkflow';
import './disciplinary.css';

const DEMO_PEOPLE: DisciplinaryPerson[] = [
  { id: 9303, companyId: 1, firstName: 'Luc', lastName: 'MARTIN', functionLabel: 'Matelot', postalAddress: '12 rue des Embruns\n50100 Cherbourg-en-Cotentin', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' },
  { id: 9304, companyId: 1, firstName: 'Emma', lastName: 'DURAND', functionLabel: 'Second de quart', postalAddress: '', hiredOn: '2024-01-01', departedOn: '', contractType: 'CDI' },
];
type View = 'stage' | 'letter' | 'documents' | 'timeline';
function caseView(record: DisciplinaryCase, tab: string | null): { step: ProcedureStep; view: View } {
  const step = stepForCase(record);
  if (tab === 'letter' && record.letter) return { step: LETTER_STEP[record.letter.kind], view: 'letter' };
  if (tab === 'letter' && Object.keys(record.letter_drafts ?? {}).length) return { step, view: 'documents' };
  if (tab === 'documents' || tab === 'review') return { step, view: 'documents' };
  if (tab === 'timeline') return { step, view: 'timeline' };
  return { step: stepsForCase(record).find(item => item.key === tab)?.key ?? step, view: 'stage' };
}
function validateFile(file: File) {
  if (!file.size || file.size > DRIVE_MAX_BYTES) throw new Error('Le fichier doit peser entre 1 octet et 25 Mo.');
  if (!ATTACHMENT_TYPES.split(',').some(ext => file.name.toLowerCase().endsWith(ext))) throw new Error('Format de pièce jointe non autorisé.');
}
function emptyFollowUp(): FollowUp { return { step: 'note', date: todayParis(), note: '' }; }

export function DisciplinaryPage() {
  const context = useOutletContext<AppShellOutletContext>();
  if (!context.roles.some((role) => ['admin', 'direction'].includes(role))) return <div role="alert" className="admin-state">Accès réservé à Administration et Direction.</div>;
  return <DisciplinaryWorkspace context={context} />;
}
function DisciplinaryWorkspace({ context }: { context: AppShellOutletContext }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const appliedLink = useRef<{ key: string; search: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [issuerChoice, setIssuerChoice] = useState<string | null>(null);
  const [actorId, setActorId] = useState('');
  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [loadedHistory, setLoadedHistory] = useState<{ id: string; history: CaseHistory } | null>(null);
  const [caseHistoryLoading, setCaseHistoryLoading] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [previewCaseHistory, setPreviewCaseHistory] = useState<Record<string, CaseHistory>>({});
  const [people, setPeople] = useState<DisciplinaryPerson[]>([]);
  const [cases, setCases] = useState<DisciplinaryCase[]>([]);
  const [documents, setDocuments] = useState<DisciplinaryDocument[]>([]);
  const [current, setCurrent] = useState<DisciplinaryCase | null>(null);
  const [screen, setScreen] = useState<{ step: ProcedureStep; view: View }>({ step: 'facts', view: 'stage' });
  const tabs = stepsForCase(current);
  const { view } = screen;
  const step = tabs.some(tab => tab.key === screen.step) ? screen.step : 'notification_sent';
  const activeTab = view === 'documents' || view === 'timeline' ? view : step;
  const focusPanel = useRef(false);
  const [search, setSearch] = useState('');
  const [recordDirty, setDirty] = useState(false);
  const [followUp, setFollowUp] = useState<FollowUp>(emptyFollowUp);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const demoFiles = useRef(new Map<string, Blob>());
  const pendingFollowUp = followUp.step !== 'note' || Boolean(followUp.note.trim()) || Boolean(attachment);
  const fileOnlyStep = attachment && !followUp.note.trim() ? tabs.find(tab => tab.key === followUp.step)?.key : undefined;
  const dirty = recordDirty || pendingFollowUp;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [replacement, setReplacement] = useState<{ id: string; kind: LetterKind; snapshot?: DisciplinaryLetter } | null>(null);
  const [signature, setSignature] = useState('');
  const [link, setLink] = useState({ path: '', url: '', date: todayParis() });

  useEffect(() => {
    let live = true;
    if (context.previewMode) {
      setPeople(DEMO_PEOPLE); setActorId('preview-user');
      setReviewers([{ id: 'preview-user', name: context.currentPerson ? personName(context.currentPerson) : 'Marie DIRECTION', function: context.currentPerson?.functionLabel || 'Directrice', personId: null }, { id: 'preview-reviewer', name: 'Camille ADMINISTRATION', function: 'Administration', personId: null }]);
      setLoading(false); return;
    }
    void fetchDisciplinaryData(context.client).then(async (result) => {
      const docs = await fetchDisciplinaryDocuments(context.client, result.cases.map((c) => c.id));
      if (live) { setPeople(result.people); setCases(result.cases); setDocuments(docs); setReviewers(result.reviewers); setActorId(result.actorId); }
    }).catch((e) => { if (live) setError(e.message || 'Chargement impossible.'); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [context.client, context.previewMode]);
  useEffect(() => {
    if (loading || appliedLink.current?.key === location.key) return;
    const id = params.get('case');
    const record = cases.find((row) => row.id === id);
    if (id && dirty && current?.id !== id && !window.confirm('Ce dossier contient des modifications non enregistrées. Les abandonner pour ouvrir le dossier de la notification ?')) {
      setParams(appliedLink.current?.search || ''); return;
    }
    appliedLink.current = { key: location.key, search: params.toString() };
    if (!id) return;
    if (dirty && current?.id === id) { setError('Enregistrez vos modifications, puis rouvrez la notification pour actualiser le dossier.'); return; }
    if (context.previewMode) { if (record) { setCurrent(record); setScreen(caseView(record, params.get('tab'))); setDirty(false); } else setError('Dossier de démonstration introuvable.'); return; }
    let live = true;
    // A bell link can target the already open URL. Its navigation key changes
    // on every click, so reload the server version in that case too.
    void fetchDisciplinaryData(context.client).then(async (result) => {
      const latest = result.cases.find((c) => c.id === id);
      if (!latest) throw new Error('Le dossier de cette notification est inaccessible.');
      const docs = await fetchDisciplinaryDocuments(context.client, result.cases.map((c) => c.id));
      if (live) { setCurrent(latest); setScreen(caseView(latest, params.get('tab'))); setCases(result.cases); setPeople(result.people); setReviewers(result.reviewers); setActorId(result.actorId); setHistoryRevision((v) => v + 1); setDocuments(docs); setDirty(false); setError(''); }
    }).catch((e) => { if (live) setError(e.message || 'Actualisation du dossier impossible.'); });
    return () => { live = false; };
  }, [params, setParams, location.key, cases, loading, dirty, current?.id, context.client, context.previewMode]);
  // Keep the text in memory across tabs but never carry it to another case.
  useEffect(() => { setFollowUp(emptyFollowUp()); setAttachment(null); }, [current?.id]);
  useEffect(() => {
    let live = true;
    setHistoryFailed(false);
    if (!current?.updated_at || context.previewMode) { setCaseHistoryLoading(false); return; }
    setCaseHistoryLoading(true);
    void fetchCaseHistory(context.client, current.id).then((history) => { if (live) setLoadedHistory({ id: current.id, history }); })
      .catch(() => { if (live) { setLoadedHistory(null); setHistoryFailed(true); } })
      .finally(() => { if (live) setCaseHistoryLoading(false); });
    return () => { live = false; };
  }, [context.client, context.previewMode, current?.id, current?.updated_at, historyRevision]);
  useEffect(() => {
    let live = true;
    if (!context.currentPerson || context.previewMode) return;
    void fetchWorkingTimeProfileSignatures(context.client, context.currentPerson.id).then(async (versions) => {
      const active = versions.find((s) => !s.validTo);
      if (!active) return;
      const { data, error } = await context.client.storage.from(active.storageBucket).download(active.storagePath);
      if (error || !data) return;
      const url = await imageFileDataUrl(data);
      if (live) setSignature(url);
    }).catch(() => { /* A signature can also be supplied explicitly in the editor. */ });
    return () => { live = false; };
  }, [context.client, context.currentPerson, context.previewMode]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const selectedPerson = people.find((p) => p.id === current?.person_id);
  const selectedCases = cases.filter((c) => c.person_id === current?.person_id);
  const selectedDocuments = documents.filter((doc) => doc.case_id === current?.id)
    .sort((a, b) => b.document_date.localeCompare(a.document_date) || b.created_at.localeCompare(a.created_at));
  const visiblePeople = people.filter((p) => cases.some((c) => c.person_id === p.id)
    && `${personName(p)} ${p.functionLabel}`.toLocaleLowerCase('fr-FR').includes(search.toLocaleLowerCase('fr-FR')));

  const locked = current?.workflow_status === 'validated';
  const isIssuer = current?.issuer_id === actorId;
  const issuer = reviewers.find((p) => p.id === current?.issuer_id);
  const canTransfer = !locked && (isIssuer || context.roles.includes('admin'));
  const caseHistory = current && context.previewMode
    ? previewCaseHistory[current.id] || EMPTY_CASE_HISTORY
    : loadedHistory && loadedHistory.id === current?.id ? loadedHistory.history : EMPTY_CASE_HISTORY;
  const latestStep = caseHistory.events.find(isProcedureStep)?.detail.step ?? selectedCases.find(c => c.id === current?.id)?.last_step?.[0]?.step;
  const historyNotice = caseHistoryLoading ? <p role="status">Chargement du suivi…</p> : historyFailed ?
    <div role="alert" className="disciplinary-actions">
      <span>Le suivi n’a pas pu être chargé.</span>
      <button className="sp-button sp-button--secondary" type="button" onClick={() => setHistoryRevision(v => v + 1)}>Recharger le suivi</button>
    </div> : null;
  const followsSummons = caseHistory.letters[0]?.letter.kind === 'convocation'
    || caseHistory.events.some(event => isProcedureStep(event) && event.detail.step === 'summons_sent');
  const kind: LetterKind | null = step === 'facts' ? 'conservatoire'
    : step === 'summons_sent' ? 'convocation' : step === 'notification_sent' ? 'notification' : null;
  const isStage = view === 'stage' || (view === 'letter' && kind !== 'conservatoire');
  // A tab visit must not create a draft, opt into an interview or mark the case as edited.
  const editorRecord = useMemo(() => {
    if (!current || !kind || !(view === 'letter' || (view === 'stage' && kind !== 'conservatoire'))) return null;
    if (current.letter?.kind === kind) return current;
    if (locked) return null;
    const existing = caseLetter(current, kind);
    if (existing) return withActiveLetter(current, existing);
    if (!isIssuer) return null;
    const data = kind === 'convocation' && !requiresInterview(current.data)
      ? { ...current.data, optionalInterview: true } : current.data;
    const letter = generateLetter(data, kind, { name: issuer?.name || '', function: issuer?.function || '', signature });
    return withActiveLetter({ ...current, data }, letter);
  }, [current, kind, view, locked, isIssuer, issuer, signature]);
  const letter = editorRecord?.letter;
  const pendingLetter = Boolean(current && letter && !caseLetter(current, letter.kind));
  const issues = useMemo(() => {
    const record = editorRecord ?? current;
    return record?.letter ? letterIssues(record.data, record.letter) : [];
  }, [editorRecord, current]);
  const needsSave = pendingLetter || recordDirty || !current?.updated_at || current.workflow_status === 'in_review';
  const ready = locked || (isIssuer && !issues.length && !needsSave);
  const stepLabel = STEP_TABS.find(item => item.key === step)!.label;
  const letterLabel = (key: LetterKind) => key === 'notification' && current?.data.sanction === 'licenciement'
    ? 'Notification de licenciement disciplinaire' : LETTER_KINDS[key];
  function mayLeave() { return !dirty || window.confirm('Ce dossier contient des modifications non enregistrées. Les abandonner ?'); }
  function edit(record: DisciplinaryCase) { setCurrent(record); setDirty(true); setMessage(''); }
  function rememberCase(record: DisciplinaryCase, step?: string) {
    // Saving a letter or adding a note must never reset the case's last step.
    setCases(rows => {
      const last_step = step && step !== 'note' ? [{ step }] : rows.find(c => c.id === record.id)?.last_step;
      return [{ ...record, last_step }, ...rows.filter(c => c.id !== record.id)];
    });
  }
  useLayoutEffect(() => {
    if (!focusPanel.current || busy) return;
    focusPanel.current = false;
    const panel = document.getElementById('disciplinary-panel');
    panel?.focus({ preventScroll: true });
    if (panel && panel.getBoundingClientRect().top < 76) panel.scrollIntoView?.({ block: 'start' });
  }, [screen, busy]);
  function show(view: View, target = step) {
    focusPanel.current = true;
    setScreen({ step: target, view });
  }
  function selectRecord(record: DisciplinaryCase) {
    setCurrent(record);
    setScreen(caseView(record, null));
    setFollowUp(emptyFollowUp()); setAttachment(null);
    setDirty(false); setError(''); setMessage('');
  }
  function fresh(person: DisciplinaryPerson) {
    setFollowUp(emptyFollowUp()); setAttachment(null);
    setCurrent({ id: crypto.randomUUID(), company_id: person.companyId, person_id: person.id, case_date: todayParis(), data: initialForm(person), letter: null, updated_at: '', issuer_id: actorId, workflow_status: 'draft' });
    setDirty(false); setScreen({ step: 'facts', view: 'stage' }); setError(''); setMessage('');
  }
  function selectPerson(person: DisciplinaryPerson) {
    if (!mayLeave()) return;
    const existing = cases.find((c) => c.person_id === person.id);
    if (existing) selectRecord(existing);
    else fresh(person);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); return true; } catch (e) { setError(e instanceof Error ? e.message : (e as { message?: string })?.message || 'Action impossible.'); return false; }
    finally { setBusy(false); }
  }
  async function save(record = current, entry?: FollowUp): Promise<DisciplinaryCase> {
    if (!record) throw new Error('Choisissez un collaborateur.');
    const dateIssue = invalidDisciplinaryDate(record.data, record.letter);
    if (dateIssue) throw new Error(dateIssue);
    if (Object.values(record.letter_drafts ?? {}).some(item => item?.date && !isPlanningDate(item.date))) throw new Error('Vérifiez la date de chaque brouillon.');
    const saved = context.previewMode ? { ...record, updated_at: new Date().toISOString() }
      : entry ? await saveDisciplinaryCase(context.client, record, entry) : await saveDisciplinaryCase(context.client, record);
    if (context.previewMode) {
      const history = structuredClone(previewCaseHistory[record.id] || EMPTY_CASE_HISTORY);
      const meta = { actor_name: reviewers[0].name, created_at: saved.updated_at };
      const id = crypto.randomUUID();
      history.events.unshift({ ...meta, id, kind: record.updated_at ? 'save' : 'create', detail: {} });
      if (entry) history.events.unshift({ ...meta, id: crypto.randomUUID(), kind: 'procedure',
        detail: entry.step === 'note' && !entry.step_id && !entry.related_step ? { draft_id: id, ...entry } : entry });
      setPreviewCaseHistory(all => ({ ...all, [saved.id]: history }));
    }
    setCurrent(saved); rememberCase(saved, entry?.step); setDirty(false);
    return saved;
  }
  async function submitFollowUp(entry = followUp) {
    if (!current) return;
    if (!isPlanningDate(entry.date) || (entry.step === 'note' && !entry.note.trim() && !attachment)) {
      setError(!isPlanningDate(entry.date) ? 'Indiquez une date de réalisation valide avec une année à quatre chiffres.' : 'Saisissez une note, joignez une pièce ou choisissez une étape réalisée.');
      return;
    }
    // Completing the visible letter's step keeps its exact template. A file or a
    // note by itself must never create a new letter or opt into an interview.
    const newLetter = pendingLetter && entry.step === step ? editorRecord : null;
    const saveTogether = recordDirty || !current.updated_at || Boolean(newLetter);
    const ok = await run(async () => {
      let record = newLetter ?? current;
      const createBeforeUpload = !record.updated_at && attachment instanceof File;
      let payload = entry;
      // Storage requires a saved case. Retain the registered document if the note needs a retry.
      if (attachment) {
        let doc = attachment;
        if (doc instanceof File) {
          if (createBeforeUpload) record = await save(record);
          doc = await saveFile(doc, doc.name, 'attachment', entry.date, null, record);
          setAttachment(doc);
        }
        if (doc.case_id !== record.id) throw new Error('Choisissez une pièce de ce dossier.');
        payload = { ...entry, document_id: doc.id };
      }
      if (saveTogether && !createBeforeUpload) await save(record, payload);
      else await applyWorkflow('procedure', payload, record);
    });
    if (ok) {
      const submitted = tabs.find(item => item.key === entry.step);
      if (submitted && view === 'timeline') setScreen({ step: submitted.key, view });
      setFollowUp(emptyFollowUp()); setAttachment(null);
      setMessage(context.previewMode ? 'Suivi mis à jour pour cette démonstration uniquement.'
        : saveTogether ? 'Dossier et suivi enregistrés.' : 'Suivi enregistré.');
    }
  }
  function openLetter(target: LetterKind, replace?: 'regenerate' | DisciplinaryLetter) {
    if (!current || locked || busy) return;
    const existing = caseLetter(current, target);
    if (existing && !replace) {
      setCurrent(withActiveLetter(current, existing));
    } else {
      if (!isIssuer) return;
      const data = target === 'convocation' && !requiresInterview(current.data)
        ? { ...current.data, optionalInterview: true } : current.data;
      const letter = replace && replace !== 'regenerate'
        ? { ...replace, emitterName: issuer?.name || '', emitterFunction: issuer?.function || '', signatureDataUrl: '' }
        : generateLetter(data, target, { name: issuer?.name || '', function: issuer?.function || '', signature });
      edit(withActiveLetter({ ...current, data }, letter));
    }
    show('letter', LETTER_STEP[target]);
  }
  async function applyWorkflow(action: Extract<WorkflowAction, 'procedure' | 'issuer' | 'new_letter'>, payload: Record<string, string>, source: DisciplinaryCase) {
    let record = source;
    if (pendingFollowUp && action !== 'procedure') throw new Error('Enregistrez le suivi avant cette action.');
    if (action === 'issuer') {
      if (!canTransfer) throw new Error('Seul l’émetteur actuel ou Administration peut changer l’émetteur d’un dossier modifiable.');
      if (!reviewers.some((person) => person.id === payload.issuer_id)) throw new Error('Choisissez un profil Administration ou Direction autorisé.');
      if (payload.issuer_id === record.issuer_id) return;
      if (!record.updated_at || dirty) record = await save(record);
    } else {
      if (!record.updated_at) throw new Error('Enregistrez le dossier avant cette action.');
      if (action !== 'procedure' && recordDirty) throw new Error('Enregistrez vos modifications avant cette action.');
    }
    let saved = record;
    if (context.previewMode) {
      const now = new Date().toISOString();
      if (action === 'issuer') {
        const person = reviewers.find((r) => r.id === payload.issuer_id)!;
        const reassign = (letter: DisciplinaryLetter) => ({ ...letter, emitterName: person.name, emitterFunction: person.function, signatureDataUrl: '' });
        saved = { ...record, issuer_id: person.id, updated_at: now, letter: record.letter && reassign(record.letter),
          letter_drafts: Object.fromEntries(Object.entries(record.letter_drafts ?? {}).map(([key, letter]) => [key, reassign(letter)])) };
      }
      if (action === 'new_letter') saved = { ...record, letter: null, workflow_status: 'draft', validated_at: null, validated_by: null, updated_at: now };
      const event = { id: crypto.randomUUID(), actor_name: reviewers[0].name, kind: action, detail: payload, created_at: now };
      setPreviewCaseHistory(all => {
        const previous = all[record.id] || EMPTY_CASE_HISTORY;
        return { ...all, [record.id]: { ...previous, events: [event, ...previous.events] } };
      });
    } else {
      saved = await mutateDisciplinaryCase(context.client, record, action, payload);
      if (action === 'procedure') setHistoryRevision((v) => v + 1);
    }
    let displayed = saved;
    if (action === 'new_letter') {
      const nextKind = record.letter?.kind === 'convocation' ? 'notification' : null;
      const nextDraft = nextKind && saved.letter_drafts?.[nextKind];
      if (nextDraft) displayed = withActiveLetter(saved, nextDraft);
      show(nextDraft ? 'letter' : 'stage', nextKind ? 'notification_sent' : 'facts');
    } else if (record.letter && saved.letter_drafts?.[record.letter.kind]) {
      displayed = withActiveLetter(saved, saved.letter_drafts[record.letter.kind]!);
    }
    setCurrent(displayed); rememberCase(saved, payload.step);
    setMessage(context.previewMode ? 'Démonstration mise à jour, sans envoi ni enregistrement réel.' : action === 'issuer' ? 'Émetteur modifié. Sa fonction a été renseignée et l’ancienne signature retirée.' : 'Action enregistrée.');
  }
  async function refreshCurrent() {
    if (!mayLeave() || context.previewMode) return;
    await run(async () => {
      const result = await fetchDisciplinaryData(context.client);
      const saved = result.cases.find((c) => c.id === current?.id) || null;
      setPeople(result.people); setCases(result.cases); setReviewers(result.reviewers); setActorId(result.actorId); setCurrent(saved); setDirty(false); setFollowUp(emptyFollowUp()); setAttachment(null);
      if (view === 'letter' && saved) setScreen(caseView(saved, 'letter'));
      setDocuments(await fetchDisciplinaryDocuments(context.client, result.cases.map((c) => c.id)));
      setHistoryRevision((v) => v + 1);
    });
  }
  async function documentRecord() {
    if (!current) throw new Error('Choisissez un dossier.');
    if (dirty) throw new Error('Enregistrez vos modifications avant de classer les documents.');
    return current.updated_at ? current : save();
  }
  async function saveFile(file: Blob, name: string, documentKind: 'letter' | 'attachment', date: string, snapshot: DisciplinaryLetter | null, record: DisciplinaryCase) {
    const id = crypto.randomUUID(), path = documentDrivePath(record, date, name, id);
    if (!context.previewMode) await writeDisciplinaryBlobFile(context.client, record, id, path, file);
    const metadata = { id, case_id: record.id, file_name: path.split('/').at(-1)!, drive_path: path, drive_url: '', document_date: date, kind: documentKind, letter_snapshot: snapshot };
    try {
      const doc = context.previewMode ? { ...metadata, created_at: new Date().toISOString() }
        : await registerDisciplinaryDocument(context.client, metadata);
      if (context.previewMode) demoFiles.current.set(id, file);
      setDocuments((all) => [doc, ...all]);
      return doc;
    } catch {
      throw new Error(`Le fichier est enregistré dans SeaPilot (référence ${id}), mais sa fiche n’a pas pu être enregistrée. Actualisez avant de réessayer.`);
    }
  }
  function letterDownloads(letter: DisciplinaryLetter, draft: boolean) {
    function download(format: 'docx' | 'pdf') {
      void run(async () => {
        if (!isPlanningDate(letter.date)) throw new Error('Vérifiez la date du courrier avant le téléchargement.');
        const blob = format === 'pdf'
          ? await buildDisciplinaryPdf(letter, draft)
          : await buildDisciplinaryDocx(draft ? { ...letter, subject: `PROJET — ${letter.subject}` } : letter);
        downloadBlob(blob, `${letter.date} - ${draft ? 'PROJET - ' : ''}${safeDrivePart(letter.subject)}.${format}`);
      });
    }
    return <>
      <button className="sp-button sp-button--secondary" disabled={busy} onClick={() => download('docx')}>
        <Download size={16} />Télécharger Word
      </button>
      <button className="sp-button sp-button--secondary" disabled={busy} onClick={() => download('pdf')}>
        <Download size={16} />Télécharger PDF
      </button>
    </>;
  }
  async function archiveLetter(snapshot: DisciplinaryLetter) {
    const historical = caseHistory.letters.some(item => item.letter === snapshot);
    if (!historical && (!ready || snapshot !== letter)) throw new Error('Complétez et enregistrez le courrier avant de le classer.');
    if (context.previewMode) throw new Error('Préversion : classement désactivé.');
    const saved = await documentRecord();
    const blob = await buildDisciplinaryDocx(snapshot);
    await saveFile(blob, `${snapshot.date} - ${safeDrivePart(snapshot.subject)}.docx`, 'letter', snapshot.date, snapshot, saved);
    show('documents'); setMessage('Copie du courrier classée dans SeaPilot.');
  }
  async function attach(files: File[]) {
    if (!files.length) return;
    if (!isPlanningDate(link.date)) throw new Error('Vérifiez la date de classement.');
    for (const file of files) validateFile(file);
    if (!current) throw new Error('Choisissez un dossier.');
    const saved = current.updated_at ? current : await save(current);
    for (const file of files) await saveFile(file, file.name, 'attachment', link.date, null, saved);
    setMessage(context.previewMode ? 'Pièce ajoutée pour cette démonstration uniquement.' : `${files.length} pièce(s) enregistrée(s) dans SeaPilot.`);
  }
  async function linkExisting() {
    if (!isPlanningDate(link.date)) throw new Error('Vérifiez la date de classement.');
    const path = validateDisciplinaryPath(link.path.trim().replace(/\\/g, '/'));
    const url = validateDriveUrl(link.url);
    const saved = await documentRecord();
    const doc = await registerDisciplinaryDocument(context.client, { id: crypto.randomUUID(), case_id: saved.id,
      file_name: path.split('/').at(-1)!, drive_path: path, drive_url: url, document_date: link.date, kind: 'attachment', letter_snapshot: null });
    setDocuments((all) => [doc, ...all]); setLink({ path: '', url: '', date: todayParis() }); setMessage('Fichier Drive lié au dossier.');
  }
  function openDocument(document: DisciplinaryDocument) {
    if (busy) return;
    const popup = window.open('', '_blank');
    if (!popup) { setError('Autorisez les fenêtres contextuelles pour ouvrir le document.'); return; }
    popup.opener = null;
    void run(async () => {
      try {
        const local = demoFiles.current.get(document.id);
        if (context.previewMode && !local) throw new Error('Pièce de démonstration indisponible.');
        const url = local ? URL.createObjectURL(local) : await createDisciplinaryDocumentUrl(context.client, document);
        if (local) window.setTimeout(() => URL.revokeObjectURL(url), 120000);
        if (url.startsWith('seapilot-drive:')) { popup.close(); window.location.assign(url); }
        else popup.location.replace(url);
      } catch (failure) { popup.close(); throw failure; }
    });
  }

  function attachmentField(entry: FollowUp) {
    return <DisciplinaryAttachment value={attachment} documents={selectedDocuments} onChange={selection => {
      try {
        if (selection instanceof File) validateFile(selection);
        setError(''); setMessage(''); setAttachment(selection);
        if (selection) setFollowUp(entry);
        else if (!entry.note.trim() && entry.step !== 'note') setFollowUp(emptyFollowUp());
      } catch (failure) { setError((failure as Error).message); }
    }} />;
  }
  function documentLink(id: string) {
    const doc = selectedDocuments.find(document => document.id === id);
    return doc ? <button type="button" className="sp-button sp-button--secondary disciplinary-document-link"
      onClick={() => openDocument(doc)}><Paperclip size={16} aria-hidden="true" />{doc.file_name}</button>
      : <small>Pièce indisponible. Actualisez le dossier.</small>;
  }
  return <section className="disciplinary-page">
    <header className="disciplinary-page-header"><div><h1>Sanctions Disciplinaires</h1><p>Préparer les courriers et suivre chaque dossier.</p></div>
      <button className="disciplinary-primary" disabled={busy || loading || !actorId} onClick={() => { if (mayLeave()) { setPickerSearch(''); setPicker(true); } }}><Plus size={18} />Nouveau dossier</button></header>
    <div className="disciplinary-access"><ShieldCheck size={16} />Administration et Direction · Dossiers confidentiels</div>
    {error ? <div role="alert" className="disciplinary-error">{error}</div> : null}
    {message ? <div role="status" className="disciplinary-success">{message}</div> : null}
    {context.previewMode ? <p className="disciplinary-muted">Démonstration avec collaborateurs fictifs. Les essais restent dans cette page. Aucun envoi réel.</p> : null}
    {picker ? <AppDialog title="Nouveau dossier disciplinaire" description="Choisissez un collaborateur en poste." onClose={() => setPicker(false)}><label className="disciplinary-search"><Search size={17} /><input aria-label="Choisir un collaborateur" placeholder="Prénom, nom ou fonction…" value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)} /></label><div className="disciplinary-picker-list">{people.filter((p) => isEmployed(p) && `${personName(p)} ${p.functionLabel}`.toLocaleLowerCase('fr-FR').includes(pickerSearch.toLocaleLowerCase('fr-FR'))).map((p) => <button className="disciplinary-person" key={p.id} onClick={() => { fresh(p); setPicker(false); }}><span><strong>{personName(p)}</strong><small>{p.functionLabel}</small></span></button>)}</div></AppDialog> : null}
    <DisciplinarySteps tabs={tabs} active={activeTab} events={caseHistory.events} busy={busy} onSelect={target =>
      setScreen(target === 'documents' || target === 'timeline' ? { step, view: target } : { step: target, view: 'stage' })} />
    <div className="disciplinary-workspace">
      <aside className="disciplinary-people"><h2>Collaborateurs concernés</h2><label className="disciplinary-search"><Search size={17} /><input aria-label="Rechercher un collaborateur" placeholder="Rechercher un collaborateur…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        {loading ? <p role="status">Chargement…</p> : null}
        {visiblePeople.map((person) => <button disabled={busy} aria-pressed={current?.person_id === person.id} className="disciplinary-person" key={person.id} onClick={() => selectPerson(person)}><span className="disciplinary-avatar">{person.firstName[0]}{person.lastName[0]}</span><span><strong>{personName(person)}</strong><small>{person.functionLabel}</small><small>{cases.filter((c) => c.person_id === person.id).length} dossier(s){!isEmployed(person) ? ' · Ancien collaborateur' : ''}</small></span></button>)}
        {!loading && !visiblePeople.length ? <p>Aucun dossier trouvé. Cliquez sur « Nouveau dossier » pour commencer.</p> : null}
        {current ? <div className="disciplinary-case-list"><h3>Dossiers du collaborateur</h3>{selectedCases.map((record) => <button disabled={busy} key={record.id} aria-pressed={current.id === record.id} onClick={() => { if (mayLeave()) selectRecord(record); }}><strong>{frenchDate(record.case_date)}</strong><span>{SANCTIONS[record.data.sanction].label}</span><small>{caseStatus(current.id === record.id ? latestStep : record.last_step?.[0]?.step)} · {documents.filter((d) => d.case_id === record.id).length} pièce(s)</small></button>)}{!selectedCases.length ? <p>Le nouveau dossier sera créé lors de l’enregistrement.</p> : null}</div> : null}
      </aside>
      <fieldset disabled={busy} id="disciplinary-panel" tabIndex={-1} role="tabpanel" aria-labelledby={`disciplinary-tab-${activeTab}`} className="disciplinary-main">
        {!current ? <div className="disciplinary-empty"><FolderOpen size={36} /><h2>Vos dossiers disciplinaires</h2><p>Retrouvez un dossier à gauche ou cliquez sur « Nouveau dossier » pour choisir un collaborateur.</p></div> : <>
          <header className="disciplinary-selected"><div><h2>{current.data.employeeName}</h2><p>{selectedPerson?.functionLabel} · {current.updated_at ? `Dossier du ${frenchDate(current.case_date)}` : 'Nouveau dossier'}{dirty ? ' · Modifications non enregistrées' : ''}</p></div>
            {!fileOnlyStep && followUp.step !== 'note' && <span>Statut après enregistrement · {caseStatus(followUp.step)}</span>}
            {(isIssuer && !locked) || pendingFollowUp ? <button className="sp-button sp-button--secondary" disabled={busy} onClick={() => pendingFollowUp ? void submitFollowUp(fileOnlyStep
              ? { step: 'note', related_step: fileOnlyStep, date: todayParis(), note: '' } : followUp) : void run(async () => {
              await save(editorRecord ?? current);
              setMessage(context.previewMode ? 'Dossier conservé pour cette démonstration uniquement.' : 'Dossier enregistré.');
            })}><Save size={17} />Enregistrer</button> : null}
          </header>
          <div className="disciplinary-workflow-status">
            <span className={`disciplinary-status${latestStep === 'closed' ? ' is-validated' : ''}`}>{caseStatus(latestStep)}</span>
            {!current.letter && !letter && canTransfer ? <Field label="Émetteur"><select value={current.issuer_id} onChange={(e) => setIssuerChoice(e.target.value)}>
              {!issuer ? <option value={current.issuer_id} disabled>À réaffecter</option> : null}
              {reviewers.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}
            </select></Field> : <span>Émetteur · {issuer?.name || 'À réaffecter'}</span>}
            {!context.previewMode ? <button onClick={() => void refreshCurrent()}>Actualiser</button> : null}
          </div>
          {view === 'letter' && kind === 'conservatoire' && <div className="disciplinary-actions">
            <button className="sp-button sp-button--secondary" onClick={() => show('stage')}><ArrowLeft size={16} />Retour à {stepLabel}</button>
          </div>}
          {locked ? <div className="disciplinary-success"><p>Courrier validé le {frenchDate(current.validated_at || '')}. La préparation et le courrier sont verrouillés.</p>{isIssuer ? <button onClick={() => void run(() => applyWorkflow('new_letter', {}, current))}>{current.letter?.kind === 'convocation' && current.letter_drafts?.notification ? 'Reprendre le brouillon de notification' : 'Préparer un autre courrier dans ce dossier'}</button> : null}</div> : !isIssuer ? <p className="disciplinary-muted">Seul l’émetteur peut modifier la préparation et les courriers.</p> : null}
          {isStage ? <>
            <h3 className="disciplinary-stage">{stepLabel}</h3>
            <DisciplinaryForm key={step} step={step} disabled={busy || locked || !isIssuer} value={current.data} onChange={(data) => {
              // A less severe outcome after a summons still follows the interview procedure.
              const keepInterview = data.sanction !== current.data.sanction && followsSummons && ['avertissement', 'blame'].includes(data.sanction);
              if (data.sanction === 'licenciement' && ['sanction_started', 'sanction_ended'].includes(followUp.step)) {
                setFollowUp({ ...emptyFollowUp(), note: followUp.note });
              }
              edit({ ...current, data: keepInterview ? { ...data, optionalInterview: true } : data });
            }} />
            {kind === 'conservatoire' && (locked ? current.letter?.kind === kind : isIssuer || caseLetter(current, kind)) ?
              <div className="disciplinary-compose">
                <strong>{letterLabel(kind)}</strong>
                <button className="sp-button sp-button--secondary" disabled={busy || caseHistoryLoading}
                  onClick={() => locked ? show('letter') : openLetter(kind)}>
                  <FilePenLine size={17} />{caseLetter(current, kind) ? 'Ouvrir le courrier' : 'Générer le courrier'}
                </button>
              </div> : null}
          </> : null}
          {editorRecord && letter && <section className="disciplinary-inline-letter" aria-label="Courrier de l’étape">
            <h3>{letterLabel(letter.kind)}</h3>
            {isIssuer && !locked && !isLetterReviewed(editorRecord.data, letter) && <button className="sp-button sp-button--secondary"
              disabled={busy} onClick={() => setReplacement({ id: current.id, kind: letter.kind })}>Régénérer le courrier · {letterLabel(letter.kind)}</button>}
            <DisciplinaryLetterEditor key={current.id + letter.kind} disabled={busy || locked} readOnly={!isIssuer}
              letter={letter} onChange={next => edit({ ...editorRecord, letter: next })} onError={setError}
              issuerSelection={locked ? undefined : { value: current.issuer_id, options: reviewers, disabled: !canTransfer, onChange: setIssuerChoice }} />
            {isIssuer && !locked && signature && !letter.signatureDataUrl ? <button disabled={busy}
              onClick={() => edit({ ...editorRecord, letter: { ...letter, signatureDataUrl: signature } })}>Utiliser ma signature enregistrée</button> : null}
            {!locked && issues.length ? <details className="disciplinary-review" open><summary>À vérifier avant envoi ({issues.length})</summary><ul>{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></details> : null}
            {!ready ? <p className="disciplinary-muted">{!isIssuer ? 'Seul l’émetteur peut classer ce courrier. Vos téléchargements portent la mention « PROJET ».' : issues.length ? 'Le courrier reste disponible en version « PROJET ». Vous pouvez enregistrer le dossier et poursuivre le suivi.' : 'Enregistrez le courrier pour le classer ou le télécharger sans la mention « PROJET ».'}</p> : null}
            <div className="disciplinary-actions">
              {letterDownloads(letter, !ready)}
              {ready && !context.previewMode ? <button className="sp-button sp-button--primary" disabled={busy || dirty} onClick={() => void run(() => archiveLetter(letter))}><FolderOpen size={16} />Classer dans SeaPilot</button> : null}
            </div>
          </section>}
          {isStage && (historyNotice ??
            <StepFollowUp step={step} form={current.data} events={caseHistory.events} value={followUp}
              hasAttachment={Boolean(attachment)} attachment={attachmentField} renderDocument={documentLink}
              onChange={value => { setFollowUp(value); setError(''); setMessage(''); }}
              onSubmit={entry => void submitFollowUp(entry)} onResume={() => show('timeline')} />)}
          {view === 'documents' ? <>
            {locked ? current.letter && <div className="disciplinary-actions"><button onClick={() => show('letter', LETTER_STEP[current.letter!.kind])}>Consulter le courrier validé</button></div> :
              <DisciplinaryLetters record={current} canCreate={isIssuer} loading={caseHistoryLoading}
                needsSave={needsSave} activeIssues={issues} onOpen={openLetter} />}
            {historyNotice}
            {caseHistory.letters.length ? <section className="disciplinary-validated-letters">
              <h3>Courriers validés</h3>
              {caseHistory.letters.map((item) => <details key={item.id} className="disciplinary-details">
                <summary>{frenchDate(item.letter.date)} · {item.letter.subject}</summary>
                <p className="disciplinary-muted">Validé le {frenchDate(item.validated_at)} · {item.letter.emitterName}</p>
                <div className="disciplinary-actions">
                  {letterDownloads(item.letter, false)}
                  <button disabled={context.previewMode || busy || dirty} onClick={() => void run(() => archiveLetter(item.letter))}>Classer ce courrier dans SeaPilot</button>
                </div>
                <DisciplinaryLetterEditor disabled letter={item.letter} onChange={() => undefined} onError={setError} />
              </details>)}
            </section> : null}
            <p className="disciplinary-muted">Classement automatique : SeaPilot / Sanctions Disciplinaires / {current.data.employeeName} / date. Les pièces sont accessibles dans SeaPilot sur ordinateur et mobile.</p>
            <div className="disciplinary-upload"><Field label="Date de classement des pièces"><input type="date" required value={link.date} onChange={(e) => setLink({ ...link, date: e.target.value })} /></Field><label className="disciplinary-file-button"><Upload size={16} />Ajouter des pièces jointes<input type="file" multiple accept={ATTACHMENT_TYPES} disabled={busy || !link.date} onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ''; void run(() => attach(files)); }} /></label></div>
            <p className="disciplinary-muted">Les documents sont classés par date (AAAA-MM-JJ). Les nouvelles versions conservent les fichiers antérieurs.</p>
            <div className="disciplinary-documents">{selectedDocuments.map((doc) => <article key={doc.id}><div><strong>{doc.file_name}</strong><small>{frenchDate(doc.document_date)} · {doc.kind === 'letter' ? 'Courrier Word' : 'Pièce jointe'}</small><small>{doc.drive_path}</small></div><div className="disciplinary-document-actions"><button disabled={busy} type="button" onClick={() => openDocument(doc)}><ExternalLink size={15} />Ouvrir le fichier</button>{doc.drive_url ? <a href={validateDriveUrl(doc.drive_url)} target="_blank" rel="noreferrer">Voir dans Drive</a> : null}{doc.letter_snapshot && !locked && isIssuer ? <button disabled={busy} onClick={() => { if (doc.letter_snapshot) setReplacement({ id: current.id, kind: doc.letter_snapshot.kind, snapshot: doc.letter_snapshot }); }}>Reprendre le modèle initial</button> : null}</div></article>)}{!selectedDocuments.length ? <div className="disciplinary-empty"><FolderOpen size={28} /><p>Aucun document classé dans ce dossier.</p></div> : null}</div>
            <details className="disciplinary-details"><summary>Lier un fichier déjà enregistré dans Drive</summary><p>Après un enregistrement manuel, indiquez son chemin dans le dossier confidentiel. Les liens Drive restent privés.</p><div className="disciplinary-form"><Field label="Chemin relatif du fichier" wide><input value={link.path} onChange={(e) => setLink({ ...link, path: e.target.value })} placeholder="Prénom NOM - c1-p123/2026-09-15/courrier.docx" /></Field><Field label="Lien Google Drive (facultatif)" wide><input type="url" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} /></Field><button disabled={busy || context.previewMode || !link.path || !link.date} onClick={() => void run(linkExisting)}>Lier au dossier</button></div></details>
          </> : null}
          {view === 'timeline' ? historyNotice ??
              <DisciplinaryTimeline key={current.id} events={caseHistory.events} busy={busy}
                visibleSteps={tabs.map(tab => tab.key)} attachment={attachmentField(followUp)} renderDocument={documentLink}
                value={followUp} onChange={(value) => { setFollowUp(value); setMessage(''); setError(''); }}
                onSubmit={() => void submitFollowUp()}
                onOpenDraft={locked ? undefined : () => setScreen(caseView(current, 'letter'))} /> : null}
        </>}
      </fieldset>
      {current ? <DisciplinaryProcedure form={current.data} /> : <aside className="disciplinary-procedure"><h2>Procédure légale</h2><p>Les définitions, délais, préavis et indemnités s’afficheront selon vos choix.</p></aside>}
    </div>
    {replacement && replacement.id === current?.id ? <AppDialog title={replacement.snapshot ? 'Reprendre le modèle initial' : 'Régénérer le courrier'} size="sm" onClose={() => setReplacement(null)}
      footer={<><button className="sp-button sp-button--secondary" onClick={() => setReplacement(null)}>Annuler</button>
        <button className="sp-button sp-button--primary" onClick={() => { setReplacement(null); openLetter(replacement.kind, replacement.snapshot ?? 'regenerate'); }}>
          {caseLetter(current, replacement.kind) ? 'Remplacer ce brouillon' : 'Créer le brouillon'}
        </button></>}>
      <p>{replacement.snapshot ? 'Le courrier classé sera repris sans sa signature.' : 'Le modèle sera actualisé à partir de la préparation.'}</p>
      {caseLetter(current, replacement.kind) && <p>Vos modifications dans « {caseLetter(current, replacement.kind)?.subject} » seront remplacées. Les autres courriers seront conservés.</p>}
    </AppDialog> : null}
    {issuerChoice ? <AppDialog title="Changer l’émetteur" size="sm" onClose={() => setIssuerChoice(null)} footer={<><button onClick={() => setIssuerChoice(null)}>Annuler</button><button className="disciplinary-primary" onClick={() => { const id = issuerChoice; setIssuerChoice(null); if (current) void run(() => applyWorkflow('issuer', { issuer_id: id }, current)); }}>Confirmer le changement</button></>}>
      <p><strong>{reviewers.find((person) => person.id === issuerChoice)?.name}</strong> deviendra l’émetteur de tous les brouillons de ce dossier.</p>
      <p>Sa fonction sera renseignée et les signatures des brouillons seront retirées.</p>
      {dirty ? <p>Les modifications en cours seront enregistrées avant le changement.</p> : null}
    </AppDialog> : null}
  </section>;
}
