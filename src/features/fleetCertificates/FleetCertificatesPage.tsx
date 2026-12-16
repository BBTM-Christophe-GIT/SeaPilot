import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertCircle, CalendarClock, CalendarPlus, CheckCircle2,
  ExternalLink, FileCheck2, FilePlus2, FileText, Flag, FolderCog, Image,
  MessageSquare, Paperclip, Pencil, Plus, RefreshCw, Save, Ship, Trash2, UploadCloud, UserRound, X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { AppDialog } from '../../components/AppDialog';
import { FleetCertificatePdfPreview } from './FleetCertificatePdfPreview';
import { supabase } from '../../lib/supabaseClient';
import { FleetNavigatorPanel, type FleetNavigatorLibrary } from '../fleet/FleetPage';
import { compareFleetAssets, normalizeFleetName } from '../fleet/fleetDisplay';
import type { RoleKey } from '../permissions/roles';
import type { AppShellOutletContext } from '../shell/AppShell';
import {
  buildFleetCertificateFileName, createFleetCertificateDocument, createFleetCertificateLine, deleteFleetCertificateDocuments,
  fetchFleetCertificateDocumentNames, fetchFleetCertificates, fetchFleetCertificateVersions,
  FleetCertificateRenewalReceiptError,
  getDefaultFleetCertificateExpiryDate,
  getEffectiveFleetCertificateStatus, loadFleetCertificatePreview, submitFleetCertificateRenewal,
  normalizeFleetCertificateDocumentName, prepareFleetCertificateDownload, updateFleetCertificateDocumentMetadata,
  type CreateFleetCertificateDocumentInput, type FleetCertificateRecord, type FleetCertificateVersion,
  type UpdateFleetCertificateDocumentMetadataInput,
} from './fleetCertificateQueries';
import { getFleetCertificateCategoryPath, indexFleetCertificateCategories, type FleetCertificateCategoryIndex, type FleetCertificateCategoryOption } from './fleetCertificateCategories';
import {
  fetchFleetCertificateCategories, fetchFleetCertificateVessels, getFleetCertificateVesselLabel, saveFleetCertificateCategory,
  type FleetCertificateCatalogCategory, type FleetCertificateVessel, type SaveFleetCertificateCategoryInput,
} from './fleetCertificateCategoryQueries';
import { FleetCertificateCategoryDialog } from './FleetCertificateCategoryDialog';
import {
  compareFleetFindingsByTypeDueYearAndTitle, createFleetCertificateFinding, deleteFleetCertificateFinding,
  fetchFleetCertificateFindings, fetchFleetFindingResponsibles, FLEET_FINDING_LABELS,
  FLEET_FINDING_STATUS_LABELS, FLEET_FINDING_TYPES, openFleetFindingAttachment, saveFleetFindingFollowup, updateFleetCertificateFinding,
  uploadFleetFindingAttachment, type FleetCertificateFinding, type FleetFindingAttachment, type FleetFindingAttachmentKind,
  type FleetFindingResponsible, type FleetFindingStatus, type FleetFindingType,
} from './fleetCertificateFindings';
import {
  downloadFleetFindingReport,
  generateFleetFindingReport,
  loadFleetFindingReportImages,
} from './fleetCertificateFindingReport';
import {
  downloadFleetCertificateVisitReport,
  generateFleetCertificateVisitReport,
} from './fleetCertificateVisitReport';
import { FleetCertificateLibraryTree } from './FleetCertificateLibraryTree';
import { FleetLibraryFilters, type FleetLibraryStatus } from './FleetLibraryFilters';
import { filterFleetLibraryAssets } from './fleetLibraryAssets';
import { FleetCertificateVersionsPanel } from './FleetCertificateVersionsPanel';
import { FleetCertificateTimeline } from './FleetCertificateTimeline';
import {
  FleetCertificateReportDialog,
  resolveFleetCertificateReportSelection,
  type FleetCertificateReportSelection,
} from './FleetCertificateReportDialog';
import { FleetCertificateDeadlinesByScope, FleetCertificateFindingsByScope } from './FleetCertificateScopeViews';
import { FleetCertificateVisitCalendar } from './FleetCertificateVisitCalendar';
import { FleetCertificateVisitCancellation } from './FleetCertificateVisitCancellation';
import { onFleetCertificateVisitChange } from './fleetCertificateVisitChanges';
import { FleetCertificateVisitEditor } from './FleetCertificateVisitEditor';
import { FleetCertificateVisitForm } from './FleetCertificateVisitForm';
import { FleetCertificateVisitTargetForm } from './FleetCertificateVisitTargetForm';
import { FleetFindingRichTextEditor } from './FleetFindingRichTextEditor';
import { sanitizeFleetFindingActionHtml } from './fleetFindingRichText';
import {
  fetchFleetCertificateVisits, fetchFleetServiceProviders, saveFleetCertificateVisit,
  type FleetCertificateVisit, type FleetServiceProvider, type SaveFleetCertificateVisitInput,
} from './fleetCertificateVisits';
import './fleetCertificatesUnified.css';

interface FleetCertificatesPageProps { client?: SupabaseClient; roles?: RoleKey[]; showFleetRegistry?: boolean; unified?: boolean }

const TODAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
const TYPES = FLEET_FINDING_TYPES.map((type) => [type, FLEET_FINDING_LABELS[type]] as const);

interface FindingFormValues {
  type: FleetFindingType;
  title: string;
  description: string;
  correctiveAction: string;
  correctiveActionFiles: File[];
  due: string;
  responsibleId: number | null;
}

function canManage(roles: RoleKey[]): boolean {
  return roles.some((role) => ['admin', 'direction', 'armement'].includes(role));
}

function formatDate(value: string): string {
  if (!value) return 'Non renseignée';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function daysFromToday(value: string): number {
  return Math.ceil((new Date(`${value}T12:00:00`).getTime() - new Date(`${TODAY}T12:00:00`).getTime()) / 86_400_000);
}

function isOverdue(finding: FleetCertificateFinding): boolean {
  return finding.status !== 'closed' && Boolean(finding.treatmentDueOn && finding.treatmentDueOn < TODAY);
}

function isCertificateInCategoryScope(certificate: FleetCertificateRecord, categoryKey: string, categoryIndex: FleetCertificateCategoryIndex): boolean {
  const { category, parent } = getFleetCertificateCategoryPath(certificate, categoryIndex);
  return category.key === categoryKey || parent?.key === categoryKey;
}

const categorySort = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

function documentCategories(catalog: FleetCertificateCatalogCategory[], vessel?: FleetCertificateVessel): FleetCertificateCategoryOption[] {
  if (!vessel) return [];
  const categories = catalog.filter((category) => category.isActive
    && category.companyId === vessel.companyId && category.vesselType === vessel.vesselType)
    .sort((left, right) => categorySort.compare(left.label, right.label));
  return categories.filter((category) => !category.parentKey).flatMap((parent) => [
    parent,
    ...categories.filter((category) => category.parentKey === parent.key),
  ]);
}

interface DocumentFormCatalogProps {
  certificates: FleetCertificateRecord[];
  documentNames: string[];
  vessels: FleetCertificateVessel[];
  catalog: FleetCertificateCatalogCategory[];
  onClose: () => void;
}

function typeTone(type: FleetFindingType): string {
  if (type === 'major_non_conformity') return 'red';
  if (type === 'minor_non_conformity' || type === 'class_condition') return 'amber';
  return 'blue';
}

function typeShortLabel(type: FleetFindingType): string {
  if (type === 'class_condition') return 'CC';
  if (type === 'prescription') return 'P';
  if (type === 'finding') return 'F';
  if (type === 'remark') return 'R';
  if (type === 'observation') return 'O';
  return 'NC';
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="fcx-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section aria-label={title} aria-modal="true" className="fcx-modal" role="dialog"><header><div><small>Certificats flotte</small><h2>{title}</h2></div><button aria-label="Fermer" onClick={onClose}><X size={20} /></button></header>{children}</section>
  </div>;
}

function FindingForm({ certificate, finding, initialType, responsibles, onClose, onOpenAttachment, onSave }: {
  certificate: FleetCertificateRecord; responsibles: FleetFindingResponsible[]; onClose: () => void;
  finding?: FleetCertificateFinding;
  initialType?: FleetFindingType;
  onOpenAttachment: (attachment: FleetFindingAttachment) => Promise<void>;
  onSave: (values: FindingFormValues) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState(finding?.correctiveAction || '');
  const [correctiveActionFiles, setCorrectiveActionFiles] = useState<File[]>([]);
  const existingCorrectiveAttachments = finding?.attachments.filter((attachment) => attachment.kind === 'treatment') || [];

  function selectCorrectiveActionFiles(files: FileList | null) {
    const selected = Array.from(files || []);
    const oversized = selected.find((file) => file.size > 50 * 1024 * 1024);
    if (oversized) {
      setFormError(`La pièce « ${oversized.name} » dépasse la limite de 50 Mo.`);
      return;
    }
    setFormError('');
    setCorrectiveActionFiles((current) => {
      const unique = new Map(current.map((file) => [`${file.name}-${file.size}-${file.lastModified}`, file]));
      selected.forEach((file) => unique.set(`${file.name}-${file.size}-${file.lastModified}`, file));
      return Array.from(unique.values());
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFormError('');
    setSaving(true);
    try {
      await onSave({
        type: form.get('type') as FleetFindingType,
        title: String(form.get('title')),
        description: String(form.get('description')),
        correctiveAction,
        correctiveActionFiles,
        due: String(form.get('due')),
        responsibleId: Number(form.get('responsible')) || null,
      });
      onClose();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer cet écart.');
    } finally {
      setSaving(false);
    }
  }
  return <Modal title={finding ? 'Modifier l’écart' : 'Déclarer un écart'} onClose={onClose}><form className="fcx-form fcx-finding-form" onSubmit={submit}>
    <p className="fcx-form-context"><Ship size={16} /> {certificate.vesselName} · {certificate.documentTitle}</p>
    <label>Type<select defaultValue={finding?.findingType || initialType || TYPES[0]?.[0]} name="type">{TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>Objet<input defaultValue={finding?.title || ''} name="title" placeholder="Ex. Corrosion du support bâbord" required /></label>
    <label>Description<textarea defaultValue={finding?.description || ''} name="description" placeholder="Décrivez le constat, son emplacement et l’action attendue…" rows={4} required /></label>
    <div className="fcx-corrective-field"><span>Action corrective</span><FleetFindingRichTextEditor onChange={setCorrectiveAction} value={correctiveAction} /><small>La mise en forme sera reprise dans le rapport PDF.</small></div>
    <div className="fcx-corrective-files">
      <span>Pièces jointes de l’action corrective</span>
      <label className="fcx-corrective-drop"><UploadCloud size={18} /><span>Ajouter des pièces · PDF, image, Word ou Excel · 50 Mo maximum</span><input accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" aria-label="Pièces jointes de l’action corrective" multiple onChange={(event) => { selectCorrectiveActionFiles(event.target.files); event.target.value = ''; }} type="file" /></label>
      {existingCorrectiveAttachments.length || correctiveActionFiles.length ? <ul>
        {existingCorrectiveAttachments.map((attachment) => <li key={`existing-${attachment.id}`}><Paperclip size={14} /><button className="fcx-corrective-existing" onClick={() => void onOpenAttachment(attachment).catch((caught) => setFormError(caught instanceof Error ? caught.message : 'Impossible d’ouvrir cette pièce.'))} type="button">{attachment.originalFileName}</button><small>Déjà jointe</small></li>)}
        {correctiveActionFiles.map((file) => <li key={`${file.name}-${file.size}-${file.lastModified}`}><Paperclip size={14} /><span>{file.name}</span><small>{Math.max(1, Math.round(file.size / 1024))} Ko</small><button aria-label={`Retirer ${file.name}`} className="fcx-corrective-remove" onClick={() => setCorrectiveActionFiles((current) => current.filter((item) => item !== file))} type="button"><X size={14} /></button></li>)}
      </ul> : null}
    </div>
    <div className="fcx-form-grid"><label>Échéance de traitement<input defaultValue={finding?.treatmentDueOn || ''} name="due" required type="date" /></label><label>Responsable<select defaultValue={finding?.responsiblePersonId ? String(finding.responsiblePersonId) : ''} name="responsible"><option value="">À affecter</option>{responsibles.map((person) => <option key={person.id} value={person.id}>{person.name} — {person.functionLabel}</option>)}</select></label></div>
    {formError ? <p className="fcx-form-error" role="alert">{formError}</p> : null}
    <footer><button onClick={onClose} type="button">Annuler</button><button className="fcx-primary" disabled={saving} type="submit"><Flag size={16} /> {saving ? 'Enregistrement…' : finding ? 'Enregistrer les modifications' : 'Créer l’écart'}</button></footer>
  </form></Modal>;
}

function FindingCommentForm({ finding, onClose, onSave, onUpload }: {
  finding: FleetCertificateFinding;
  onClose: () => void;
  onSave: (note: string) => Promise<void>;
  onUpload: (file: File) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!note.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      for (const file of files) {
        await onUpload(file);
        setFiles((pending) => pending.filter((candidate) => candidate !== file));
      }
      await onSave(note.trim());
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer le commentaire.');
    } finally {
      setSaving(false);
    }
  }

  return <AppDialog footer={<div className="app-dialog__actions">
    <button className="sp-button sp-button--secondary" onClick={onClose} disabled={saving} type="button">Annuler</button>
    <button className="sp-button sp-button--primary" disabled={saving || !note.trim()} type="submit">Ajouter le commentaire</button>
  </div>} icon={<MessageSquare size={20} aria-hidden="true" />} isBusy={saving} onClose={onClose} onSubmit={submit} title="Commentaires">
    <div className="fcx-form fcx-comment-form">
      <p className="fcx-form-context">{finding.reference} · {finding.title}</p>
      <label>Commentaire<textarea maxLength={1500} onChange={(event) => setNote(event.target.value)} required rows={4} value={note} /></label>
      <label className="fcx-drop"><Paperclip size={18} /><span>Photos ou fichiers facultatifs · 50 Mo par fichier</span><input accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" aria-label="Photos ou fichiers facultatifs" multiple onChange={(event) => {
        const selected = Array.from(event.target.files ?? []);
        event.target.value = '';
        const oversized = selected.find((file) => file.size > 50 * 1024 * 1024);
        if (oversized) { setError(`La pièce « ${oversized.name} » dépasse la limite de 50 Mo.`); return; }
        setFiles(selected);
        setError('');
      }} type="file" /></label>
      {files.length ? <ul>{files.map((file) => <li key={`${file.name}:${file.size}:${file.lastModified}`}>{file.name}</li>)}</ul> : null}
      {error ? <p className="fcx-form-error" role="alert">{error}</p> : null}
    </div>
  </AppDialog>;
}

function DocumentForm({ certificates, documentNames, vessels, catalog, initialVesselId, initialCategoryKey, onClose, onSave }: DocumentFormCatalogProps & {
  initialVesselId?: number | null;
  initialCategoryKey?: string;
  onSave: (input: Omit<CreateFleetCertificateDocumentInput, 'file'>, file: File | null) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const vesselLabels = useMemo(() => [...new Set(vessels.flatMap((item) => [
    item.name, item.acronym, getFleetCertificateVesselLabel(item.name),
  ]))], [vessels]);
  const suggestedNames = useMemo(() => Array.from(new Set([...documentNames, ...certificates.map((item) => item.documentTitle)]
    .map((name) => normalizeFleetCertificateDocumentName(name, vesselLabels)).filter(Boolean)))
    .sort((left, right) => left.localeCompare(right, 'fr')), [certificates, documentNames, vesselLabels]);
  const [vesselId, setVesselId] = useState(() => String(vessels.find((vessel) => vessel.id === initialVesselId)?.id ?? vessels[0]?.id ?? ''));
  const [categoryKey, setCategoryKey] = useState(initialCategoryKey ?? '');
  const [documentTitle, setDocumentTitle] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const selectedVessel = vessels.find((vessel) => String(vessel.id) === vesselId);
  const categories = documentCategories(catalog, selectedVessel);
  const selectedCategory = categories.find((category) => category.key === categoryKey);
  const canonicalTitle = normalizeFleetCertificateDocumentName(documentTitle, vesselLabels);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVessel || !selectedCategory || saving) return;
    setFormError('');
    setSaving(true);
    try {
      await onSave({
        companyId: selectedVessel.companyId, vesselId: selectedVessel.id,
        vesselName: selectedVessel.name, vesselAcronym: selectedVessel.acronym,
        categoryKey: selectedCategory.key, categoryLabel: selectedCategory.label,
        documentTitle: canonicalTitle, issuedOn, expiresOn,
      }, selectedFile?.size ? selectedFile : null);
      onClose();
    }
    catch (caught) { setFormError(caught instanceof Error ? caught.message : 'Impossible d’ajouter cette ligne.'); }
    finally { setSaving(false); }
  }
  const hasFile = selectedFile !== null;
  const finalFileName = hasFile && selectedVessel && canonicalTitle && issuedOn
    ? buildFleetCertificateFileName({ vesselName: selectedVessel.name, documentTitle: canonicalTitle }, issuedOn, selectedFile.name)
    : '';
  return <Modal title="Ajouter un document" onClose={onClose}><form className="fcx-form" onSubmit={submit}>
    <div className="fcx-form-grid">
      <label>Navire<select name="vesselId" onChange={(event) => { setVesselId(event.target.value); setCategoryKey(''); }} required value={vesselId}>
        {!vessels.length && <option value="">Aucun navire disponible</option>}
        {vessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{getFleetCertificateVesselLabel(vessel.name)}</option>)}
      </select></label>
      <label>Catégorie<select disabled={!categories.length} name="category" onChange={(event) => setCategoryKey(event.target.value)} required value={selectedCategory?.key ?? ''}>
        <option disabled value="">{categories.length ? 'Sélectionner une catégorie' : 'Aucune catégorie active'}</option>
        {categories.map((category) => <option key={category.key} value={category.key}>{category.parentKey ? `↳ ${category.label}` : category.label}</option>)}
      </select></label>
    </div>
    <label>Nom du document<input aria-label="Nom du document" list="fleet-certificate-document-names" name="title" onChange={(event) => setDocumentTitle(event.target.value)} placeholder="Ex. Certificat de Franc-Bord" required value={documentTitle} /><datalist id="fleet-certificate-document-names">{suggestedNames.map((name) => <option key={name} value={name} />)}</datalist><small className="fcx-field-help">Choisissez un nom existant ou saisissez-en un nouveau.</small></label>
    <div className="fcx-form-grid"><label>Date d’émission{hasFile ? '' : ' (facultative)'}<input name="issued" onChange={(event) => { const value = event.target.value; setIssuedOn(value); setExpiresOn(getDefaultFleetCertificateExpiryDate(value)); }} required={hasFile} type="date" value={issuedOn} /></label><label>Date d’échéance (facultative)<input aria-label="Date d’échéance (facultative)" min={issuedOn || undefined} name="expires" onChange={(event) => setExpiresOn(event.target.value)} type="date" value={expiresOn} /></label></div>
    {finalFileName && <p className="fcx-file-name-preview"><FileText size={16} /><span>Nom final du fichier<strong>{finalFileName}</strong></span></p>}
    <label className="fcx-drop"><UploadCloud size={22} /><span>Pièce jointe facultative · PDF, image ou Excel · 50 Mo maximum</span><input accept=".pdf,.png,.jpg,.jpeg,.xlsx" aria-label="Pièce jointe facultative" name="file" onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} type="file" /></label>
    <p className="fcx-field-help">Sans pièce jointe, une ligne « Manquant » sera créée et le fichier pourra être ajouté plus tard.</p>
    {formError ? <p className="fcx-form-error" role="alert">{formError}</p> : null}
    <footer><button disabled={saving} onClick={onClose} type="button">Annuler</button><button className="fcx-primary" disabled={saving || !selectedCategory} type="submit"><FilePlus2 size={16} /> {saving ? 'Ajout…' : hasFile ? 'Ajouter le document' : 'Ajouter la ligne'}</button></footer>
  </form></Modal>;
}

function RenewalForm({ certificate, onClose, onSave }: { certificate: FleetCertificateRecord; onClose: () => void; onSave: (form: FormData) => Promise<void> }) {
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('document.pdf');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setFormError(''); setSaving(true);
    try {
      if (!selectedFile) throw new Error('Sélectionnez un document.');
      const form = new FormData(event.currentTarget);
      form.set('file', selectedFile);
      await onSave(form);
      if (mounted.current) onClose();
    }
    catch (caught) { if (mounted.current) setFormError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer le document.'); }
    finally { if (mounted.current) setSaving(false); }
  }
  const finalFileName = issuedOn ? buildFleetCertificateFileName(certificate, issuedOn, fileName) : '';
  const firstDocument = !certificate.storagePath;
  return <Modal title={firstDocument ? 'Ajouter le document' : 'Renouveler le certificat'} onClose={onClose}><form className="fcx-form" onSubmit={submit}>
    <p className="fcx-form-context"><RefreshCw size={16} /> {certificate.vesselName} · {certificate.documentTitle}</p>
    <div className="fcx-form-grid"><label>Date d’émission<input name="issued" onChange={(event) => { const value = event.target.value; setIssuedOn(value); setExpiresOn(getDefaultFleetCertificateExpiryDate(value)); }} required type="date" value={issuedOn} /></label><label>Nouvelle échéance (facultative)<input aria-label="Nouvelle échéance (facultative)" min={issuedOn || undefined} name="expires" onChange={(event) => setExpiresOn(event.target.value)} type="date" value={expiresOn} /></label></div>
    {finalFileName && <p className="fcx-file-name-preview"><FileText size={16} /><span>Nom final du fichier<strong>{finalFileName}</strong></span></p>}
    <label>Note de renouvellement<textarea name="notes" rows={3} /></label>
    <label className="fcx-drop"><UploadCloud size={22} /><span>Nouveau certificat signé</span><input accept=".pdf,.png,.jpg,.jpeg,.xlsx" aria-required="true" name="file" onChange={(event) => { const file = event.target.files?.[0] || null; setSelectedFile(file); setFileName(file?.name || 'document.pdf'); }} type="file" /></label>
    {formError ? <p className="fcx-form-error" role="alert">{formError}</p> : null}
    <footer><button onClick={onClose} type="button">Annuler</button><button className="fcx-primary" disabled={saving} type="submit"><RefreshCw size={16} /> {saving ? 'Enregistrement…' : firstDocument ? 'Ajouter le document' : 'Enregistrer la nouvelle version'}</button></footer>
  </form></Modal>;
}

function DocumentMetadataForm({ certificate, certificates, documentNames, vessels, catalog, providers, onClose, onSave }: DocumentFormCatalogProps & {
  certificate: FleetCertificateRecord;
  providers: FleetServiceProvider[];
  onSave: (input: UpdateFleetCertificateDocumentMetadataInput) => Promise<void>;
}) {
  const vesselLabels = useMemo(() => vessels.flatMap((item) => [item.name, item.acronym]), [vessels]);
  const suggestedNames = useMemo(() => Array.from(new Set([...documentNames, ...certificates.map((item) => item.documentTitle)]
    .map((name) => normalizeFleetCertificateDocumentName(name, vesselLabels)).filter(Boolean)))
    .sort((left, right) => left.localeCompare(right, 'fr')), [certificates, documentNames, vesselLabels]);
  const [vesselId, setVesselId] = useState(String(certificate.vesselId || ''));
  const [categoryKey, setCategoryKey] = useState(certificate.categoryKey);
  const [documentTitle, setDocumentTitle] = useState(certificate.documentTitle);
  const [preferredProviderId, setPreferredProviderId] = useState(certificate.preferredProviderId ?? null);
  const [issuedOn, setIssuedOn] = useState(certificate.issuedOn);
  const [expiresOn, setExpiresOn] = useState(certificate.expiresOn);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const selectedVessel = vessels.find((vessel) => vessel.companyId === certificate.companyId && String(vessel.id) === vesselId);
  const categories = documentCategories(catalog, selectedVessel);
  const currentCategory = catalog.find((category) => category.companyId === certificate.companyId
    && category.vesselType === selectedVessel?.vesselType && category.key === certificate.categoryKey);
  if (selectedVessel?.id === certificate.vesselId && !categories.some((category) => category.key === certificate.categoryKey)) {
    categories.unshift(currentCategory ?? { key: certificate.categoryKey, label: certificate.categoryLabel });
  }
  const selectedCategory = categories.find((category) => category.key === categoryKey);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVessel || !selectedCategory || saving) return;
    setFormError('');
    setSaving(true);
    try {
      await onSave({
        certificateId: certificate.id,
        ...(preferredProviderId === (certificate.preferredProviderId ?? null) ? {} : { preferredProviderId }),
        vesselId: selectedVessel.id,
        categoryKey: selectedCategory.key,
        categoryLabel: selectedCategory.label,
        documentTitle: normalizeFleetCertificateDocumentName(documentTitle, vesselLabels),
        issuedOn,
        expiresOn,
      });
      onClose();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Impossible de modifier les informations.');
    } finally {
      setSaving(false);
    }
  }

  return <Modal title="Modifier les informations" onClose={onClose}><form className="fcx-form" onSubmit={submit}>
    <p className="fcx-form-context"><FileText size={16} /> {certificate.storagePath ? `Version v${certificate.currentVersionNo} · ${certificate.fileName || certificate.documentTitle}` : 'Aucun fichier joint'}</p>
    <div className="fcx-form-grid">
      <label>Navire<select name="vesselId" onChange={(event) => { setVesselId(event.target.value); setCategoryKey(''); }} required value={selectedVessel ? vesselId : ''}>
        {!selectedVessel && <option disabled value="">Sélectionner un navire</option>}
        {vessels.filter((vessel) => vessel.companyId === certificate.companyId).map((vessel) => <option key={vessel.id} value={vessel.id}>{vessel.name}</option>)}
      </select></label>
      <label>Catégorie<select disabled={!categories.length} name="category" onChange={(event) => setCategoryKey(event.target.value)} required value={selectedCategory?.key ?? ''}>
        <option disabled value="">{categories.length ? 'Sélectionner une catégorie' : 'Aucune catégorie active'}</option>
        {categories.map((category) => <option key={category.key} value={category.key}>{category.parentKey ? `↳ ${category.label}` : category.label}</option>)}
      </select></label>
    </div>
    <label>Nom du document<input aria-label="Nom du document" list="fleet-certificate-edit-document-names" onChange={(event) => setDocumentTitle(event.target.value)} required value={documentTitle} /><datalist id="fleet-certificate-edit-document-names">{suggestedNames.map((name) => <option key={name} value={name} />)}</datalist></label>
    <label>Prestataire
      <select aria-label="Prestataire" value={preferredProviderId ?? ''} onChange={(event) => setPreferredProviderId(Number(event.target.value) || null)}>
        <option value="">Aucun prestataire par défaut</option>
        {preferredProviderId !== null && !providers.some(item => item.id === preferredProviderId)
          && <option disabled value={preferredProviderId}>Prestataire indisponible</option>}
        {providers.map(item => <option key={item.id} value={item.id}>{item.name}{item.city && ` · ${item.city}`}</option>)}
      </select>
      <small className="fcx-field-help">Ce prestataire sera présélectionné pour les prochaines visites du document.</small>
    </label>
    <div className="fcx-form-grid">
      <label>Date d’émission<input onChange={(event) => setIssuedOn(event.target.value)} type="date" value={issuedOn} /></label>
      <label>Date d’échéance (facultative)<input aria-label="Date d’échéance (facultative)" min={issuedOn || undefined} onChange={(event) => setExpiresOn(event.target.value)} type="date" value={expiresOn} /><small className="fcx-field-help">Laissez vide pour une validité illimitée.</small></label>
    </div>
    {formError ? <p className="fcx-form-error" role="alert">{formError}</p> : null}
    <footer><button disabled={saving} onClick={onClose} type="button">Annuler</button><button className="fcx-primary" disabled={saving || !selectedCategory} type="submit"><Save size={16} /> {saving ? 'Enregistrement…' : 'Enregistrer'}</button></footer>
  </form></Modal>;
}

type FleetCertificateWorkspaceTab = 'findings' | 'deadlines' | 'visits' | 'preview';

function formatFileSize(value: number | null): string {
  if (!value) return 'Non renseignée';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} Ko`;
  return `${(value / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

function FleetCertificateDocumentPreview({
  canEdit,
  certificate,
  error,
  isLoading,
  onRenew,
  previewUrl,
  previewVersion,
}: {
  canEdit: boolean;
  certificate: FleetCertificateRecord | null;
  error: string;
  isLoading: boolean;
  onRenew: () => void;
  previewUrl: string;
  previewVersion: FleetCertificateVersion | null;
}) {
  if (!certificate) {
    return <div className="fcx-preview-empty"><FileCheck2 size={30} /><h3>Sélectionnez un document</h3><p>Cliquez sur une ligne ou sur son titre dans la bibliothèque pour l’afficher ici.</p></div>;
  }

  const isImage = certificate.mimeType.startsWith('image/');
  const canEmbed = isImage || certificate.mimeType === 'application/pdf' || certificate.fileName.toLowerCase().endsWith('.pdf');
  const hasFile = Boolean(certificate.storageBucket && certificate.storagePath);

  return <div className="fcx-document-preview">
    <section className="fcx-preview-stage" aria-label={`Aperçu de ${certificate.documentTitle}`}>
      <header>
        <span><FileText size={17} /><strong>{certificate.fileName || (certificate.status === 'pending_validation' ? 'Document reçu · À valider' : 'Aucun fichier joint')}</strong></span>
        {hasFile && !isLoading && !error && previewUrl && canEmbed && <a className="fcx-preview-open" href={previewUrl} target="_blank" rel="noopener noreferrer"
          title={`Aperçu de ${certificate.documentTitle}`} aria-label={`Ouvrir ${certificate.documentTitle} dans un nouvel onglet`}><ExternalLink size={16} /></a>}
      </header>
      <div>
        {!hasFile ? <div className="fcx-preview-status"><FilePlus2 /> {certificate.status === 'pending_validation' ? 'Document reçu, en attente de validation. Affichez sa version ci-dessous.' : 'Cette ligne ne contient pas encore de document.'}</div> : null}
        {isLoading ? <div className="fcx-preview-status"><RefreshCw className="spin" /> Chargement de l’aperçu…</div> : null}
        {hasFile && !isLoading && error ? <div className="fcx-preview-status is-error"><AlertCircle /> {error}</div> : null}
        {hasFile && !isLoading && !error && previewUrl && isImage ? <img alt={`Aperçu de ${certificate.documentTitle}`} src={previewUrl} /> : null}
        {hasFile && !isLoading && !error && previewUrl && canEmbed && !isImage ? <FleetCertificatePdfPreview key={previewUrl} url={previewUrl} title={certificate.documentTitle} /> : null}
        {hasFile && !isLoading && !error && previewUrl && !canEmbed ? <div className="fcx-preview-status"><FileText /> Ce format ne peut pas être prévisualisé. Téléchargez le fichier depuis sa ligne dans la bibliothèque.</div> : null}
      </div>
    </section>
    <aside className="fcx-preview-metadata">
      <div className="fcx-preview-metadata-head"><h3>{previewVersion ? 'Informations de la version affichée' : 'Informations du document'}</h3></div>
      <dl>
        <div><dt>Navire</dt><dd>{certificate.vesselName}</dd></div>
        <div><dt>Catégorie</dt><dd>{certificate.categoryLabel}</dd></div>
        <div><dt>Document</dt><dd>{certificate.documentTitle}</dd></div>
        <div><dt>Date d’émission</dt><dd>{formatDate(certificate.issuedOn)}</dd></div>
        <div><dt>Date d’échéance</dt><dd>{formatDate(certificate.expiresOn)}</dd></div>
        <div><dt>Version</dt><dd>{hasFile ? `v${certificate.currentVersionNo}${previewVersion?.status === 'pending_validation' ? ' · À valider' : previewVersion?.status === 'archived' ? ' · Archivée' : previewVersion?.status === 'rejected' ? ' · Refusée' : ' · Version actuelle'}` : 'Aucune version validée'}</dd></div>
        <div><dt>Fichier</dt><dd>{hasFile ? formatFileSize(certificate.fileSizeBytes) : 'Aucun fichier joint'}</dd></div>
      </dl>
      {!hasFile && canEdit && <button className="fcx-secondary" onClick={onRenew} type="button"><UploadCloud size={16} /> Ajouter un fichier</button>}
    </aside>
  </div>;
}

export function FleetCertificatesPage({ client, roles, showFleetRegistry = false, unified = showFleetRegistry }: FleetCertificatesPageProps) {
  const outlet = useOutletContext<AppShellOutletContext | undefined>();
  const [searchParams] = useSearchParams();
  const certificateParameter = Number(searchParams.get('certificate'));
  const linkedCertificateId = Number.isSafeInteger(certificateParameter) && certificateParameter > 0 ? certificateParameter : null;
  const openedCertificateLink = useRef<number | null>(null);
  const effectiveClient = client || outlet?.client || supabase;
  const effectiveRoles = roles || outlet?.roles || [];
  const manager = canManage(effectiveRoles);
  const [certificateRows, setCertificates] = useState<FleetCertificateRecord[]>([]);
  const [vessels, setVessels] = useState<FleetCertificateVessel[]>([]);
  const [categoryCatalog, setCategoryCatalog] = useState<FleetCertificateCatalogCategory[]>([]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const categoryIndex = useMemo(() => indexFleetCertificateCategories(categoryCatalog), [categoryCatalog]);
  const certificates = useMemo(() => certificateRows.map((certificate) => {
    const { category } = getFleetCertificateCategoryPath(certificate, categoryIndex);
    return category.label === certificate.categoryLabel ? certificate : { ...certificate, categoryLabel: category.label };
  }), [certificateRows, categoryIndex]);
  const [findings, setFindings] = useState<FleetCertificateFinding[]>([]);
  const [responsibles, setResponsibles] = useState<FleetFindingResponsible[]>([]);
  const [providers, setProviders] = useState<FleetServiceProvider[]>([]);
  const [visits, setVisits] = useState<FleetCertificateVisit[]>([]);
  const [documentNames, setDocumentNames] = useState<string[]>([]);
  const [selectedCertificateId, setSelectedCertificateId] = useState<number | null>(null);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<Set<number>>(() => new Set());
  const [selectedFindingId, setSelectedFindingId] = useState<number | null>(null);
  const [scopeVesselName, setScopeVesselName] = useState('');
  const [scopeVesselId, setScopeVesselId] = useState<number | null>(null);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const applyVesselScope = useCallback((name: string, id: number | null) => {
    setScopeVesselName(name);
    setScopeVesselId(id);
    setTimelineExpanded(Boolean(name));
  }, []);
  const [scopeCategoryKey, setScopeCategoryKey] = useState('');
  const [scopeCategoryLabel, setScopeCategoryLabel] = useState('');
  const [activeTab, setActiveTab] = useState<FleetCertificateWorkspaceTab>('findings');
  const [workspaceDialog, setWorkspaceDialog] = useState<Exclude<FleetCertificateWorkspaceTab, 'preview'> | null>(null);
  const [fleetRibbonTarget, setFleetRibbonTarget] = useState<HTMLDivElement | null>(null);
  const previewVisible = unified || activeTab === 'preview';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FleetLibraryStatus>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [preparedDownload, setPreparedDownload] = useState<{ client: SupabaseClient; url: string; fileName: string } | null>(null);
  const downloadUrl = useRef('');
  const releaseDownloadUrl = useCallback(() => {
    const url = downloadUrl.current;
    if (!url) return;
    downloadUrl.current = '';
    // A browser may still be opening the blob when the retry link is dismissed.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, []);
  useEffect(() => releaseDownloadUrl, [effectiveClient, releaseDownloadUrl]);
  const retryDownload = preparedDownload?.client === effectiveClient ? preparedDownload : null;
  const [modal, setModal] = useState<'finding' | 'finding-edit' | 'comment' | 'document' | 'metadata' | 'categories' | 'renewal' | 'report' | 'visit-target' | 'visit-document' | 'visit' | null>(null);
  const [documentDefaults, setDocumentDefaults] = useState<{ vesselId?: number | null; categoryKey?: string }>({});
  const [findingFormType, setFindingFormType] = useState<FleetFindingType | undefined>();
  const [formCertificateId, setFormCertificateId] = useState<number | null>(null);
  const formCertificate = modal === 'metadata' || modal === 'visit'
    ? certificates.find(item => item.id === formCertificateId) : undefined;
  const formProviders = useMemo(() => formCertificate
    ? providers.filter(provider => provider.companyId === formCertificate.companyId) : [], [formCertificate, providers]);
  const [visitVesselId, setVisitVesselId] = useState<number | null>(null);
  const [visitAction, setVisitAction] = useState<{ editId: number } | { cancel: FleetCertificateVisit } | null>(null);
  const visitRevision = useRef(0);
  const [comment, setComment] = useState('');
  const [progressDraft, setProgressDraft] = useState(0);
  const [isSavingFollowup, setIsSavingFollowup] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [versionToPreview, setVersionToPreview] = useState<{ certificateId: number; version: FleetCertificateVersion } | null>(null);
  const [renewalPreviewTarget, setRenewalPreviewTarget] = useState<{
    client: SupabaseClient; certificateId: number; versionId: number | null; origin: 'submitted' | 'existing'; loading: boolean; error: string;
  } | null>(null);
  const [pendingPreviewRetry, setPendingPreviewRetry] = useState(0);
  const [versionListRefresh, setVersionListRefresh] = useState(0);
  const previewIntent = useRef({ version: versionToPreview, target: renewalPreviewTarget });
  previewIntent.current = { version: versionToPreview, target: renewalPreviewTarget };
  const previewRequest = useRef(0);
  const pageMounted = useRef(true);
  const previewContext = useRef({ client: effectiveClient, certificateId: selectedCertificateId });
  previewContext.current = { client: effectiveClient, certificateId: selectedCertificateId };
  useEffect(() => {
    pageMounted.current = true;
    return () => { pageMounted.current = false; previewRequest.current += 1; };
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadKind, setUploadKind] = useState<FleetFindingAttachmentKind>('finding');

  const loadCatalog = useCallback(async (shouldApply: () => boolean = () => true) => {
    const [categories, fleet] = await Promise.all([
      fetchFleetCertificateCategories(effectiveClient),
      manager ? fetchFleetCertificateVessels(effectiveClient) : Promise.resolve([]),
    ]);
    if (!shouldApply()) return;
    setCategoryCatalog(categories);
    setVessels(fleet);
    setCatalogReady(true);
  }, [effectiveClient, manager]);

  const refreshVisits = useCallback(() => {
    const revision = ++visitRevision.current;
    void fetchFleetCertificateVisits(effectiveClient).then(rows => {
      if (revision === visitRevision.current) setVisits(rows);
    }).catch(() => {
      if (revision === visitRevision.current) setError('Impossible de mettre à jour les visites. Actualisez le calendrier.');
    });
  }, [effectiveClient]);

  useEffect(() => {
    const unsubscribe = onFleetCertificateVisitChange(refreshVisits);
    return () => { unsubscribe(); visitRevision.current++; };
  }, [refreshVisits]);

  const load = useCallback(async (shouldApply: () => boolean = () => true) => {
    const revision = visitRevision.current;
    const [loadedCertificates, loadedFindings, loadedResponsibles, loadedProviders, loadedVisits, loadedDocumentNames] = await Promise.all([
      fetchFleetCertificates(effectiveClient), fetchFleetCertificateFindings(effectiveClient), fetchFleetFindingResponsibles(effectiveClient),
      fetchFleetServiceProviders(effectiveClient), fetchFleetCertificateVisits(effectiveClient), fetchFleetCertificateDocumentNames(effectiveClient),
    ]);
    if (!shouldApply()) return;
    setCertificates(loadedCertificates); setFindings(loadedFindings); setResponsibles(loadedResponsibles);
    setProviders(loadedProviders); setDocumentNames(loadedDocumentNames);
    if (visitRevision.current === revision) setVisits(loadedVisits);
    setSelectedCertificateId((current) => current && loadedCertificates.some((item) => item.id === current) ? current : null);
    setSelectedDocumentIds((current) => new Set(Array.from(current).filter((id) => loadedCertificates.some((item) => item.id === id))));
    setSelectedFindingId((current) => current && loadedFindings.some((item) => item.id === current) ? current : null);
  }, [effectiveClient]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setCatalogReady(false);
    const shouldApply = () => active;
    void Promise.all([
      load(shouldApply).catch(() => active && setError('Impossible de charger les certificats et les écarts.')),
      loadCatalog(shouldApply).catch(() => undefined),
    ]).finally(() => active && setIsLoading(false));
    return () => { active = false; };
  }, [load, loadCatalog]);

  async function openCatalogModal(next: 'document' | 'metadata' | 'categories' | 'visit-target') {
    if (!manager || catalogLoading) return;
    if (catalogReady) {
      setModal(next);
      return;
    }
    setCatalogLoading(true);
    try {
      await loadCatalog();
      setModal(next);
    } catch {
      setError('Impossible de charger les navires et les catégories.');
    } finally {
      setCatalogLoading(false);
    }
  }

  function openVisitTarget() {
    setVisitVesselId(scopedVessel?.id ?? scopeVesselId);
    void openCatalogModal('visit-target');
  }

  function openDocumentForm(vesselName = scopeVesselName, categoryKey = scopeCategoryKey, vesselId = scopeVesselId) {
    const vessel = vessels.find((item) => item.id === vesselId) ?? vessels.find((item) => item.name === vesselName);
    setDocumentDefaults({ vesselId: vessel?.id ?? vesselId, categoryKey });
    void openCatalogModal('document');
  }

  async function updateCategory(input: SaveFleetCertificateCategoryInput) {
    const saved = await saveFleetCertificateCategory(effectiveClient, input);
    setCategoryCatalog((current) => [...current.filter((category) => category.id !== saved.id), saved]);
    if (scopeCategoryKey === saved.key && scopedCertificates.some((item) =>
      item.companyId === saved.companyId && (item.vesselType ?? 'maritime') === saved.vesselType)) {
      setScopeCategoryLabel(saved.label);
    }
  }

  async function addDocument(input: Omit<CreateFleetCertificateDocumentInput, 'file'>, file: File | null) {
    if (file) await createFleetCertificateDocument(effectiveClient, { ...input, file });
    else await createFleetCertificateLine(effectiveClient, input);
    await load();
    setMessage(file ? 'Document ajouté.' : 'Ligne de suivi ajoutée.');
  }
  useEffect(() => {
    if (!linkedCertificateId) {
      openedCertificateLink.current = null;
      return;
    }
    if (isLoading || openedCertificateLink.current === linkedCertificateId) return;
    openedCertificateLink.current = linkedCertificateId;
    const certificate = certificates.find((record) => record.id === linkedCertificateId);
    previewRequest.current += 1;
    setRenewalPreviewTarget(null);
    setSelectedCertificateId(certificate?.id || null);
    setSelectedFindingId(null);
    setVersionToPreview(null);
    setModal(null);
    if (unified && certificate) {
      applyVesselScope(certificate.vesselName, certificate.vesselId);
      setScopeCategoryKey('');
      setScopeCategoryLabel('');
    }
    setActiveTab(certificate ? 'preview' : 'findings');
  }, [applyVesselScope, certificates, isLoading, linkedCertificateId, unified]);
  const selectedCertificate = certificates.find((item) => item.id === selectedCertificateId) || null;
  const renewalPreview = renewalPreviewTarget?.client === effectiveClient && renewalPreviewTarget.certificateId === selectedCertificateId
    ? renewalPreviewTarget : null;
  const previewVersion = versionToPreview?.certificateId === selectedCertificateId ? versionToPreview.version : null;
  const previewPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (previewPanel.current) previewPanel.current.scrollTop = 0;
  }, [selectedCertificateId, previewVersion?.id]);
  const pendingPreviewUnresolved = selectedCertificate?.status === 'pending_validation' && !previewVersion;
  const previewCertificate = useMemo(() => selectedCertificate && previewVersion ? {
    ...selectedCertificate, storageBucket: previewVersion.storageBucket, storagePath: previewVersion.storagePath,
    fileName: previewVersion.normalizedFileName, originalFileName: previewVersion.originalFileName,
    mimeType: previewVersion.mimeType, fileSizeBytes: previewVersion.fileSizeBytes,
    issuedOn: previewVersion.issuedOn, expiresOn: previewVersion.expiresOn, currentVersionNo: previewVersion.versionNo,
  } : selectedCertificate, [previewVersion, selectedCertificate]);
  const findingsByCertificate = useMemo(() => {
    const groups = new Map<number, FleetCertificateFinding[]>();
    for (const finding of findings) {
      const entries = groups.get(finding.certificateId) ?? [];
      entries.push(finding);
      groups.set(finding.certificateId, entries);
    }
    for (const entries of groups.values()) entries.sort(compareFleetFindingsByTypeDueYearAndTitle);
    return groups;
  }, [findings]);
  const certificateFindings = selectedCertificateId === null ? [] : findingsByCertificate.get(selectedCertificateId) ?? [];
  const selectedFinding = certificateFindings.find((item) => item.id === selectedFindingId) || certificateFindings[0] || null;
  useEffect(() => { if (selectedFinding && selectedFinding.id !== selectedFindingId) setSelectedFindingId(selectedFinding.id); }, [selectedFinding, selectedFindingId]);
  useEffect(() => {
    setProgressDraft(selectedFinding?.progress || 0);
    setComment('');
  }, [selectedFinding?.id, selectedFinding?.progress]);
  useEffect(() => {
    if (renewalPreview || pendingPreviewUnresolved || !previewVisible || !previewCertificate || !previewCertificate.storageBucket || !previewCertificate.storagePath) {
      setPreviewUrl('');
      setPreviewError('');
      setIsPreviewLoading(false);
      return;
    }
    let cancelled = false;
    let copyUrl: string | undefined;
    setPreviewUrl('');
    setPreviewError('');
    setIsPreviewLoading(true);
    loadFleetCertificatePreview(effectiveClient, previewCertificate)
      .then((preview) => {
        if (cancelled) return;
        if (typeof preview === 'string') setPreviewUrl(preview);
        else {
          copyUrl = URL.createObjectURL(preview);
          setPreviewUrl(copyUrl);
        }
      })
      .catch((caught) => { if (!cancelled) setPreviewError(caught instanceof Error ? caught.message : 'Aperçu indisponible.'); })
      .finally(() => { if (!cancelled) setIsPreviewLoading(false); });
    return () => {
      cancelled = true;
      if (copyUrl) URL.revokeObjectURL(copyUrl);
    };
  }, [effectiveClient, previewCertificate, previewVisible, renewalPreview, pendingPreviewUnresolved]);

  const pendingCertificateId = selectedCertificate?.status === 'pending_validation' ? selectedCertificate.id : null;
  const pendingCertificateRevision = selectedCertificate?.updatedAt;
  useEffect(() => {
    if (!previewVisible || pendingCertificateId === null) return;
    const intent = previewIntent.current;
    if (intent.version?.certificateId === pendingCertificateId
      || intent.target?.client === effectiveClient && intent.target.certificateId === pendingCertificateId) return;
    const request = ++previewRequest.current;
    const current = () => request === previewRequest.current && previewContext.current.client === effectiveClient
      && previewContext.current.certificateId === pendingCertificateId;
    setRenewalPreviewTarget({ client: effectiveClient, certificateId: pendingCertificateId, versionId: null, origin: 'existing', loading: true, error: '' });
    void fetchFleetCertificateVersions(effectiveClient, pendingCertificateId).then(versions => {
      if (!current()) return;
      const pending = versions.filter(version => version.status === 'pending_validation').sort((left, right) => right.versionNo - left.versionNo)[0];
      if (!pending) throw new Error('Version reçue indisponible.');
      setVersionToPreview({ certificateId: pendingCertificateId, version: pending });
      setRenewalPreviewTarget(null);
    }).catch(() => {
      if (current()) setRenewalPreviewTarget({ client: effectiveClient, certificateId: pendingCertificateId, versionId: null, origin: 'existing', loading: false,
        error: 'La version reçue ne peut pas être affichée. Réessayez l’aperçu sans déposer à nouveau le fichier.' });
    });
  }, [effectiveClient, pendingCertificateId, pendingCertificateRevision, pendingPreviewRetry, previewVersion, previewVisible]);

  const active = useMemo(() => certificates.filter((item) => item.isActiveFleet), [certificates]);
  const certificateVessels = useMemo(() => {
    const catalogByName = new Map(vessels.map((vessel) => [vessel.name, vessel]));
    return Array.from(new Map(active.map((certificate) => [certificate.vesselName, {
      name: certificate.vesselName,
      id: certificate.vesselId,
      lengthOverall: catalogByName.get(certificate.vesselName)?.lengthOverall,
      assetKind: catalogByName.get(certificate.vesselName)?.assetKind,
    }])).values()).sort(compareFleetAssets);
  }, [active, vessels]);
  const openFindings = useMemo(() => findings.filter((item) => item.status !== 'closed'), [findings]);
  const openPrescriptionCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const { certificateId, findingType } of openFindings) {
      if (findingType === 'prescription') counts.set(certificateId, (counts.get(certificateId) ?? 0) + 1);
    }
    return counts;
  }, [openFindings]);
  const findingCountByCertificate = useMemo(() => {
    const counts = new Map<number, number>();
    openFindings.forEach((finding) => counts.set(finding.certificateId, (counts.get(finding.certificateId) || 0) + 1));
    return counts;
  }, [openFindings]);
  const filtered = useMemo(() => {
    const query = showFleetRegistry ? '' : search.trim().toLocaleLowerCase('fr');
    return active.filter(item => {
      if (query && !`${item.vesselName} ${item.documentTitle} ${item.categoryLabel}`.toLocaleLowerCase('fr').includes(query)) return false;
      if (statusFilter === 'expired') return getEffectiveFleetCertificateStatus(item) === 'expired';
      if (statusFilter === 'upcoming') {
        const days = daysFromToday(item.expiresOn);
        return days >= 0 && days <= 90;
      }
      return statusFilter !== 'actions' || findingCountByCertificate.has(item.id);
    });
  }, [active, findingCountByCertificate, search, showFleetRegistry, statusFilter]);
  const scopedVessel = vessels.find((item) => item.id === scopeVesselId)
    ?? vessels.find((item) => normalizeFleetName(item.name) === normalizeFleetName(scopeVesselName));
  const vesselCertificates = useMemo(() => {
    const scope = normalizeFleetName(scopeVesselName);
    return scope ? active.filter((item) => scopeVesselId !== null && item.vesselId !== null
      ? item.vesselId === scopeVesselId : normalizeFleetName(item.vesselName) === scope) : active;
  }, [active, scopeVesselId, scopeVesselName]);
  const scopedCertificates = useMemo(() => scopeCategoryKey
    ? vesselCertificates.filter((item) => isCertificateInCategoryScope(item, scopeCategoryKey, categoryIndex))
    : vesselCertificates, [categoryIndex, scopeCategoryKey, vesselCertificates]);
  const libraryVesselScope = useMemo(() => unified && scopedVessel && scopeVesselName
    ? { name: scopeVesselName, vesselId: scopedVessel.id }
    : undefined, [scopedVessel, scopeVesselName, unified]);
  const scopedCertificateIds = useMemo(
    () => new Set(scopedCertificates.map((item) => item.id)),
    [scopedCertificates],
  );
  const deadlineCertificates = useMemo(() => scopedCertificates
    .filter((item) => item.expiresOn && daysFromToday(item.expiresOn) <= 90)
    .sort((left, right) => left.expiresOn.localeCompare(right.expiresOn)), [scopedCertificates]);
  const selectedDocuments = useMemo(() => active.filter((item) => selectedDocumentIds.has(item.id)), [active, selectedDocumentIds]);
  const scopedOpenFindings = useMemo(
    () => openFindings.filter((item) => scopedCertificateIds.has(item.certificateId)),
    [openFindings, scopedCertificateIds],
  );
  const scopedVisits = useMemo(
    () => visits.filter((visit) => scopedCertificateIds.has(visit.certificateId)),
    [scopedCertificateIds, visits],
  );
  const workspaceFindings = selectedCertificate ? certificateFindings : scopedOpenFindings;
  const scopeLabel = scopeCategoryKey
    ? `${scopeVesselName} · ${scopeCategoryLabel}`
    : scopeVesselName || 'Toute la flotte';

  async function run(action: () => Promise<void>, success: string, reload = true) {
    setError(''); setMessage('');
    try { await action(); setMessage(success); if (reload) await load(); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Action impossible.'); }
  }

  function selectCertificate(certificate: FleetCertificateRecord, tab: FleetCertificateWorkspaceTab = 'preview') {
    if (unified && !vesselCertificates.some((item) => item.id === certificate.id)) {
      applyVesselScope(certificate.vesselName, certificate.vesselId);
      setScopeCategoryKey('');
      setScopeCategoryLabel('');
    }
    previewRequest.current += 1;
    setRenewalPreviewTarget(null);
    setSelectedCertificateId(certificate.id);
    setVersionToPreview(null);
    setSelectedFindingId(null);
    setActiveTab(tab);
  }

  function selectTimelineCertificate(certificate: FleetCertificateRecord) {
    if (unified && !scopeVesselName) {
      applyVesselScope(certificate.vesselName, certificate.vesselId);
    }
    if (scopeCategoryKey && !isCertificateInCategoryScope(certificate, scopeCategoryKey, categoryIndex)) {
      setScopeCategoryKey('');
      setScopeCategoryLabel('');
    }
    selectCertificate(certificate);
  }

  function previewFromLibrary(certificate: FleetCertificateRecord) {
    selectTimelineCertificate(certificate);
    if (previewPanel.current) {
      previewPanel.current.scrollTop = 0;
      previewPanel.current.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function openFindingDetails(certificate: FleetCertificateRecord, findingId: number) {
    if (selectedCertificateId !== certificate.id) selectCertificate(certificate, 'findings');
    setSelectedFindingId(findingId);
    if (unified) setWorkspaceDialog('findings');
  }

  function openFindingForm(certificate: FleetCertificateRecord, type?: FleetFindingType) {
    if (selectedCertificateId !== certificate.id) selectCertificate(certificate, 'findings');
    setFindingFormType(type);
    setModal('finding');
  }

  function previewFromWorkspace(certificate: FleetCertificateRecord) {
    selectCertificate(certificate);
    setWorkspaceDialog(null);
  }

  function clearDocumentSelectionForScope() {
    previewRequest.current += 1;
    setRenewalPreviewTarget(null);
    setSelectedCertificateId(null);
    setSelectedFindingId(null);
    setVersionToPreview(null);
    if (activeTab === 'preview') setActiveTab('findings');
  }

  function selectVesselScope(vesselName: string, vesselId: number | null = null) {
    const sameScope = normalizeFleetName(scopeVesselName) === normalizeFleetName(vesselName)
      && (vesselId === null || scopeVesselId === vesselId) && !scopeCategoryKey;
    if (sameScope && unified) {
      setTimelineExpanded(true);
      return;
    }
    applyVesselScope(sameScope ? '' : vesselName, sameScope ? null : vesselId);
    setScopeCategoryKey('');
    setScopeCategoryLabel('');
    clearDocumentSelectionForScope();
  }

  function selectCategoryScope(vesselName: string, categoryKey: string, categoryLabel: string, vesselId: number | null = null) {
    const clearCategory = scopeVesselName === vesselName && scopeCategoryKey === categoryKey && scopeVesselId === vesselId;
    if (scopeVesselName !== vesselName || scopeVesselId !== vesselId) applyVesselScope(vesselName, vesselId);
    setScopeCategoryKey(clearCategory ? '' : categoryKey);
    setScopeCategoryLabel(clearCategory ? '' : categoryLabel);
    clearDocumentSelectionForScope();
  }

  function resetScope() {
    applyVesselScope('', null);
    setScopeCategoryKey('');
    setScopeCategoryLabel('');
    clearDocumentSelectionForScope();
  }

  function toggleDocumentSelection(certificateId: number) {
    setSelectedDocumentIds((current) => {
      const next = new Set(current);
      if (next.has(certificateId)) next.delete(certificateId);
      else next.add(certificateId);
      return next;
    });
  }

  function toggleAllDocumentSelection(selected: boolean, certificateIds: number[]) {
    setSelectedDocumentIds((current) => {
      const next = new Set(current);
      for (const id of certificateIds) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function downloadDocuments(documents: FleetCertificateRecord[]) {
    setError('');
    setMessage('');
    setPreparedDownload(null);
    releaseDownloadUrl();
    const isCurrentClient = () => pageMounted.current && previewContext.current.client === effectiveClient;
    try {
      const { blob, fileName } = await prepareFleetCertificateDownload(effectiveClient, documents);
      if (!isCurrentClient()) return;
      const url = URL.createObjectURL(blob);
      releaseDownloadUrl();
      downloadUrl.current = url;
      setPreparedDownload({ client: effectiveClient, url, fileName });

      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.hidden = true;
      document.body.append(link);
      try { link.click(); } finally { link.remove(); }
    } catch (caught) {
      if (isCurrentClient()) setError(caught instanceof Error ? caught.message : 'Impossible de télécharger le document.');
    }
  }

  function deleteCertificate(certificate: FleetCertificateRecord) {
    if (!window.confirm(`Supprimer définitivement « ${certificate.documentTitle} » et toutes ses versions ?`)) return;
    void run(async () => {
      await deleteFleetCertificateDocuments(effectiveClient, [certificate.id]);
      setSelectedDocumentIds((current) => { const next = new Set(current); next.delete(certificate.id); return next; });
      if (selectedCertificateId === certificate.id) setSelectedCertificateId(null);
    }, 'Document supprimé.');
  }

  function renewCertificate(certificate: FleetCertificateRecord) {
    if (unified && selectedCertificateId !== certificate.id) selectCertificate(certificate);
    else {
      previewRequest.current += 1;
      setRenewalPreviewTarget(null);
      setSelectedCertificateId(certificate.id);
    }
    setModal('renewal');
  }

  function isPreviewContextCurrent(certificateId: number, request: number) {
    return previewRequest.current === request && previewContext.current.client === effectiveClient
      && previewContext.current.certificateId === certificateId;
  }

  async function showSubmittedVersion(certificateId: number, versionId: number, request: number) {
    const current = () => isPreviewContextCurrent(certificateId, request);
    if (!current()) return;
    setError('');
    setRenewalPreviewTarget({ client: effectiveClient, certificateId, versionId, origin: 'submitted', loading: true, error: '' });
    setVersionToPreview(null); setPreviewUrl(''); setActiveTab('preview');
    const [versions, refreshed] = await Promise.allSettled([
      fetchFleetCertificateVersions(effectiveClient, certificateId), load(current),
    ]);
    if (!current()) return;
    if (refreshed.status === 'rejected') setError('Le document a été reçu, mais la liste des certificats n’a pas pu être actualisée.');
    const submitted = versions.status === 'fulfilled' ? versions.value.find(version => version.id === versionId) : null;
    if (!submitted) {
      setRenewalPreviewTarget({ client: effectiveClient, certificateId, versionId, origin: 'submitted', loading: false,
        error: 'Le document a bien été reçu, mais sa version ne peut pas encore être affichée. Réessayez l’aperçu sans déposer à nouveau le fichier.' });
      return;
    }
    setVersionToPreview({ certificateId, version: submitted });
    setRenewalPreviewTarget(null);
  }

  async function submitRenewal(certificate: FleetCertificateRecord, form: FormData) {
    const request = ++previewRequest.current;
    let versionId: number;
    try {
      versionId = await submitFleetCertificateRenewal(effectiveClient, certificate, {
        issuedOn: String(form.get('issued')), expiresOn: String(form.get('expires')),
        notes: String(form.get('notes')), file: form.get('file') as File,
      });
    } catch (caught) {
      if (!(caught instanceof FleetCertificateRenewalReceiptError)) throw caught;
      if (isPreviewContextCurrent(certificate.id, request)) {
        setVersionListRefresh(current => current + 1);
        setModal(null); setActiveTab('preview'); setVersionToPreview(null); setPreviewUrl('');
        setMessage('Document reçu, en attente de validation.');
        setRenewalPreviewTarget({ client: effectiveClient, certificateId: certificate.id, versionId: null, origin: 'submitted', loading: false, error: caught.message });
      } else await refreshReceivedCertificates();
      return;
    }
    if (!isPreviewContextCurrent(certificate.id, request)) { await refreshReceivedCertificates(); return; }
    setVersionListRefresh(current => current + 1);
    setModal(null); setError('');
    setMessage(certificate.storagePath ? 'Nouvelle version reçue, en attente de validation.' : 'Document reçu, en attente de validation.');
    await showSubmittedVersion(certificate.id, versionId, request);
  }

  async function refreshReceivedCertificates() {
    const current = () => pageMounted.current && previewContext.current.client === effectiveClient;
    if (!current()) return;
    try {
      const receivedCertificates = await fetchFleetCertificates(effectiveClient);
      // Refresh the cache after a background deposit without selecting its
      // certificate, changing the active tab, or closing another open form.
      if (current()) setCertificates(receivedCertificates);
    } catch {
      if (current()) setError('Le document a été reçu, mais la liste des certificats n’a pas pu être actualisée.');
    }
  }

  function retrySubmittedPreview() {
    if (!renewalPreview || renewalPreview.loading) return;
    if (renewalPreview.origin === 'existing') { setRenewalPreviewTarget(null); setPendingPreviewRetry(current => current + 1); return; }
    if (renewalPreview.versionId === null) return;
    void showSubmittedVersion(renewalPreview.certificateId, renewalPreview.versionId, ++previewRequest.current);
  }

  async function generateReport(selection: FleetCertificateReportSelection) {
    const reportScope = resolveFleetCertificateReportSelection(active, findings, selection);
    setError('');
    setMessage('');
    try {
      const attachmentImages = selection.includeFindings
        ? await loadFleetFindingReportImages(effectiveClient, reportScope.findings)
        : {};
      const report = await generateFleetFindingReport({
        ...reportScope,
        attachmentImages,
        includeDocuments: selection.includeDocuments,
        includeFindings: selection.includeFindings,
      });
      downloadFleetFindingReport(report);
      setMessage('Rapport BBTM généré.');
    } catch (caught) {
      throw caught instanceof Error ? caught : new Error('Impossible de générer le rapport.');
    }
  }

  async function generateVisitReport(
    input: SaveFleetCertificateVisitInput,
    reportDate: string,
    includeSubjects: boolean,
  ) {
    const certificate = certificates.find((item) => item.id === input.certificateId);
    if (!certificate) throw new Error('Le document de la visite est introuvable.');
    const scopedFindings = findings.filter((finding) => finding.certificateId === certificate.id);
    const attachmentImages = includeSubjects
      ? await loadFleetFindingReportImages(effectiveClient, scopedFindings)
      : {};
    const report = await generateFleetCertificateVisitReport({
      certificate,
      visit: input,
      providers,
      findings: scopedFindings,
      attachmentImages,
      reportDate,
      includeSubjects,
    });
    downloadFleetCertificateVisitReport(report);
    setMessage('Planning des visites BBTM généré.');
  }

  async function submitFindingFollowup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFinding) return;
    const note = comment.trim();
    if (progressDraft === selectedFinding.progress && !note) return;
    setError('');
    setMessage('');
    setIsSavingFollowup(true);
    try {
      await saveFleetFindingFollowup(effectiveClient, selectedFinding.id, progressDraft, note);
      setComment('');
      setMessage('Suivi ajouté à l’historique.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible d’ajouter ce suivi.');
    } finally {
      setIsSavingFollowup(false);
    }
  }

  function renderWorkspace(tab: FleetCertificateWorkspaceTab) {
    return <>
    {tab === 'findings' ? <div className="fcx-command-actions">
      <header className="fcx-command-actions-head"><div><span>Pilotage du traitement</span><h2>{selectedCertificate ? selectedCertificate.documentTitle : 'Écarts & actions flotte'}</h2><p>{selectedCertificate ? `${selectedCertificate.vesselName} · ${selectedCertificate.categoryLabel}` : 'Constats, prescriptions et conditions à lever'}</p></div>{manager && selectedCertificate ? <button className="fcx-primary" onClick={() => openFindingForm(selectedCertificate)} type="button"><Plus size={16} /> Nouvel écart</button> : null}</header>
      <div className="fcx-finding-summary"><span><b>{workspaceFindings.filter((item) => item.status !== 'closed').length}</b> ouverts</span><span className="red"><b>{workspaceFindings.filter((item) => item.findingType === 'major_non_conformity' && item.status !== 'closed').length}</b> majeurs</span><span className="amber"><b>{workspaceFindings.filter(isOverdue).length}</b> en retard</span><span className="green"><b>{workspaceFindings.length ? Math.round(workspaceFindings.reduce((sum, item) => sum + item.progress, 0) / workspaceFindings.length) : 0}%</b> traités</span></div>
      {selectedCertificate ? <div className="fcx-finding-workspace"><div className="fcx-finding-list"><div className="fcx-finding-columns"><span>Écart</span><span>Échéance</span><span>Responsable</span><span>Avancement</span></div>{certificateFindings.map((finding) => <button className={selectedFinding?.id === finding.id ? 'selected' : ''} key={finding.id} onClick={() => setSelectedFindingId(finding.id)}><span className="fcx-finding-name"><i className={typeTone(finding.findingType)}>{typeShortLabel(finding.findingType)}</i><span><b>{finding.title}</b><small>{finding.reference} · {FLEET_FINDING_LABELS[finding.findingType]}</small></span></span><em className={isOverdue(finding) ? 'late' : ''}>{formatDate(finding.treatmentDueOn)}</em><span className="fcx-person"><UserRound size={14} />{finding.responsibleName}</span><span className="fcx-progress"><i><u style={{ width: `${finding.progress}%` }} /></i><small>{finding.progress}%</small></span></button>)}{!certificateFindings.length && <div className="fcx-empty"><CheckCircle2 /> Aucun écart rattaché à ce certificat.</div>}</div>
        <aside className="fcx-finding-detail">{selectedFinding ? <><header><div><span className={`fcx-badge ${typeTone(selectedFinding.findingType)}`}>{FLEET_FINDING_LABELS[selectedFinding.findingType]}</span><small>{selectedFinding.reference}</small><h2>{selectedFinding.title}</h2></div>{manager ? <div className="fcx-finding-actions"><button className="fcx-finding-edit" onClick={() => setModal('finding-edit')} type="button"><Pencil size={15} /> Modifier</button><button aria-label="Supprimer l’écart" title="Supprimer l’écart" onClick={() => window.confirm('Supprimer cet écart et ses preuves ?') && run(() => deleteFleetCertificateFinding(effectiveClient, selectedFinding.id), 'Écart supprimé.')} type="button"><Trash2 size={17} /></button></div> : null}</header><p className="fcx-description">{selectedFinding.description}</p>{selectedFinding.correctiveAction ? <section className="fcx-corrective-preview"><h3>Action corrective</h3><div dangerouslySetInnerHTML={{ __html: sanitizeFleetFindingActionHtml(selectedFinding.correctiveAction) }} /></section> : null}
          <div className="fcx-detail-grid"><label>État<select value={selectedFinding.status} onChange={(event) => run(() => updateFleetCertificateFinding(effectiveClient, selectedFinding.id, { status: event.target.value as FleetFindingStatus }), 'État mis à jour.')}><option value="declared">À affecter</option><option value="assigned">Assigné</option><option value="in_progress">En cours</option><option value="pending_validation">À valider</option><option value="closed">Clôturé</option></select></label><label>Responsable<select value={selectedFinding.responsiblePersonId || ''} onChange={(event) => { const id = Number(event.target.value) || null; const person = responsibles.find((item) => item.id === id); run(() => updateFleetCertificateFinding(effectiveClient, selectedFinding.id, { responsiblePersonId: id, responsibleName: person?.name || 'Non assigné' }), 'Responsable mis à jour.'); }}><option value="">Non assigné</option>{responsibles.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label>Échéance<input type="date" value={selectedFinding.treatmentDueOn} onChange={(event) => run(() => updateFleetCertificateFinding(effectiveClient, selectedFinding.id, { treatmentDueOn: event.target.value }), 'Échéance mise à jour.')} /></label><label>Avancement <b>{progressDraft}%</b><input aria-label="Avancement" min="0" max="100" step="10" type="range" value={progressDraft} onChange={(event) => setProgressDraft(Number(event.target.value))} /><small className={progressDraft !== selectedFinding.progress ? 'fcx-progress-draft is-pending' : 'fcx-progress-draft'}>{progressDraft !== selectedFinding.progress ? unified ? 'À enregistrer avec « Commentaires »' : 'À enregistrer avec « Ajouter »' : 'Enregistré'}</small></label></div>
          <section className="fcx-evidence"><header><div><h3>Constat & preuves</h3><p>Photos ou documents liés à l’écart</p></div></header><div className="fcx-evidence-grid">{(['finding', 'treatment'] as FleetFindingAttachmentKind[]).map((kind) => <div key={kind}><strong>{kind === 'finding' ? 'Constat initial' : 'Preuve du traitement'}</strong>{selectedFinding.attachments.filter((item) => item.kind === kind).map((attachment) => <button key={attachment.id} onClick={() => run(() => openFleetFindingAttachment(effectiveClient, attachment), 'Pièce ouverte.')}><span className="fcx-thumb">{attachment.mimeType.startsWith('image/') ? <Image size={22} /> : <FileText size={22} />}</span><span><b>{attachment.originalFileName}</b><small>{formatDate(attachment.createdAt)}</small></span><ExternalLink size={14} /></button>)}<button className="fcx-add-proof" onClick={() => { setUploadKind(kind); fileInput.current?.click(); }}><Plus size={15} /> Ajouter {kind === 'finding' ? 'une pièce' : 'une preuve'}</button></div>)}</div><input ref={fileInput} hidden accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" type="file" onChange={(event) => { const file = event.target.files?.[0]; if (file) run(() => uploadFleetFindingAttachment(effectiveClient, selectedFinding, selectedCertificate.vesselAcronym, uploadKind, file), 'Pièce ajoutée.'); event.target.value = ''; }} /></section>
          <section className="fcx-followup"><h3>Suivi du traitement</h3>{unified ? <button className="fcx-secondary" onClick={() => setModal('comment')} type="button"><MessageSquare size={16} /> Commentaires</button> : <form onSubmit={submitFindingFollowup}><input aria-label="Note de suivi" onChange={(event) => setComment(event.target.value)} placeholder="Ajouter une note de suivi…" value={comment} /><button className="fcx-primary" disabled={isSavingFollowup || (progressDraft === selectedFinding.progress && !comment.trim())}><Plus size={15} /> {isSavingFollowup ? 'Ajout…' : 'Ajouter'}</button></form>}<div>{selectedFinding.events.map((event) => <p key={event.id}><i /><span><b>{event.note || FLEET_FINDING_STATUS_LABELS[selectedFinding.status]}</b><small><strong>{event.authorName}</strong> · {new Date(event.createdAt).toLocaleString('fr-FR')}</small></span></p>)}</div></section>
        </> : <div className="fcx-empty"><Flag /> Sélectionnez un écart.</div>}</aside></div> : <FleetCertificateFindingsByScope certificates={scopedCertificates} findings={scopedOpenFindings} formatDate={formatDate} isOverdue={isOverdue} onSelectFinding={(certificateId, findingId) => { const certificate = certificates.find((item) => item.id === certificateId); if (certificate) openFindingDetails(certificate, findingId); }} typeTone={typeTone} />}
    </div> : null}

    {tab === 'deadlines' ? <div className="fcx-deadline-workspace"><header><div><span>Échéances à venir</span><h2>Documents à renouveler</h2><p>Documents échus ou arrivant à échéance dans les 90 jours</p></div><strong>{deadlineCertificates.length}</strong></header><FleetCertificateDeadlinesByScope certificates={deadlineCertificates} daysFromToday={daysFromToday} formatDate={formatDate} onSelectDocument={previewFromWorkspace} /></div> : null}

    {tab === 'visits' ? <FleetCertificateVisitCalendar embedded canManage={manager} onSchedule={openVisitTarget}
      onEdit={editId => { setMessage(''); setVisitAction({ editId }); }}
      onCancel={cancel => { setMessage(''); setVisitAction({ cancel }); }}
      onSelectDocument={(certificateId) => {
        const certificate = certificates.find((item) => item.id === certificateId);
        if (certificate) previewFromWorkspace(certificate);
      }} visits={scopedVisits} /> : null}

    {tab === 'preview' ? <>{renewalPreview || pendingPreviewUnresolved ? <section className="fcx-preview-status" aria-label="Aperçu du document reçu">
        {!renewalPreview || renewalPreview.loading ? <p role="status">Document reçu. Chargement de sa nouvelle version…</p> : <p role="alert">{renewalPreview.error}</p>}
        {renewalPreview && !renewalPreview.loading && (renewalPreview.versionId !== null || renewalPreview.origin === 'existing') ? <button className="fcx-secondary" onClick={retrySubmittedPreview} type="button"><RefreshCw size={14} /> Réessayer l’aperçu</button> : null}
      </section> : <FleetCertificateDocumentPreview canEdit={manager && (!previewVersion || previewVersion.isCurrent)} certificate={previewCertificate} error={previewError} isLoading={isPreviewLoading}
        onRenew={() => selectedCertificate && renewCertificate(selectedCertificate)} previewUrl={previewUrl} previewVersion={previewVersion} />}
      {selectedCertificate ? <FleetCertificateVersionsPanel key={`${selectedCertificate.id}:${versionListRefresh}`} canValidate={manager} certificate={selectedCertificate} client={effectiveClient}
        onPreview={(version) => { previewRequest.current += 1; setRenewalPreviewTarget(null); setVersionToPreview({ certificateId: selectedCertificate.id, version }); }}
        onValidated={async () => { const certificateId = selectedCertificate.id; const request = ++previewRequest.current;
          const current = () => isPreviewContextCurrent(certificateId, request);
          await load(current);
          if (current()) { setVersionToPreview(null); setRenewalPreviewTarget(null); setMessage('Version validée et document disponible.'); }
        }} /> : null}
    </> : null}
    </>;
  }

  if (isLoading) return <main className="fcx-page fcx-loading"><RefreshCw className="spin" /> Chargement du registre certificats…</main>;

  function toggleLibraryVessel(name: string, id: number | null = null) {
    if (timelineExpanded && (id !== null && scopeVesselId !== null ? id === scopeVesselId : name === scopeVesselName)) {
      resetScope();
    } else {
      selectVesselScope(name, id);
    }
  }

  function renderBrowser(registry?: FleetNavigatorLibrary) {
    const LibraryBody = unified ? 'div' : Fragment;
    const LibraryFilters = unified && !registry ? 'details' : Fragment;
    const combined = registry && filterFleetLibraryAssets({
      assets: registry.assets, certificates: filtered, search, kind: registry.kind,
      includeArchived: registry.includeArchived, documentsOnly: statusFilter !== 'all',
    });
    const allDocuments = combined?.certificates ?? filtered;
    const scopedDocuments = unified && scopeVesselName
      ? allDocuments.filter(item => scopedCertificateIds.has(item.id))
      : allDocuments;
    const libraryCertificates = registry ? allDocuments : scopedDocuments;
    const libraryKey = registry?.kind ?? (unified ? `${scopeVesselId ?? ''}:${scopeVesselName}` : '');

    return <>
      {unified ? <FleetCertificateTimeline
        certificates={scopeVesselName ? vesselCertificates : allDocuments} fleetCertificates={allDocuments} vessels={vessels}
        visits={visits} openPrescriptionCounts={openPrescriptionCounts}
        selectedCategoryCertificateIds={scopeCategoryKey ? scopedCertificateIds : undefined}
        expanded={timelineExpanded} onExpandedChange={setTimelineExpanded}
        onSelectDocument={selectTimelineCertificate} onSelectVessel={selectVesselScope}
        selectedCertificateId={selectedCertificateId} selectedVesselName={scopeVesselName}
      /> : null}

      <section className={unified ? 'fcx-unified-grid' : 'fcx-workbench'}>
        <section aria-label={registry ? 'Navires et documents' : undefined}
          className={`fcx-library fcx-workbench-library${unified ? ' fcx-unified-library sp-panel' : ''}${registry ? ' fcx-combined-library' : ''}`}>
          <header>
            <div>
              <h2>{registry ? 'Navires et documents' : unified ? 'Documents' : 'Bibliothèque documentaire'}</h2>
              {registry ? <p>{scopedDocuments.length} document{scopedDocuments.length !== 1 ? 's' : ''}
                {scopeCategoryKey && ' dans cette catégorie'}{scopeVesselName && ` · ${scopeVesselName}`}
                {selectedDocuments.length > 0 && ` · ${selectedDocuments.length} sélectionné${selectedDocuments.length > 1 ? 's' : ''}`}</p>
                : <p>{libraryCertificates.length} document(s) affiché(s) · {selectedDocuments.length} sélectionné(s)</p>}
            </div>
            {registry && <button className="sp-button sp-button--secondary" type="button" onClick={() => {
              resetScope();
              setSearch('');
              setStatusFilter('all');
              registry.chooseKind('vessel');
              registry.setIncludeArchived(false);
            }}>Toute la flotte</button>}
          </header>
          <LibraryBody {...(unified ? { className: 'fcx-unified-library-body' } : {})}>
            {unified && !registry && scopeVesselName ? <div className="fcx-workspace-scope"><span>Périmètre&nbsp;: <strong>{scopeLabel}</strong></span><button onClick={resetScope} type="button">Toute la flotte</button></div> : null}
            {unified && !registry ? <div className="fcx-library-controls"><label className="fcx-certificate-vessel-filter"><Ship size={16} aria-hidden="true" /> <select aria-label="Périmètre navire" onChange={(event) => {
                const vessel = certificateVessels.find((item) => item.name === event.target.value);
                if (vessel) selectVesselScope(vessel.name, vessel.id);
                else resetScope();
              }} value={scopeVesselName}>
                <option value="">Toute la flotte</option>
                {certificateVessels.map((vessel) => <option key={vessel.name} value={vessel.name}>{getFleetCertificateVesselLabel(vessel.name)}</option>)}
              </select></label></div> : null}
            <LibraryFilters {...(unified && !registry ? { className: 'fcx-unified-filter-disclosure' } : {})}>
              {unified && !registry ? <summary>Filtrer les documents</summary> : null}
              <FleetLibraryFilters registry={registry} search={search} status={statusFilter} onClearScope={resetScope}
                onSearch={term => {
                  if (registry && scopeVesselName) resetScope();
                  setSearch(term);
                }}
                onStatus={status => {
                  if (registry && scopeVesselName) resetScope();
                  setStatusFilter(status);
                }} />
            </LibraryFilters>
            {registry?.isLoading && !registry.assets.length && <p className="fcx-asset-empty" role="status">Chargement des fiches…</p>}
            <FleetCertificateLibraryTree
              assets={combined?.assets} onOpenProfile={registry?.openProfile} onClearScope={registry ? resetScope : undefined}
              selectionScope={registry && scopeVesselName ? scopedCertificateIds : undefined}
              previewDownload={previewVisible && previewVersion ? previewCertificate : null}
              key={`${search}|${statusFilter}|${libraryKey}`}
              canManage={manager} categoryIndex={categoryIndex} certificates={libraryCertificates} compact={unified} vesselScope={libraryVesselScope}
              findingCountByCertificate={findingCountByCertificate} findingsByCertificate={unified ? findingsByCertificate : undefined} formatDate={formatDate}
              onAddDocument={unified && manager ? openDocumentForm : undefined}
              onAddFinding={unified && manager ? (certificate) => openFindingForm(certificate, 'prescription') : undefined}
              onClearSelection={unified ? () => setSelectedDocumentIds(new Set()) : undefined}
              onDelete={deleteCertificate} onDownload={(certificate) => downloadDocuments([certificate])} onDownloadSelected={() => downloadDocuments(selectedDocuments)}
              onOpenFinding={unified ? openFindingDetails : undefined} onRenew={renewCertificate}
              onEdit={manager ? (certificate) => { setFormCertificateId(certificate.id); void openCatalogModal('metadata'); } : undefined}
              onSchedule={(certificate) => { setFormCertificateId(certificate.id); setModal('visit'); }}
              onSelect={unified ? previewFromLibrary : selectCertificate} onSelectCategory={selectCategoryScope}
              onSelectVessel={registry ? toggleLibraryVessel : selectVesselScope}
              onToggleAllSelection={unified ? toggleAllDocumentSelection : undefined} onToggleSelection={toggleDocumentSelection}
              revealMatches={Boolean(search.trim()) || statusFilter !== 'all'}
              selectedCertificateId={selectedCertificateId} selectedDocumentIds={selectedDocumentIds} selectedScopeCategoryKey={scopeCategoryKey} selectedScopeVesselName={scopeVesselName}
            />
          </LibraryBody>
        </section>

        {unified ? <section className="fcx-workspace-card fcx-unified-workspace sp-panel">
          <header className="fcx-unified-preview-heading"><h2>Prévisualisation</h2></header>
          <div ref={previewPanel} className="fcx-workspace-panel">{renderWorkspace('preview')}</div>
        </section> : <section className="fcx-workspace-card">
          <div aria-label="Navigation du suivi documentaire" className="fcx-workspace-tabs" role="tablist">
            <button aria-selected={activeTab === 'findings'} className={activeTab === 'findings' ? 'active' : ''} onClick={() => setActiveTab('findings')} role="tab">Pilotage du traitement</button>
            <button aria-selected={activeTab === 'deadlines'} className={activeTab === 'deadlines' ? 'active' : ''} onClick={() => setActiveTab('deadlines')} role="tab">Échéances à venir</button>
            <button aria-selected={activeTab === 'visits'} className={activeTab === 'visits' ? 'active' : ''} onClick={() => setActiveTab('visits')} role="tab">Visites prestataires</button>
            <button aria-selected={activeTab === 'preview'} className={activeTab === 'preview' ? 'active' : ''} onClick={() => setActiveTab('preview')} role="tab">Aperçu du document</button>
          </div>
          <div className="fcx-workspace-scope"><span>Périmètre&nbsp;: <strong>{scopeLabel}</strong></span>{scopeVesselName ? <button onClick={resetScope} type="button">Afficher toute la flotte</button> : null}</div>

          <div className="fcx-workspace-panel" role="tabpanel">
            {renderWorkspace(activeTab)}
          </div>
        </section>}
      </section>
    </>;
  }

  return <main className={unified ? 'fcx-page fcx-unified-page' : 'fcx-page'}>
    {!visitAction && (error || message || retryDownload) && <div className={`fcx-toast ${error ? 'is-error' : ''}`}>
      <div>
        <span role={error ? 'alert' : 'status'}>{error || message || 'Téléchargement demandé.'}</span>
        {!error && !message && retryDownload && <a href={retryDownload.url} download={retryDownload.fileName}>Relancer le téléchargement</a>}
      </div>
      <button aria-label="Fermer la notification" onClick={() => {
        setError(''); setMessage(''); setPreparedDownload(null); releaseDownloadUrl();
      }} type="button"><X size={16} /></button>
    </div>}
    <header className="fcx-hero fcx-compact-hero"><div>{!unified ? <span className="fcx-eyebrow">CONFORMITÉ · FLOTTE</span> : null}<h1>Certificats flotte</h1>{!unified ? <p>Bibliothèque, échéances, visites et traitement documentaire dans un espace unique.</p> : null}</div></header>
    <ModuleRibbon ariaLabel="Menu des certificats flotte" className="fcx-certificates-ribbon" singleRow>
      {showFleetRegistry ? <div ref={setFleetRibbonTarget} style={{ display: 'contents' }} /> : null}
      <ModuleRibbonGroup label="Gestion documentaire">
        {manager ? <ModuleRibbonCommand disabled={catalogLoading} icon={<FilePlus2 aria-hidden="true" size={22} />} label="Ajouter un document" onClick={() => openDocumentForm()} /> : null}
        {manager ? <ModuleRibbonCommand disabled={catalogLoading} icon={<FolderCog aria-hidden="true" size={22} />} label="Gérer les catégories" onClick={() => void openCatalogModal('categories')} /> : null}
        {manager ? <ModuleRibbonCommand disabled={catalogLoading} icon={<CalendarPlus aria-hidden="true" size={22} />} label="Programmer une visite" onClick={openVisitTarget} /> : null}
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Rapports">
        <ModuleRibbonCommand icon={<FileText aria-hidden="true" size={22} />} label="Générer un rapport" onClick={() => setModal('report')} />
      </ModuleRibbonGroup>
      {unified ? <ModuleRibbonGroup label="Suivi documentaire">
        <ModuleRibbonCommand icon={<Flag aria-hidden="true" size={22} />} label="Prescriptions" onClick={() => setWorkspaceDialog('findings')} />
        <ModuleRibbonCommand icon={<CalendarClock aria-hidden="true" size={22} />} label="Échéances" onClick={() => setWorkspaceDialog('deadlines')} />
        <ModuleRibbonCommand icon={<CalendarPlus aria-hidden="true" size={22} />} label="Visites prestataires" onClick={() => setWorkspaceDialog('visits')} />
      </ModuleRibbonGroup> : null}
    </ModuleRibbon>

    {showFleetRegistry ? <FleetNavigatorPanel
      client={effectiveClient} roles={effectiveRoles} ribbonTarget={fleetRibbonTarget}
      scopeVesselName={scopeVesselName} onSelectVessel={selectVesselScope} onClearScope={resetScope}
      renderLibrary={renderBrowser}
    /> : renderBrowser()}
    {workspaceDialog && !modal && !visitAction ? <AppDialog
      onClose={() => setWorkspaceDialog(null)} size="xl"
      title={{ findings: 'Prescriptions', deadlines: 'Échéances à venir', visits: 'Visites prestataires' }[workspaceDialog]}
    ><div className="fcx-workspace-panel fcx-workflow-dialog">{renderWorkspace(workspaceDialog)}</div></AppDialog> : null}
    {modal === 'finding' && selectedCertificate && <FindingForm
      certificate={selectedCertificate}
      initialType={findingFormType}
      onClose={() => setModal(null)}
      onOpenAttachment={(attachment) => openFleetFindingAttachment(effectiveClient, attachment)}
      onSave={async (values) => {
        setError(''); setMessage('');
        const person = responsibles.find((item) => item.id === values.responsibleId);
        const findingId = await createFleetCertificateFinding(effectiveClient, selectedCertificate.companyId, {
          certificateId: selectedCertificate.id,
          findingType: values.type,
          title: values.title,
          description: values.description,
          correctiveAction: values.correctiveAction,
          detectedOn: TODAY,
          treatmentDueOn: values.due,
          responsiblePersonId: values.responsibleId,
          responsibleName: person?.name,
        });
        try {
          for (const file of values.correctiveActionFiles) {
            await uploadFleetFindingAttachment(effectiveClient, { companyId: selectedCertificate.companyId, id: findingId }, selectedCertificate.vesselAcronym, 'treatment', file);
          }
        } catch (caught) {
          await deleteFleetCertificateFinding(effectiveClient, findingId).catch(() => undefined);
          throw caught;
        }
        await load();
        setMessage('Écart créé.');
      }}
      responsibles={responsibles}
    />}
    {modal === 'finding-edit' && selectedCertificate && selectedFinding && <FindingForm
      certificate={selectedCertificate}
      finding={selectedFinding}
      onClose={() => setModal(null)}
      onOpenAttachment={(attachment) => openFleetFindingAttachment(effectiveClient, attachment)}
      onSave={async (values) => {
        setError(''); setMessage('');
        const person = responsibles.find((item) => item.id === values.responsibleId);
        await updateFleetCertificateFinding(effectiveClient, selectedFinding.id, {
          findingType: values.type,
          title: values.title,
          description: values.description,
          correctiveAction: values.correctiveAction,
          treatmentDueOn: values.due,
          responsiblePersonId: values.responsibleId,
          responsibleName: person?.name || 'Non assigné',
        });
        for (const file of values.correctiveActionFiles) {
          await uploadFleetFindingAttachment(effectiveClient, selectedFinding, selectedCertificate.vesselAcronym, 'treatment', file);
        }
        await load();
        setMessage('Écart modifié. L’historique est conservé.');
      }}
      responsibles={responsibles}
    />}
    {modal === 'comment' && selectedCertificate && selectedFinding ? <FindingCommentForm
      finding={selectedFinding}
      onClose={() => setModal(null)}
      onUpload={(file) => uploadFleetFindingAttachment(effectiveClient, selectedFinding, selectedCertificate.vesselAcronym, 'treatment', file)}
      onSave={async (note) => {
        await saveFleetFindingFollowup(effectiveClient, selectedFinding.id, progressDraft, note);
        setError(''); setMessage('Suivi ajouté à l’historique.');
        try { await load(); } catch { setError('Le commentaire est enregistré. La liste n’a pas pu être actualisée.'); }
      }}
    /> : null}
    {manager && modal === 'categories' && <FleetCertificateCategoryDialog
      categories={categoryCatalog} companyId={categoryCatalog[0]?.companyId ?? vessels[0]?.companyId}
      onClose={() => setModal(null)} onSave={updateCategory}
    />}
    {manager && (modal === 'document' || modal === 'visit-document') && <DocumentForm
      catalog={categoryCatalog} certificates={certificates} documentNames={documentNames}
      initialCategoryKey={modal === 'document' ? documentDefaults.categoryKey : undefined}
      initialVesselId={modal === 'document' ? documentDefaults.vesselId : visitVesselId}
      onClose={() => setModal(modal === 'visit-document' ? 'visit-target' : null)} onSave={addDocument}
      vessels={modal === 'visit-document' ? vessels.filter((vessel) => vessel.id === visitVesselId) : vessels}
    />}
    {manager && modal === 'metadata' && formCertificate && <DocumentMetadataForm
      catalog={categoryCatalog} certificate={formCertificate} certificates={certificates} documentNames={documentNames} providers={formProviders}
      onClose={() => setModal(null)} onSave={async (input) => {
        await updateFleetCertificateDocumentMetadata(effectiveClient, input);
        await load();
        setMessage('Informations du document mises à jour.');
      }} vessels={vessels}
    />}
    {modal === 'renewal' && selectedCertificate && <RenewalForm certificate={selectedCertificate} onClose={() => setModal(null)} onSave={(form) => submitRenewal(selectedCertificate, form)} />}
    {modal === 'report' && <FleetCertificateReportDialog certificates={active} findings={findings} initialVesselName={unified ? scopeVesselName : undefined} onClose={() => setModal(null)} onGenerate={generateReport} />}
    {manager && modal === 'visit-target' && <FleetCertificateVisitTargetForm
      certificates={active} vessels={vessels} initialVesselId={visitVesselId}
      onClose={() => setModal(null)}
      onSelect={(certificateId) => { setFormCertificateId(certificateId); setModal('visit'); }}
      onAddDocument={(vesselId) => { setVisitVesselId(vesselId); setModal('visit-document'); }}
    />}
    {manager && visitAction && 'cancel' in visitAction && <FleetCertificateVisitCancellation
      client={effectiveClient} visitId={visitAction.cancel.id} updatedAt={visitAction.cancel.updatedAt}
      documentTitle={visitAction.cancel.documentTitle} vesselName={visitAction.cancel.vesselName}
      scheduledStart={visitAction.cancel.scheduledStart} onClose={() => setVisitAction(null)}
      onCancelled={() => {
        setVisitAction(null);
        setVisits(current => current.filter(item => item.id !== visitAction.cancel.id));
        setError('');
        setMessage('Visite prestataire annulée.');
        refreshVisits();
      }}
    />}
    {manager && visitAction && 'editId' in visitAction && <FleetCertificateVisitEditor
      key={visitAction.editId} client={effectiveClient} visitId={visitAction.editId}
      onClose={() => setVisitAction(null)}
      onSaved={() => {
        setVisitAction(null);
        setError('');
        setMessage('Visite prestataire modifiée.');
        refreshVisits();
      }}
    />}
    {manager && modal === 'visit' && formCertificate && <FleetCertificateVisitForm
      certificate={formCertificate} providers={formProviders} onClose={() => setModal(null)} onExport={generateVisitReport}
      onSave={async input => {
        await saveFleetCertificateVisit(effectiveClient, input);
        setModal(null);
        setError('');
        setMessage('Visite prestataire programmée.');
        void load().catch(() => setError('Visite programmée. Actualisez le calendrier pour la voir.'));
      }}
    />}
  </main>;
}
