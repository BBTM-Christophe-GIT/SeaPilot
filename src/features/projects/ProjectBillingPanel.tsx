import './ProjectWorkspace.css';
import './ProjectBillingPanel.css';
import './projectBillingAttachmentStatus.css';
import BillingPeriodCalendar from './BillingPeriodCalendar';
import { ProjectPdfPreview } from './ProjectPdfPreview';
import { ProjectBillingRawLines } from './ProjectBillingRawLines';
import { billingReferenceScope, billingReferenceScopeLabel, fetchBillingReferences, saveBillingReference, type BillingReference } from './projectBillingReferences';
import {
  checkBillingAttachments,
  type BillingAttachmentCheck,
  type BillingAttachmentIssue,
} from './projectBillingAttachments';
import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetNames } from '../fleet/fleetDisplay';
import {
  CalendarRange,
  ChevronDown,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Fuel,
  PackageCheck,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Save,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { ServiceProviderEditorDialog } from '../serviceProviders/ServiceProviderEditorDialog';
import { ServiceProviderPicker } from '../serviceProviders/ServiceProviderPicker';
import {
  fetchServiceProviders,
  saveServiceProviderWithPrimarySpecialty,
  serviceProviderDraft,
  serviceProviderSpecialtyNames,
  serviceProviderTypeOptions,
  type ServiceProvider,
  type ServiceProviderDraft,
} from '../serviceProviders/serviceProviders';
import type { ProjectContractRecord, ProjectPlanningOccurrenceRecord, ProjectRecord, VesselRecord } from './projectQueries';
import { ServiceCatalogDialog } from './ProjectCatalogDialogs';
import { BillingServiceQuantityFields } from './BillingServiceQuantityFields';
import {
  resolveBillingServiceQuantity,
  billingExpenseAttachmentName,
  billingExpenseSpecialtyLabel,
  billingOperationKey,
  billingApplicableHire,
  contractHireModeForOperation,
  billingServicesTotal,
  billingLineTotal,
  billingServiceUsesDprs,
  billingRawLinesTotal,
  completeBillingDprs,
  countDailyOperations,
  defaultProjectClientReference,
  deleteProjectBillingService,
  deleteProjectBillingRawLine,
  deleteProjectBillingDocument,
  deleteProjectChargeableExpense,
  fetchProjectBillingData,
  fetchProjectBillingDprs,
  fetchProjectServiceCatalog,
  ensureProjectBillingPeriod,
  generateBillingExportPackage,
  missingBillingDates,
  saveProjectBillingPeriod,
  saveProjectBillingPdfSelection,
  saveProjectBillingService,
  saveProjectBillingRawLine,
  saveProjectServiceCatalogEntry,
  saveProjectChargeableExpense,
  replaceProjectBillingDocument,
  setProjectChargeableExpensePdfInclusion,
  signedProjectBillingDocumentUrl,
  uploadProjectBillingDocument,
  type BillingExpenseDraft,
  type BillingRawLineDraft,
  type BillingExportFormat,
  type BillingPeriodDraft,
  type BillingPeriodMode,
  type BillingServiceDraft,
  type ProjectBillingData,
  type ProjectBillingDpr,
  type ProjectBillingDocument,
  type ProjectBillingPeriod,
  type ProjectBillingService,
  type ProjectBillingRawLine,
  type ProjectChargeableExpense,
  type ProjectServiceCatalogEntry,
  type ProjectServiceCatalogDraft,
} from './projectBilling';

const EMPTY_DATA: ProjectBillingData = { periods: [], expenses: [], documents: [], services: [] };
const BILLING_UNIT_OPTIONS = ['Unité', 'm²', 'm³', 'L'];
const EXPANDED_BILLING_SECTIONS = { hire: true, expenses: true, services: true, raw: true, followup: true };
const ATTACHMENT_STATUS_LABELS: Record<BillingAttachmentCheck['status'], string> = {
  available: 'Disponible',
  missing: 'Fichier manquant',
  invalid: 'Fichier invalide',
  unavailable: 'Accès impossible',
  unverified: 'Non vérifié',
};

function attachmentProblemSummary(check: BillingAttachmentCheck): string | null {
  const message = check.message.replace(/\s+/g, ' ').trim();
  if (check.status === 'unavailable' && /Google Drive|connecteur SeaPilot/i.test(message)) {
    return null;
  }
  return message.match(/^.*?[.!?](?:\s|$)/)?.[0].trim() || message || ATTACHMENT_STATUS_LABELS[check.status];
}

interface BillingServiceLineDraft extends BillingServiceDraft {
  key: string;
  id?: number;
  catalogDefault?: boolean;
  quantityEdited?: boolean;
}

type ExpenseDocumentChange =
  | { action: 'replace'; document: ProjectBillingDocument; file: File }
  | { action: 'delete'; document: ProjectBillingDocument };

function serviceLineFromEntry(entry: ProjectServiceCatalogEntry, quantity = 0): BillingServiceLineDraft {
  return {
    key: `new-${entry.id}-${Date.now()}`,
    serviceCatalogId: entry.id,
    category: entry.category,
    descriptionHtml: entry.descriptionHtml,
    unitAmountHt: entry.unitAmountHt,
    quantity: entry.defaultQuantity ?? quantity,
    quantityMode: entry.quantityMode,
    quantityOperationTypes: [...(entry.quantityOperationTypes || [])],
    clientReference: entry.clientReference || '',
    quantityEdited: entry.defaultQuantity !== undefined,
  };
}

function serviceLineFromSaved(service: ProjectBillingService): BillingServiceLineDraft {
  return { ...service, key: `saved-${service.id}`, quantityEdited: true };
}

export interface ProjectBillingSectionVisibility {
  services: boolean;
  bbtm: boolean;
  billingElements: boolean;
  raw?: boolean;
}

const ALL_BILLING_SECTIONS: ProjectBillingSectionVisibility = {
  services: true,
  bbtm: true,
  billingElements: true,
  raw: true,
};

function currentMonth(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
}

function monthRange(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  return { start, end };
}

function money(value: number, currency = 'EUR'): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(value);
}

function billingDraft(project: ProjectRecord, period?: ProjectBillingPeriod): BillingPeriodDraft {
  return {
    periodMonth: period?.periodMonth.slice(0, 7) || currentMonth(),
    clientReference: period?.clientReference || defaultProjectClientReference(project),
    invoiceNumber: period?.invoiceNumber || '',
    invoiceIssuedOn: period?.invoiceIssuedOn || '',
    invoiceSentOn: period?.invoiceSentOn || '',
    paymentDueOn: period?.paymentDueOn || '',
    paidOn: period?.paidOn || '',
    amountHt: period?.amountHt || 0,
    comments: period?.comments || '',
    includeOperationsInPdf: period?.includeOperationsInPdf !== false,
    includeExpensesInPdf: period?.includeExpensesInPdf !== false,
    includeBbtmInPdf: period?.includeBbtmInPdf !== false,
    includeRawInPdf: period?.includeRawInPdf !== false,
    excludedOperationKeys: period?.excludedOperationKeys || [],
  };
}

function expenseDraft(periodMonth: string, expense?: ProjectChargeableExpense): BillingExpenseDraft {
  return {
    category: expense?.category || 'other',
    nature: expense?.nature || '',
    supplier: expense?.supplier || '',
    supplierSpecialties: expense?.supplierSpecialties || [],
    invoiceDate: expense?.invoiceDate || `${periodMonth}-01`,
    invoiceNumber: expense?.invoiceNumber || '',
    amountHt: expense?.amountHt || 0,
    amountTtc: expense?.amountTtc ?? null,
    currency: expense?.currency || 'EUR',
    quantity: expense?.quantity ?? null,
    unit: expense?.unit || '',
    comments: expense?.comments || '',
    dprReportId: expense?.dprReportId ?? null,
  };
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function ProjectBillingPanel({
  client,
  contract,
  initialMonth,
  isManager,
  operations,
  project,
  ribbonServiceCatalog,
  showMonthSelector = true,
  visibleSections = ALL_BILLING_SECTIONS,
  workspace = false,
  vessels = [],
}: {
  client: SupabaseClient;
  contract?: ProjectContractRecord;
  initialMonth?: string;
  isManager: boolean;
  operations: ProjectPlanningOccurrenceRecord[];
  project: ProjectRecord;
  ribbonServiceCatalog?: ProjectServiceCatalogEntry[];
  showMonthSelector?: boolean;
  visibleSections?: ProjectBillingSectionVisibility;
  workspace?: boolean;
  vessels?: VesselRecord[];
}) {
  const [expandedSections, setExpandedSections] = useState(EXPANDED_BILLING_SECTIONS);
  const [rawLinesDirty, setRawLinesDirty] = useState(false);
  const defaultMonth = initialMonth?.slice(0, 7) || currentMonth();
  const [data, setData] = useState<ProjectBillingData>(EMPTY_DATA);
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [periodDraft, setPeriodDraft] = useState<BillingPeriodDraft>(() => ({
    ...billingDraft(project),
    periodMonth: defaultMonth,
  }));
  const [expenseEditor, setExpenseEditor] = useState<{
    id?: number;
    billingMonth: string;
    draft: BillingExpenseDraft;
    files: File[];
    documentChanges: Record<number, ExpenseDocumentChange>;
  } | null>(null);
  const serviceInputs = useRef(new Map<string, HTMLSelectElement>());
  const [serviceProviders, setServiceProviders] = useState<ServiceProvider[]>([]);
  const [providerEditor, setProviderEditor] = useState<ServiceProviderDraft | null>(null);
  const [periodMode, setPeriodMode] = useState<BillingPeriodMode>('calendar-month');
  const [customStart, setCustomStart] = useState(`${currentMonth()}-01`);
  const [customEnd, setCustomEnd] = useState(monthRange(currentMonth()).end);
  const [vesselFilter, setVesselFilter] = useState('');
  const [dprAttempt, setDprAttempt] = useState(0);
  const [dprResult, setDprResult] = useState<{ request: object; rows: ProjectBillingDpr[] | null; error?: string }>();
  const [partialExport, setPartialExport] = useState<'preview' | 'download' | null>(null);
  const [completeMissingDays, setCompleteMissingDays] = useState(false);
  const [serviceCatalog, setServiceCatalog] = useState<ProjectServiceCatalogEntry[]>([]);
  const initializedServices = useRef('');
  const [serviceDrafts, setServiceDrafts] = useState<BillingServiceLineDraft[]>([]);
  const [serviceCatalogOpen, setServiceCatalogOpen] = useState(false);
  const [serviceCatalogMode, setServiceCatalogMode] = useState<'view' | 'create'>('view');
  const [exportFormat, setExportFormat] = useState<BillingExportFormat>('pdf');
  const [legacyReferenceScope, setLegacyReferenceScope] = useState<number | null>(null);
  const [references, setReferences] = useState<BillingReference[]>([]);
  const [referenceDrafts, setReferenceDrafts] = useState<Record<number, string>>({});
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [attachmentChecks, setAttachmentChecks] = useState<Record<number, BillingAttachmentCheck>>({});
  const [attachmentChecking, setAttachmentChecking] = useState(false);
  const [attachmentExportIssues, setAttachmentExportIssues] = useState<BillingAttachmentIssue[]>([]);
  const [attachmentExportType, setAttachmentExportType] = useState<'pdf' | 'zip'>('pdf');
  const attachmentCheckRevision = useRef(0);
  const attachmentCheckController = useRef<AbortController | null>(null);
  const [billingDataContext, setBillingDataContext] = useState<{ client: SupabaseClient; projectId: number } | null>(null);
  const contextRevision = useRef(0);
  const referenceContext = useRef<{ client: SupabaseClient; projectId: number } | null>({ client, projectId: project.id });
  const autoCreatedPeriodId = useRef<number | null>(null);
  const editedInvoiceFields = useRef(new Set<keyof BillingPeriodDraft>());
  const pendingPeriods = useRef(new Map<string, Promise<ProjectBillingPeriod>>());
  const referenceQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingReferences = useRef(new Map<string, { value: string; promise: Promise<void> }>());
  const referenceSaveCount = useRef(0);
  const [savingReference, setSavingReference] = useState(false);

  useEffect(() => {
    referenceContext.current = { client, projectId: project.id };
    return () => { referenceContext.current = null; };
  }, [client, project.id]);

  async function reload() {
    const revision = contextRevision.current;
    setBusy('load');
    setError('');
    try {
      const [billingData, catalog, savedReferences] = await Promise.all([
        fetchProjectBillingData(client, project.id),
        fetchProjectServiceCatalog(client),
        fetchBillingReferences(client, project.id),
      ]);
      if (revision !== contextRevision.current) return;
      setBillingDataContext({ client, projectId: project.id });
      setData(billingData);
      setServiceCatalog(catalog);
      setReferences(savedReferences);
    } catch (caught) {
      if (revision === contextRevision.current) setError(caught instanceof Error ? caught.message : 'La facturation est indisponible.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  useEffect(() => {
    contextRevision.current += 1;
    setBillingDataContext(null);
    pendingPeriods.current.clear();
    autoCreatedPeriodId.current = null;
    editedInvoiceFields.current.clear();
    const month = initialMonth?.slice(0, 7) || currentMonth();
    setData(EMPTY_DATA);
    setReferences([]);
    setReferenceDrafts({});
    setSelectedMonth(month);
    setExpandedSections(EXPANDED_BILLING_SECTIONS);
    setPeriodDraft({ ...billingDraft(project), periodMonth: month });
    const range = monthRange(month);
    setCustomStart(range.start);
    setCustomEnd(range.end);
    setPeriodMode('calendar-month');
    setCompleteMissingDays(false);
    initializedServices.current = '';
    setServiceDrafts([]);
    setRawLinesDirty(false);
    setExpenseEditor(null);
    void reload();
    void reloadServiceProviders();
    return () => { contextRevision.current += 1; };
  }, [initialMonth, project.id, client]);

  const selectedPeriod = data.periods.find((period) => period.periodMonth.startsWith(selectedMonth));
  useEffect(() => {
    if (selectedPeriod) {
      if (autoCreatedPeriodId.current === selectedPeriod.id) autoCreatedPeriodId.current = null;
      else setPeriodDraft(billingDraft(project, selectedPeriod));
      setLegacyReferenceScope(billingReferenceScope({ ...selectedPeriod, includeRawInPdf: selectedPeriod.includeRawInPdf !== false && (data.rawLines || []).some((line) => line.serviceDate.startsWith(selectedMonth)) }));
    }
  }, [selectedPeriod?.id]);
  const selectedPeriodId = selectedPeriod?.id;
  const calendarRange = monthRange(selectedMonth);
  const exportRange = periodMode === 'calendar-month' ? calendarRange : { start: customStart, end: customEnd };
  const periodExpenses = useMemo(() => {
    if (periodMode === 'calendar-month') {
      return data.expenses.filter((expense) => expense.billingPeriodId === selectedPeriodId);
    }
    if (!customStart || !customEnd || customEnd < customStart) return [];

    const startMonth = customStart.slice(0, 7);
    const endMonth = customEnd.slice(0, 7);
    const billingPeriodIds = new Set(data.periods.filter((period) => {
      const month = period.periodMonth.slice(0, 7);
      return month >= startMonth && month <= endMonth;
    }).map((period) => period.id));
    return data.expenses.filter((expense) => billingPeriodIds.has(expense.billingPeriodId)
      && expense.invoiceDate >= customStart && expense.invoiceDate <= customEnd);
  }, [customEnd, customStart, data.expenses, data.periods, periodMode, selectedPeriodId]);
  const periodExpenseIds = useMemo(() => new Set(periodExpenses.map((expense) => expense.id)), [periodExpenses]);
  // An attachment follows its expense, even when it was uploaded against an earlier billing month.
  const periodDocuments = useMemo(() => data.documents.filter((document) => document.chargeableExpenseId != null
    ? periodExpenseIds.has(document.chargeableExpenseId)
    : selectedPeriodId && document.billingPeriodId === selectedPeriodId), [data.documents, periodExpenseIds, selectedPeriodId]);
  const expenseDocuments = useMemo(() => periodDocuments.filter((document) => document.chargeableExpenseId !== null), [periodDocuments]);
  const expenseDocumentsKey = JSON.stringify(expenseDocuments);

  function stopAttachmentChecks() {
    attachmentCheckRevision.current += 1;
    attachmentCheckController.current?.abort();
    attachmentCheckController.current = null;
  }

  async function verifyAttachments() {
    stopAttachmentChecks();
    if (billingDataContext?.client !== client || billingDataContext.projectId !== project.id) return;
    const controller = new AbortController();
    attachmentCheckController.current = controller;
    const checkRevision = attachmentCheckRevision.current;
    const revision = contextRevision.current;
    setAttachmentChecking(true);
    try {
      const checks = await checkBillingAttachments(client, expenseDocuments, { signal: controller.signal, allowLocalDrive: true });
      if (controller.signal.aborted || checkRevision !== attachmentCheckRevision.current || revision !== contextRevision.current) return;
      setAttachmentChecks(Object.fromEntries(checks.map((check) => [check.documentId, check])));
    } catch (caught) {
      if (controller.signal.aborted || checkRevision !== attachmentCheckRevision.current || revision !== contextRevision.current) return;
      const detail = caught instanceof Error ? caught.message : 'La vérification des justificatifs est momentanément indisponible.';
      setAttachmentChecks(Object.fromEntries(expenseDocuments.map((document) => [document.id, {
        documentId: document.id, fileName: document.fileName, status: 'unavailable' as const, message: detail,
      }])));
    } finally {
      if (checkRevision === attachmentCheckRevision.current && revision === contextRevision.current) {
        attachmentCheckController.current = null;
        setAttachmentChecking(false);
      }
    }
  }

  useEffect(() => {
    setAttachmentChecks({});
    setAttachmentExportIssues([]);
    setAttachmentChecking(false);
    if (visibleSections.services && expenseDocuments.length) void verifyAttachments();
    return stopAttachmentChecks;
    // The document list and context identify exactly the files that may receive a result.
  }, [client, project.id, selectedMonth, expenseDocumentsKey, visibleSections.services, billingDataContext]);

  function recordExportAttachmentChecks(result: { attachmentIssues?: BillingAttachmentIssue[]; checkedDocumentIds?: number[] }) {
    if (!result.checkedDocumentIds?.length && !result.attachmentIssues?.length) return;
    const documents = new Map(expenseDocuments.map((document) => [document.id, document]));
    setAttachmentChecks((current) => {
      const updated = { ...current };
      for (const documentId of result.checkedDocumentIds || []) {
        const document = documents.get(documentId);
        if (document) updated[documentId] = { documentId, fileName: document.fileName, status: 'available', message: 'Justificatif disponible.' };
      }
      for (const issue of result.attachmentIssues || []) if (documents.has(issue.documentId)) updated[issue.documentId] = issue;
      return updated;
    });
  }
  const periodServices = useMemo(
    () => selectedPeriod
      ? data.services.filter((service) => service.billingPeriodId === selectedPeriod.id)
      : [],
    [data.services, selectedPeriod?.id],
  );
  const expenseTotal = periodExpenses.reduce((sum, expense) => sum + expense.amountHt, 0);
  const expenseTotalsByCurrency = new Map<string, number>();
  periodExpenses.forEach((expense) => expenseTotalsByCurrency.set(expense.currency, (expenseTotalsByCurrency.get(expense.currency) || 0) + expense.amountHt));
  const providerCategories = useMemo(
    () => Array.from(new Set(serviceProviders.map((provider) => provider.category).filter((category) => category !== 'Non classé'))).sort((left, right) => left.localeCompare(right, 'fr')),
    [serviceProviders],
  );
  const providerServiceTypes = useMemo(() => serviceProviderTypeOptions(serviceProviders), [serviceProviders]);
  const unitOptions = useMemo(
    () => Array.from(new Set([...BILLING_UNIT_OPTIONS, ...data.expenses.map((expense) => expense.unit).filter(Boolean)])),
    [data.expenses],
  );
  const vesselOptions = useMemo(
    () => Array.from(new Set(operations.map((operation) => operation.primaryVesselName).filter(Boolean))).sort(compareFleetNames),
    [operations],
  );
  const periodRawLines = useMemo(
    () => (data.rawLines || []).filter((line) => line.serviceDate >= exportRange.start && line.serviceDate <= exportRange.end),
    [data.rawLines, exportRange.start, exportRange.end],
  );
  const dprRange = project.projectCode.trim().toUpperCase() === 'P144' ? {
    start: exportRange.start < calendarRange.start ? exportRange.start : calendarRange.start,
    end: exportRange.end > calendarRange.end ? exportRange.end : calendarRange.end,
  } : exportRange;
  const dprRequest = useMemo(() => ({
    client, projectId: project.id, vesselFilter, attempt: dprAttempt, start: dprRange.start, end: dprRange.end,
    rangeStart: exportRange.start, rangeEnd: exportRange.end,
  }), [client, project.id, vesselFilter, dprAttempt, dprRange.start, dprRange.end, exportRange.start, exportRange.end]);
  const currentDprs = dprResult?.request === dprRequest ? dprResult : undefined;
  const dprsLoading = Boolean(exportRange.start && exportRange.end && exportRange.end >= exportRange.start && !currentDprs);
  const dprsFailed = currentDprs?.rows === null;
  const dprsAvailable = !!currentDprs?.rows;
  const dprs = currentDprs?.rows ?? [];
  const selectedOperation = operations.find((operation) => (
    (!vesselFilter || operation.primaryVesselName === vesselFilter)
    && operation.startsOn <= exportRange.end
    && operation.endsOn >= exportRange.start
  ));
  const selectedVesselName = vesselFilter
    || selectedOperation?.primaryVesselName
    || project.primaryVesselName
    || '';
  const periodDprs = dprs.filter((dpr) => dpr.reportDate >= exportRange.start && dpr.reportDate <= exportRange.end);
  const missingDates = dprsAvailable ? missingBillingDates(periodDprs, exportRange.start, exportRange.end) : [];
  const exportDprs = dprsAvailable && completeMissingDays
    ? completeBillingDprs(periodDprs, exportRange.start, exportRange.end, {
      vesselName: selectedVesselName,
      amountHt: null,
    })
    : periodDprs;
  const defaultServiceQuantity = countDailyOperations(periodDprs.filter((dpr) => !(selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys).includes(billingOperationKey(dpr))));
  const calculatedServiceDrafts = serviceDrafts.map((service) => ({
    ...service,
    missingDprs: !dprsAvailable && billingServiceUsesDprs(project, service),
    quantity: !dprsAvailable && billingServiceUsesDprs(project, service) ? service.quantity : resolveBillingServiceQuantity(service, {
      project, periodMonth: selectedMonth, startDate: exportRange.start, endDate: exportRange.end,
      dprs: periodDprs, monthlyDprs: dprs,
      excludedOperationKeys: selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys,
    }),
  }));
  const rawLinesForExport = periodRawLines;
  const referenceScope = billingReferenceScope({
    ...(selectedPeriod || periodDraft),
    includeRawInPdf: (selectedPeriod?.includeRawInPdf ?? periodDraft.includeRawInPdf) !== false
      && rawLinesForExport.length > 0,
  });
  const savedReference = references.find((reference) => reference.scope === referenceScope);
  const exportReference = referenceDrafts[referenceScope] ?? savedReference?.reference ?? (legacyReferenceScope === referenceScope || legacyReferenceScope === null ? selectedPeriod?.clientReference || periodDraft.clientReference : '');
  function storeReference(automatic = false): Promise<void> {
    if (!isManager || !exportReference.trim() || (automatic && referenceDrafts[referenceScope] === undefined)) return Promise.resolve();
    const value = exportReference.trim();
    const key = `${project.id}/${referenceScope}`;
    const pending = pendingReferences.current.get(key);
    if (pending?.value === value) return pending.promise;
    if (!pending && savedReference?.reference === value) return Promise.resolve();
    const revision = contextRevision.current;
    const projectId = project.id;
    const scope = referenceScope;
    referenceSaveCount.current += 1;
    setSavingReference(true);
    setError('');
    const request = referenceQueue.current.catch(() => undefined).then(async () => {
      await saveBillingReference(client, projectId, scope, value);
      const saved = await fetchBillingReferences(client, projectId);
      if (referenceContext.current?.client !== client || referenceContext.current.projectId !== projectId) return;
      setReferences(saved);
      if (revision === contextRevision.current) setMessage('Référence enregistrée automatiquement pour ce contenu.');
    }).catch((caught: unknown) => {
      if (revision === contextRevision.current) setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer la référence.');
      throw caught;
    }).finally(() => {
      if (pendingReferences.current.get(key)?.promise === request) pendingReferences.current.delete(key);
      referenceSaveCount.current -= 1;
      setSavingReference(referenceSaveCount.current > 0);
    });
    pendingReferences.current.set(key, { value, promise: request });
    referenceQueue.current = request;
    return request;
  }
  const serviceForExport: ProjectBillingService[] = calculatedServiceDrafts
    .filter((service) => !service.missingDprs && service.category.trim())
    .map((service) => ({
      id: service.id || 0,
      billingPeriodId: selectedPeriod?.id || 0,
      serviceCatalogId: service.serviceCatalogId,
      category: service.category,
      descriptionHtml: service.descriptionHtml,
      unitAmountHt: service.unitAmountHt,
      quantity: service.quantity,
      quantityMode: service.quantityMode,
      quantityOperationTypes: service.quantityOperationTypes,
      clientReference: service.clientReference,
      includeInPdf: true,
    }));

  useEffect(() => {
    let cancelled = false;
    setCompleteMissingDays(false);
    setPartialExport(null);
    setPreviewBlob(null);
    const { rangeStart, rangeEnd } = dprRequest;
    if (!rangeStart || !rangeEnd || rangeEnd < rangeStart) {
      setBusy(current => current === 'dprs' ? '' : current);
      return;
    }
    setBusy((current) => current || 'dprs');
    void fetchProjectBillingDprs(dprRequest.client, dprRequest.projectId, dprRequest.start, dprRequest.end, dprRequest.vesselFilter)
      .then((rows) => {
        if (!cancelled) setDprResult({ request: dprRequest, rows });
      })
      .catch((caught) => {
        if (!cancelled) setDprResult({ request: dprRequest, rows: null, error: caught instanceof Error ? caught.message : undefined });
      })
      .finally(() => {
        if (!cancelled) {
          setBusy((current) => current === 'dprs' ? '' : current);
        }
      });
    return () => { cancelled = true; };
  }, [dprRequest]);

  useEffect(() => {
    if (billingDataContext?.client !== client || billingDataContext.projectId !== project.id) return;
    // Initialize once per project and month so a saved or removed draft is not recreated.
    const key = `${project.id}/${selectedMonth}`;
    if (initializedServices.current === key) return;
    initializedServices.current = key;
    const savedCatalogIds = new Set(periodServices.map((service) => service.serviceCatalogId));
    setServiceDrafts([
      ...periodServices.map(serviceLineFromSaved),
      ...serviceCatalog
        .filter((entry) => entry.defaultProjectIds?.includes(project.id) && !savedCatalogIds.has(entry.id))
        .map((entry) => ({ ...serviceLineFromEntry(entry, defaultServiceQuantity), catalogDefault: true })),
    ]);
  }, [billingDataContext, client, defaultServiceQuantity, periodServices, project.id, selectedMonth, serviceCatalog]);

  useEffect(() => {
      setServiceDrafts((current) => current.map((service) => (
        service.id || service.quantityEdited || service.quantityMode !== undefined ? service : { ...service, quantity: defaultServiceQuantity }
      )));
  }, [defaultServiceQuantity]);

  function selectMonth(month: string) {
    if (!/^\d{4}-\d{2}$/.test(month.slice(0, 7))) return;
    setRawLinesDirty(false);
    contextRevision.current += 1;
    autoCreatedPeriodId.current = null;
    editedInvoiceFields.current.clear();
    setBusy('');
    setError('');
    setMessage('');
    const normalized = month.slice(0, 7);
    setSelectedMonth(normalized);
    setExpandedSections(EXPANDED_BILLING_SECTIONS);
    const period = data.periods.find((item) => item.periodMonth.startsWith(normalized));
    setPeriodDraft({ ...billingDraft(project, period), periodMonth: normalized });
    setLegacyReferenceScope(period ? billingReferenceScope({ ...period, includeRawInPdf: period.includeRawInPdf !== false && (data.rawLines || []).some((line) => line.serviceDate.startsWith(normalized)) }) : null);
    setReferenceDrafts({});
    setExpenseEditor(null);
    const range = monthRange(normalized);
    setCustomStart(range.start);
    setCustomEnd(range.end);
    setCompleteMissingDays(false);
    setPeriodMode('calendar-month');
    setPreviewBlob(null);
  }

  function editInvoiceDraft(changes: Partial<BillingPeriodDraft>) {
    for (const field of Object.keys(changes) as (keyof BillingPeriodDraft)[]) editedInvoiceFields.current.add(field);
    setPeriodDraft((current) => ({ ...current, ...changes }));
  }

  async function getOrCreatePeriod(draft = periodDraft): Promise<ProjectBillingPeriod> {
    const month = draft.periodMonth.slice(0, 7);
    const existingPeriod = data.periods.find((period) => period.periodMonth.startsWith(month));
    if (existingPeriod) return existingPeriod;
    if (!isManager) throw new Error('Aucune fiche de facturation n’est disponible pour ce mois.');
    const revision = contextRevision.current;
    const key = `${project.id}/${month}`;
    let request = pendingPeriods.current.get(key);
    if (!request) {
      request = ensureProjectBillingPeriod(client, project.id, draft);
      pendingPeriods.current.set(key, request);
    }
    try {
      const saved = await request;
      if (revision !== contextRevision.current) throw new Error('Le mois ou le projet a changé.');
      if (month === selectedMonth) {
        autoCreatedPeriodId.current = saved.id;
        setPeriodDraft((current) => ({
          ...billingDraft(project, saved),
          ...Object.fromEntries([...editedInvoiceFields.current].map((field) => [field, current[field]])),
        }));
      }
      setData((current) => ({ ...current, periods: [saved, ...current.periods.filter((period) => period.id !== saved.id && period.periodMonth.slice(0, 7) !== saved.periodMonth.slice(0, 7))] }));
      return saved;
    } finally {
      if (pendingPeriods.current.get(key) === request) pendingPeriods.current.delete(key);
    }
  }

  async function updatePeriodPdfSelection(
    changes: Partial<Pick<BillingPeriodDraft,
      'includeOperationsInPdf' | 'includeExpensesInPdf' | 'includeBbtmInPdf' | 'includeRawInPdf' | 'excludedOperationKeys'>>,
  ) {
    if (!isManager || busy) return;
    const revision = contextRevision.current;
    const selection = {
      includeOperationsInPdf: changes.includeOperationsInPdf ?? selectedPeriod?.includeOperationsInPdf ?? periodDraft.includeOperationsInPdf,
      includeExpensesInPdf: changes.includeExpensesInPdf ?? selectedPeriod?.includeExpensesInPdf ?? periodDraft.includeExpensesInPdf,
      includeBbtmInPdf: changes.includeBbtmInPdf ?? selectedPeriod?.includeBbtmInPdf ?? periodDraft.includeBbtmInPdf,
      includeRawInPdf: changes.includeRawInPdf ?? selectedPeriod?.includeRawInPdf ?? periodDraft.includeRawInPdf ?? true,
      excludedOperationKeys: changes.excludedOperationKeys ?? selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys,
    };
    setBusy('selection');
    setError('');
    setData((current) => ({
      ...current,
      periods: current.periods.map((period) => period.id === selectedPeriod?.id ? { ...period, ...selection } : period),
    }));
    setPeriodDraft((current) => ({ ...current, ...selection }));
    try {
      const period = await getOrCreatePeriod({ ...periodDraft, ...selection });
      await saveProjectBillingPdfSelection(client, period.id, selection);
      if (revision !== contextRevision.current) return;
      setData((current) => ({ ...current, periods: current.periods.map((item) => item.id === period.id ? { ...item, ...selection } : item) }));
      setMessage('Sélection du PDF enregistrée.');
    } catch (caught) {
      if (revision !== contextRevision.current) return;
      await reload();
      if (revision === contextRevision.current) setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer la sélection du PDF.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function reloadServiceProviders() {
    try {
      setServiceProviders(await fetchServiceProviders(client));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Le référentiel fournisseurs est indisponible.');
    }
  }

  async function createCatalogEntry(draft: ProjectServiceCatalogDraft): Promise<ProjectServiceCatalogEntry> {
    if (!isManager || busy) throw new Error('La création de prestation est indisponible.');
    const revision = contextRevision.current;
    setBusy('catalog-create');
    try {
      const saved = await saveProjectServiceCatalogEntry(client, { ...draft, id: undefined });
      if (revision !== contextRevision.current) throw new Error('Le mois ou le projet a changé.');
      setServiceCatalog((current) => [...current.filter((entry) => entry.id !== saved.id), saved]
        .sort((left, right) => left.category.localeCompare(right.category, 'fr')));
      return saved;
    } catch (caught) {
      if (caught && typeof caught === 'object' && 'code' in caught && caught.code === '23505') {
        throw new Error('Une prestation de même désignation existe déjà pour ce navire dans le catalogue.');
      }
      throw caught;
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function toggleExpensePdf(expense: ProjectChargeableExpense) {
    if (!isManager || busy) return;
    const includeInPdf = expense.includeInPdf === false;
    setBusy('selection');
    setData((current) => ({
      ...current,
      expenses: current.expenses.map((item) => item.id === expense.id ? { ...item, includeInPdf } : item),
    }));
    try {
      await setProjectChargeableExpensePdfInclusion(client, expense.id, includeInPdf);
      setMessage('Sélection du PDF enregistrée.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de modifier cette ligne du PDF.');
      await reload();
    } finally {
      setBusy('');
    }
  }

  async function savePeriod() {
    if (!isManager || busy) return;
    const revision = contextRevision.current;
    setBusy('period');
    setError('');
    try {
      const savedResult = await saveProjectBillingPeriod(client, project.id, periodDraft);
      if (revision !== contextRevision.current) return;
      const savedMonth = savedResult.periodMonth.slice(0, 7) || periodDraft.periodMonth.slice(0, 7);
      const saved = {
        ...savedResult,
        periodMonth: `${savedMonth}-01`,
        clientReference: savedResult.clientReference || periodDraft.clientReference,
      };
      setData((current) => ({
        ...current,
        periods: [saved, ...current.periods.filter((period) => period.id !== saved.id)],
      }));
      setPeriodDraft({ ...billingDraft(project, saved), periodMonth: savedMonth });
      editedInvoiceFields.current.clear();
      setMessage('Paramètres du mois enregistrés.');
    } catch (caught) {
      if (revision !== contextRevision.current) return;
      setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer la facturation.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function saveExpense() {
    if (!isManager || !expenseEditor || busy) return;
    const revision = contextRevision.current;
    const billingMonth = expenseEditor.billingMonth;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth) || billingMonth.startsWith('0000')) {
      setError('Sélectionnez le mois de refacturation.');
      return;
    }
    if (!expenseEditor.draft.supplier || !expenseEditor.draft.invoiceDate || expenseEditor.draft.amountHt <= 0) {
      setError('Renseignez le fournisseur, la date et un montant HT supérieur à 0.');
      return;
    }
    setBusy('expense');
    setError('');
    let expenseSaved = false;
    try {
      const period = await getOrCreatePeriod(billingMonth === selectedMonth
        ? periodDraft
        : { ...billingDraft(project), periodMonth: billingMonth });
      const saved = await saveProjectChargeableExpense(
        client,
        project.id,
        period.id,
        expenseEditor.draft,
        expenseEditor.id,
      );
      if (revision !== contextRevision.current) return;
      expenseSaved = true;
      setData((current) => ({
        ...current,
        expenses: [saved, ...current.expenses.filter((expense) => expense.id !== saved.id)],
      }));
      // Keep the saved expense ID on retry so partial attachment failures cannot create a duplicate expense.
      const pendingFiles = [...expenseEditor.files];
      const pendingDocumentChanges = Object.values(expenseEditor.documentChanges);
      setExpenseEditor((current) => current ? { ...current, id: saved.id } : null);
      // Replace first: an upload failure must not remove the current attachment.
      for (const change of pendingDocumentChanges) {
        if (change.action !== 'replace') continue;
        const document = await replaceProjectBillingDocument(client, {
          projectId: project.id, billingPeriodId: period.id, expenseId: saved.id,
          document: change.document, file: billingExpenseAttachmentName(change.file, saved),
        });
        if (revision !== contextRevision.current) return;
        setData((current) => ({ ...current, documents: current.documents.map((item) => item.id === document.id ? document : item) }));
        clearExpenseDocumentChange(change.document.id);
      }
      for (const file of pendingFiles) {
        const document = await uploadProjectBillingDocument(client, {
          projectId: project.id, billingPeriodId: period.id, expenseId: saved.id,
          file: billingExpenseAttachmentName(file, saved), kind: 'chargeable_expense',
        });
        if (revision !== contextRevision.current) return;
        setData((current) => ({ ...current, documents: [document, ...current.documents] }));
        setExpenseEditor((current) => current ? { ...current, files: current.files.filter((pending) => pending !== file) } : null);
      }
      // Apply removals only after all replacement and additional files are stored.
      for (const change of pendingDocumentChanges) {
        if (change.action !== 'delete') continue;
        await deleteProjectBillingDocument(client, { projectId: project.id, expenseId: saved.id, document: change.document });
        if (revision !== contextRevision.current) return;
        setData((current) => ({ ...current, documents: current.documents.filter((document) => document.id !== change.document.id) }));
        clearExpenseDocumentChange(change.document.id);
      }
      setExpenseEditor(null);
      const monthLabel = new Date(`${billingMonth}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      setMessage(`Frais imputable enregistré pour ${monthLabel}.`);
    } catch (caught) {
      if (revision !== contextRevision.current) return;
      const detail = caught instanceof Error ? caught.message : 'Impossible d’enregistrer ce frais.';
      setError(expenseSaved ? `Le frais est enregistré, mais les pièces jointes n’ont pas toutes pu être mises à jour : ${detail}` : detail);
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  function openExpenseEditor(expense?: ProjectChargeableExpense) {
    setError('');
    const draft = expenseDraft(selectedMonth, expense);
    const provider = serviceProviders.find((item) => item.name.localeCompare(draft.supplier, 'fr', { sensitivity: 'base' }) === 0);
    const specialties = draft.supplierSpecialties.length ? draft.supplierSpecialties : provider ? serviceProviderSpecialtyNames(provider) : [];
    setExpenseEditor({
      id: expense?.id,
      billingMonth: (expense ? data.periods.find((period) => period.id === expense.billingPeriodId)?.periodMonth.slice(0, 7) : undefined) || selectedMonth,
      files: [],
      documentChanges: {},
      draft: {
        ...draft,
        category: 'other',
        nature: specialties.join(' · '),
        supplierSpecialties: specialties,
      },
    });
  }

  function stageExpenseDocumentChange(change: ExpenseDocumentChange) {
    if (!isManager || busy) return;
    setExpenseEditor((current) => current && current.id === change.document.chargeableExpenseId
      ? { ...current, documentChanges: { ...current.documentChanges, [change.document.id]: change } }
      : current);
  }

  function clearExpenseDocumentChange(documentId: number) {
    setExpenseEditor((current) => {
      if (!current) return current;
      const documentChanges = { ...current.documentChanges };
      delete documentChanges[documentId];
      return { ...current, documentChanges };
    });
  }
  function openServiceCatalog(mode: 'view' | 'create' = 'view') {
    setServiceCatalogMode(mode);
    setServiceCatalogOpen(true);
  }

  function updateServiceCatalog(entries: ProjectServiceCatalogEntry[]) {
    setServiceCatalog(entries);
    const previousDefaults = new Set(serviceCatalog
      .filter((entry) => entry.defaultProjectIds?.includes(project.id)).map((entry) => entry.id));
    const defaults = entries.filter((entry) => entry.defaultProjectIds?.includes(project.id));
    const defaultsById = new Set(defaults.map((entry) => entry.id));
    setServiceDrafts((current) => {
      const retained = current.filter((draft) =>
        draft.id || !draft.catalogDefault || draft.serviceCatalogId === null || defaultsById.has(draft.serviceCatalogId));
      const usedIds = new Set(retained.map((draft) => draft.serviceCatalogId));
      const added = defaults.filter((entry) => !previousDefaults.has(entry.id) && !usedIds.has(entry.id));
      return [
        ...retained,
        ...added.map((entry) => ({ ...serviceLineFromEntry(entry, defaultServiceQuantity), catalogDefault: true })),
      ];
    });
  }

  const appliedRibbonCatalog = useRef(ribbonServiceCatalog);
  const applyRibbonCatalog = useEffectEvent(updateServiceCatalog);
  useEffect(() => {
    if (billingDataContext?.client !== client || billingDataContext.projectId !== project.id) return;
    if (!ribbonServiceCatalog || appliedRibbonCatalog.current === ribbonServiceCatalog) return;
    appliedRibbonCatalog.current = ribbonServiceCatalog;
    applyRibbonCatalog(ribbonServiceCatalog);
  }, [billingDataContext, client, project.id, ribbonServiceCatalog]);

  async function submitProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!providerEditor || busy) return;
    if (!providerEditor.name.trim()) {
      setError('Le nom de la société est obligatoire.');
      return;
    }
    setBusy('provider');
    setError('');
    try {
      const saved = await saveServiceProviderWithPrimarySpecialty(client, providerEditor);
      const specialties = serviceProviderSpecialtyNames(saved);
      setServiceProviders((current) => [...current.filter((provider) => provider.id !== saved.id), saved]);
      setExpenseEditor((current) => current ? {
        ...current,
        draft: {
          ...current.draft,
          category: 'other',
          nature: specialties.join(' · '),
          supplier: saved.name,
          supplierSpecialties: specialties,
        },
      } : current);
      setProviderEditor(null);
      setMessage('Société ajoutée au référentiel Supabase.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer la société.');
    } finally {
      setBusy('');
    }
  }

  async function removeExpense(expense: ProjectChargeableExpense) {
    if (!isManager || busy || !window.confirm(`Supprimer le frais ${expense.invoiceNumber || expense.supplier} ?`)) return;
    setBusy(`delete-${expense.id}`);
    setError('');
    try {
      await deleteProjectChargeableExpense(client, expense.id);
      setData((current) => ({ ...current, expenses: current.expenses.filter((item) => item.id !== expense.id) }));
      setMessage('Frais supprimé.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de supprimer ce frais.');
    } finally {
      setBusy('');
    }
  }

  function updateServiceDraft(key: string, changes: Partial<BillingServiceLineDraft>) {
    setServiceDrafts((current) => current.map((service) => service.key === key ? {
      ...service, ...changes, catalogDefault: false, quantityEdited: changes.quantity !== undefined ? true : service.quantityEdited,
    } : service));
  }

  function selectServiceCategory(key: string, catalogId: number) {
    const entry = serviceCatalog.find((item) => item.id === catalogId);
    if (!entry) return;
    updateServiceDraft(key, {
      serviceCatalogId: entry.id,
      category: entry.category,
      descriptionHtml: entry.descriptionHtml,
      unitAmountHt: entry.unitAmountHt,
      quantity: entry.defaultQuantity ?? defaultServiceQuantity,
      quantityMode: entry.quantityMode,
      quantityOperationTypes: [...(entry.quantityOperationTypes || [])],
      clientReference: entry.clientReference || '',
    });
  }

  function addServiceDraft() {
    const usedCatalogIds = new Set(serviceDrafts.map((service) => service.serviceCatalogId));
    const next = serviceCatalog.find((entry) => !usedCatalogIds.has(entry.id));
    if (!next) {
      setError(serviceCatalog.length
        ? 'Toutes les catégories actives sont déjà présentes sur cette période.'
        : 'Ajoutez d’abord une catégorie au catalogue des prestations.');
      return;
    }
    setServiceDrafts((current) => [...current, serviceLineFromEntry(next, defaultServiceQuantity)]);
    setError('');
  }

  async function saveService(serviceDraft: BillingServiceLineDraft) {
    if (!isManager || busy) return;
    const revision = contextRevision.current;
    if (!serviceDraft.serviceCatalogId || !serviceDraft.category.trim()) {
      setError('Sélectionnez une catégorie de prestation.');
      return;
    }
    if (!Number.isFinite(serviceDraft.unitAmountHt) || !Number.isFinite(serviceDraft.quantity) || serviceDraft.unitAmountHt < 0 || serviceDraft.quantity < 0) {
      setError('Le montant unitaire et le nombre d’unités doivent être positifs.');
      return;
    }
    if (serviceDraft.quantityMode === 'operations' && !serviceDraft.quantityOperationTypes?.length) {
      setError('Sélectionnez au moins un type d’opération pour calculer la quantité.');
      return;
    }
    setBusy(`service-${serviceDraft.key}`);
    setError('');
    try {
      const period = await getOrCreatePeriod();
      const saved = await saveProjectBillingService(client, project.id, period.id, {
        serviceCatalogId: serviceDraft.serviceCatalogId,
        category: serviceDraft.category,
        descriptionHtml: serviceDraft.descriptionHtml,
        unitAmountHt: serviceDraft.unitAmountHt,
        quantity: serviceDraft.quantity,
        quantityMode: serviceDraft.quantityMode,
        quantityOperationTypes: serviceDraft.quantityOperationTypes,
        clientReference: serviceDraft.clientReference,
      }, serviceDraft.id);
      if (revision !== contextRevision.current) return;
      setData((current) => ({
        ...current,
        services: [saved, ...current.services.filter((service) => service.id !== saved.id)],
      }));
      setServiceDrafts((current) => current.map((draft) => draft.key === serviceDraft.key ? { ...draft, id: saved.id, quantityEdited: true } : draft));
      setMessage(`${saved.category} enregistrée dans les prestations BBTM.`);
    } catch (caught) {
      if (revision !== contextRevision.current) return;
      setError(caught instanceof Error ? caught.message : 'Impossible d’enregistrer la prestation BBTM.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function removeService(serviceDraft: BillingServiceLineDraft) {
    if (!isManager || busy) return;
    if (!serviceDraft.id) {
      setServiceDrafts((current) => current.filter((service) => service.key !== serviceDraft.key));
      return;
    }
    if (!window.confirm(`Supprimer la prestation « ${serviceDraft.category} » de cette période ?`)) return;
    setBusy(`service-delete-${serviceDraft.id}`);
    setError('');
    try {
      await deleteProjectBillingService(client, serviceDraft.id);
      setData((current) => ({
        ...current,
        services: current.services.filter((service) => service.id !== serviceDraft.id),
      }));
      setServiceDrafts((current) => current.filter((draft) => draft.key !== serviceDraft.key));
      setMessage('Prestation supprimée de cette période.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de supprimer la prestation.');
    } finally {
      setBusy('');
    }
  }

  async function uploadDocument(files: File[], expense: ProjectChargeableExpense) {
    if (!isManager || busy || !files.length) return;
    const revision = contextRevision.current;
    setBusy('upload');
    setError('');
    try {
      for (const file of files) {
        const document = await uploadProjectBillingDocument(client, {
          projectId: project.id, billingPeriodId: expense.billingPeriodId, expenseId: expense.id,
          file: billingExpenseAttachmentName(file, expense), kind: 'chargeable_expense',
        });
        if (revision !== contextRevision.current) return;
        setData((current) => ({ ...current, documents: [document, ...current.documents] }));
      }
      setMessage('Documents stockés dans l’espace privé du projet.');
    } catch (caught) {
      if (revision === contextRevision.current) setError(caught instanceof Error ? caught.message : 'Impossible d’ajouter ce document.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function openDocument(document: ProjectBillingDocument) {
    setBusy(`open-${document.id}`);
    setError('');
    const popup = window.open('', '_blank');
    if (!popup) { setError('Autorisez les fenêtres contextuelles pour ouvrir le document.'); setBusy(''); return; }
    popup.opener = null;
    try {
      popup.location.replace(await signedProjectBillingDocumentUrl(client, document));
    } catch (caught) {
      popup.close();
      setError(caught instanceof Error ? caught.message : 'Impossible d’ouvrir ce document.');
    } finally {
      setBusy('');
    }
  }

  async function saveRawLine(draft: BillingRawLineDraft, id?: number): Promise<ProjectBillingRawLine> {
    if (!isManager || busy) throw new Error('La saisie brute est momentanément indisponible.');
    const revision = contextRevision.current;
    setBusy('raw-line');
    try {
      const month = draft.serviceDate.slice(0, 7);
      const period = await getOrCreatePeriod(month === selectedMonth
        ? periodDraft
        : { ...billingDraft(project), periodMonth: month });
      const saved = await saveProjectBillingRawLine(client, project.id, period.id, draft, id);
      if (referenceContext.current?.client !== client || referenceContext.current.projectId !== project.id) {
        throw new Error('Le projet a changé pendant l’enregistrement.');
      }
      // The cache contains every month: keep completed writes when only the selected month changed.
      setData((current) => ({ ...current, rawLines: [...(current.rawLines || []).filter((line) => line.id !== saved.id), saved] }));
      return saved;
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function removeRawLine(id: number): Promise<void> {
    if (!isManager || busy) throw new Error('La saisie brute est momentanément indisponible.');
    const revision = contextRevision.current;
    setBusy('raw-line');
    try {
      await deleteProjectBillingRawLine(client, id);
      if (referenceContext.current?.client !== client || referenceContext.current.projectId !== project.id) return;
      setData((current) => ({ ...current, rawLines: (current.rawLines || []).filter((line) => line.id !== id) }));
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  async function createExport(mode: 'preview' | 'download', confirmedPartial = false) {
    if (busy || dprsLoading || rawLinesDirty) return;
    if (dprsFailed && !confirmedPartial) { setPartialExport(mode); return; }
    setPartialExport(null);
    const revision = contextRevision.current;
    if (!exportRange.start || !exportRange.end || exportRange.end < exportRange.start) {
      setError('La période d’export est invalide.');
      return;
    }
    setBusy('export');
    setError('');
    setAttachmentExportIssues([]);
    if (mode === 'download' && exportFormat !== 'pdf') {
      stopAttachmentChecks();
      setAttachmentChecking(false);
    }
    try {
      const period = await getOrCreatePeriod();
      await storeReference(true);
      if (revision !== contextRevision.current) return;
      // A concurrent creation may have saved a different PDF selection.
      const periodReferenceScope = billingReferenceScope({ ...period, includeRawInPdf: period.includeRawInPdf !== false && rawLinesForExport.length > 0 });
      const periodReference = referenceDrafts[periodReferenceScope]
        ?? references.find((reference) => reference.scope === periodReferenceScope)?.reference
        ?? (legacyReferenceScope === periodReferenceScope || legacyReferenceScope === null ? period.clientReference || defaultProjectClientReference(project) : '');
      const result = await generateBillingExportPackage(client, {
        ...(dprsFailed && { partialWithoutDprs: true }),
        project,
        contract,
        operations,
        period: { ...period, clientReference: periodReference || '—' },
        expenses: periodExpenses,
        services: serviceForExport,
        rawLines: rawLinesForExport,
        includeBbtmService: period.includeBbtmInPdf !== false,
        dprs: exportDprs,
        monthlyDprs: dprs,
        selectedVesselName,
        startDate: exportRange.start,
        endDate: exportRange.end,
      }, periodDocuments.filter((document) => document.chargeableExpenseId !== null), mode === 'preview' ? 'pdf' : exportFormat);
      if (revision !== contextRevision.current) return;
      recordExportAttachmentChecks(result);
      const fileName = `${project.projectCode || `P${project.id}`}-Elements-facturation-${selectedMonth}${dprsFailed ? '-PARTIEL-SANS-DPR' : ''}.${result.extension}`;
      if (mode === 'download') {
        if (isManager) {
          const stored = await uploadProjectBillingDocument(client, { projectId: project.id, billingPeriodId: period.id, file: new File([result.blob], fileName, { type: result.blob.type }), kind: 'export' });
          if (revision !== contextRevision.current) return;
          setData((current) => ({ ...current, documents: [stored, ...current.documents] }));
        }
        downloadBlob(result.blob, fileName);
      }
      else {
        setPreviewBlob(result.blob);
      }
      setAttachmentExportIssues(result.attachmentIssues || []);
      setAttachmentExportType(result.extension);
      setMessage(dprsFailed ? 'Relevé partiel généré sans DPR.' : mode === 'download' ? 'Export généré.' : 'Aperçu actualisé.');
    } catch (caught) {
      if (revision !== contextRevision.current) return;
      setError(caught instanceof Error ? caught.message : 'Impossible de générer l’export.');
    } finally {
      if (revision === contextRevision.current) setBusy('');
    }
  }

  const hireDays = [...exportDprs].filter((dpr) => dpr.reportDate >= exportRange.start && dpr.reportDate <= exportRange.end)
    .sort((left, right) => left.reportDate.localeCompare(right.reportDate) || left.id - right.id);
  const dayAmount = (dpr: ProjectBillingDpr) => dpr.amountHt ?? billingApplicableHire(operations, contract, dpr.reportDate, dpr.vesselName || selectedVesselName, contractHireModeForOperation(dpr.operation)) ?? 0;
  const includedHireTotal = selectedPeriod?.includeOperationsInPdf === false ? 0 : hireDays.filter((dpr) => !(selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys).includes(billingOperationKey(dpr))).reduce((sum, dpr) => sum + dayAmount(dpr), 0);
  const includedExpenses = selectedPeriod?.includeExpensesInPdf === false ? [] : periodExpenses.filter((expense) => expense.includeInPdf !== false);
  const includedServiceTotal = selectedPeriod?.includeBbtmInPdf === false ? 0 : billingServicesTotal(serviceForExport);
  const includedRawTotal = (selectedPeriod?.includeRawInPdf ?? periodDraft.includeRawInPdf) === false ? 0 : billingRawLinesTotal(rawLinesForExport);
  const expenseByCurrency = new Map<string, number>();
  includedExpenses.forEach((expense) => expenseByCurrency.set(expense.currency, (expenseByCurrency.get(expense.currency) || 0) + expense.amountHt));
  const totalsByCurrency = new Map(expenseByCurrency);
  const hireCurrency = contract?.hireCurrency || 'EUR';
  totalsByCurrency.set(hireCurrency, (totalsByCurrency.get(hireCurrency) || 0) + includedHireTotal);
  if (includedServiceTotal) totalsByCurrency.set('EUR', (totalsByCurrency.get('EUR') || 0) + includedServiceTotal);
  if (includedRawTotal) totalsByCurrency.set('EUR', (totalsByCurrency.get('EUR') || 0) + includedRawTotal);
  const periodControls = <>
    <label>Période<select onChange={(event) => setPeriodMode(event.target.value as BillingPeriodMode)} value={periodMode}><option value="calendar-month">Mois calendaire</option><option value="custom">Période personnalisée</option></select></label>
    {periodMode === 'custom' ? <><label>Début<input onChange={(event) => setCustomStart(event.target.value)} type="date" value={customStart} /></label><label>Fin<input onChange={(event) => setCustomEnd(event.target.value)} type="date" value={customEnd} /></label></> : null}
    <label>Navire<select onChange={(event) => setVesselFilter(event.target.value)} value={vesselFilter}><option value="">Navire de l’opération</option>{vesselOptions.map((vessel) => <option key={vessel}>{vessel}</option>)}</select></label>
  </>;
  const missingDayControl = !dprsAvailable ? null : missingDates.length ? <label className="project-billing-completion">
    <input checked={completeMissingDays} onChange={(event) => setCompleteMissingDays(event.target.checked)} type="checkbox" />
    <span>Compléter les {missingDates.length} jour{missingDates.length > 1 ? 's' : ''} sans DPR avec « 24/24 Operation » au tarif contractuel applicable à chaque journée.</span>
  </label> : <p className="project-billing-range-complete">Tous les jours de la période disposent d’un DPR.</p>;
  const completionButton = missingDates.length ? <button type="button" className="sp-button sp-button--secondary project-billing-complete-button" aria-pressed={completeMissingDays} disabled={Boolean(busy)} onClick={() => setCompleteMissingDays((current) => !current)}>
    Compléter les {missingDates.length} jour{missingDates.length > 1 ? 's' : ''} sans DPR avec « 24/24 Operation » au tarif contractuel applicable à chaque journée.
  </button> : null;
  function sectionHeader(id: keyof typeof expandedSections, label: string, icon: ReactNode, actions?: ReactNode, total?: ReactNode) {
    const count = {
      hire: hireDays.length,
      expenses: periodExpenses.length,
      services: serviceDrafts.length,
      raw: periodRawLines.length,
      followup: periodDocuments.filter((document) => document.documentKind !== 'chargeable_expense').length,
    }[id];
    return <header className="project-billing-section-header">
      <button className="project-billing-section-toggle" type="button" aria-label={label} aria-describedby={`billing-count-${id}`} aria-expanded={expandedSections[id]} aria-controls={`billing-content-${id}`} onClick={() => setExpandedSections((current) => ({ ...current, [id]: !current[id] }))}>
        <span id={`billing-count-${id}`} className="project-billing-section-count" aria-label={`${count} enregistrement${count === 1 ? '' : 's'}`}>{count}</span>{icon}<strong>{label}</strong><ChevronDown aria-hidden="true" size={16} className={expandedSections[id] ? 'is-expanded' : undefined} />
      </button>
      {actions ? <div className="project-billing-section-commands">{actions}</div> : null}
      {total ? <strong className="project-billing-section-total">{total}</strong> : null}
    </header>;
  }

  return (
    <section aria-label="Facturation mensuelle" className={`project-billing ${workspace ? 'is-workspace' : ''}`}>
      {workspace ? <div className="project-billing-compact-header">
        <h2>Facturation mensuelle</h2>
        <label className="project-billing-vessel">Navire<select disabled={Boolean(busy)} onChange={(event) => { setVesselFilter(event.target.value); setCompleteMissingDays(false); setPreviewBlob(null); }} value={vesselFilter}><option value="">Navire de l’opération</option>{vesselOptions.map((vessel) => <option key={vessel}>{vessel}</option>)}</select></label>
        {showMonthSelector ? <label className="project-billing-month">Mois<input disabled={Boolean(busy)} onChange={(event) => selectMonth(event.target.value)} type="month" value={selectedMonth} /></label> : null}
        <BillingPeriodCalendar month={selectedMonth} startDate={exportRange.start} endDate={exportRange.end} disabled={Boolean(busy)} onRangeChange={(start, end) => { setCustomStart(start); setCustomEnd(end); setPeriodMode('custom'); setCompleteMissingDays(false); setPreviewBlob(null); }} />
      </div> : <div className="project-section-heading">
        <div>
          <strong>Facturation mensuelle</strong>
          <span>Une fiche indépendante par contrat et par mois. Le statut global du projet reste inchangé.</span>
        </div>
        {showMonthSelector && !workspace ? (
          <label className="project-billing-month">
            Mois
            <input onChange={(event) => selectMonth(event.target.value)} type="month" value={selectedMonth} />
          </label>
        ) : null}
      </div>}

      {message ? <p className="project-billing-message" role="status">{message}</p> : null}
      {attachmentExportIssues.length ? <div className="project-billing-attachment-warning" role="status">
        <strong>Fichiers non intégrés au {attachmentExportType.toUpperCase()} :</strong>
        <ul>{attachmentExportIssues.map((issue) => <li key={issue.documentId}>{issue.fileName}</li>)}</ul>
      </div> : null}
      {error && !expenseEditor ? <p className="project-billing-error" role="alert">{error}</p> : null}
      {dprsFailed && <div className="project-billing-error" role="alert">
        <p>Chargement des DPR impossible. {currentDprs.error} Les montants sont partiels. Les loyers et les prestations calculées à partir des DPR sont exclus.</p>
        <button className="sp-button sp-button--secondary" type="button" disabled={Boolean(busy)} onClick={() => setDprAttempt(value => value + 1)}>Réessayer le chargement des DPR</button>
      </div>}
      {!workspace && dprsLoading && <p role="status">Chargement des DPR…</p>}
      <div className={workspace ? 'project-billing-workspace-layout' : 'project-billing-stack'}>
      <div className="project-billing-workspace-main">
      {workspace ? <>
        <article id="billing-view-hire" className="project-billing-card">
          {sectionHeader('hire', 'Loyers d’affrètement', <CalendarRange size={20} aria-hidden="true" />, completionButton, dprsAvailable ? money(hireDays.reduce((sum, dpr) => sum + dayAmount(dpr), 0), hireCurrency) : dprsFailed ? 'Indisponible' : '…')}
          <div id="billing-content-hire" hidden={!expandedSections.hire}>
          {!missingDates.length ? <div className="project-billing-hire-completion">{missingDayControl}</div> : null}
          <div className="project-billing-table-scroll"><table className="project-billing-hire-table"><thead><tr><th>PDF</th><th>Date</th><th>Navire</th><th>Opération</th><th>Montant HT</th></tr></thead><tbody>
            {hireDays.map((dpr) => {
              const key = billingOperationKey(dpr);
              const included = !(selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys).includes(key);
              return <tr key={key}><td><input aria-label={`Inclure le ${dpr.reportDate} ${dpr.vesselName}`} checked={included} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ excludedOperationKeys: included ? [...(selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys), key] : (selectedPeriod?.excludedOperationKeys ?? periodDraft.excludedOperationKeys).filter((item) => item !== key) })} type="checkbox" /></td><td>{new Date(`${dpr.reportDate}T12:00:00`).toLocaleDateString('fr-FR')}</td><td>{dpr.vesselName || selectedVesselName}</td><td>{dpr.operation || '24/24 Operation'}</td><td>{money(dayAmount(dpr), hireCurrency)}</td></tr>;
            })}
            {!hireDays.length ? <tr><td colSpan={5} className="project-billing-empty">{dprsLoading ? 'Chargement des DPR…' : dprsFailed ? 'DPR indisponibles.' : 'Aucun DPR pour cette période.'}</td></tr> : null}
          </tbody></table></div>
          </div>
        </article>
      </> : null}
      {visibleSections.billingElements ? <article id="billing-view-followup" className="project-billing-card">
        {workspace ? sectionHeader('followup', 'Suivi de la facture et pièces', <ReceiptText aria-hidden="true" size={20} />) : <header><ReceiptText size={20} /><strong>Suivi de la facture du mois</strong></header>}
        <div id="billing-content-followup" hidden={workspace && !expandedSections.followup}>
        <div className="project-billing-export-controls">
          <label>Numéro de facture<input disabled={!isManager || Boolean(busy)} value={periodDraft.invoiceNumber} onChange={(event) => editInvoiceDraft({ invoiceNumber: event.target.value })} /></label>
          <label>Date d’émission<input type="date" disabled={!isManager || Boolean(busy)} value={periodDraft.invoiceIssuedOn} onChange={(event) => editInvoiceDraft({ invoiceIssuedOn: event.target.value })} /></label>
          <label>Envoyée le<input type="date" disabled={!isManager || Boolean(busy)} value={periodDraft.invoiceSentOn} onChange={(event) => editInvoiceDraft({ invoiceSentOn: event.target.value })} /></label>
          <label>Échéance<input type="date" disabled={!isManager || Boolean(busy)} value={periodDraft.paymentDueOn} onChange={(event) => editInvoiceDraft({ paymentDueOn: event.target.value })} /></label>
          <label>Réglée le<input type="date" disabled={!isManager || Boolean(busy)} value={periodDraft.paidOn} onChange={(event) => editInvoiceDraft({ paidOn: event.target.value })} /></label>
          <label>Montant facturé HT<input type="number" min="0" step="0.01" disabled={!isManager || Boolean(busy)} value={periodDraft.amountHt} onChange={(event) => editInvoiceDraft({ amountHt: Number(event.target.value) })} /></label>
          <label>Commentaires<textarea disabled={!isManager || Boolean(busy)} value={periodDraft.comments} onChange={(event) => editInvoiceDraft({ comments: event.target.value })} /></label>
          {isManager ? <button type="button" disabled={Boolean(busy)} onClick={() => void savePeriod()}>Enregistrer la fiche du mois</button> : null}
        </div>
        <div className="project-billing-export-controls"><strong>Factures et exports conservés</strong>
          {periodDocuments.filter((document) => document.documentKind !== 'chargeable_expense').map((document) => <button type="button" disabled={Boolean(busy)} key={document.id} onClick={() => void openDocument(document)}>{document.fileName}</button>)}
          {isManager ? <label className="project-billing-upload">Ajouter la facture client<input disabled={!selectedPeriod || Boolean(busy)} type="file" accept=".pdf" onChange={(event) => {
            const file = event.target.files?.[0]; event.currentTarget.value = '';
            if (!file || !selectedPeriod) return;
            setBusy('invoice'); setError('');
            void uploadProjectBillingDocument(client, { projectId: project.id, billingPeriodId: selectedPeriod.id, file, kind: 'client_invoice' }).then((document) => { setData((current) => ({ ...current, documents: [document, ...current.documents] })); setMessage('Facture enregistrée dans SeaPilot.'); }).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Classement impossible.')).finally(() => setBusy(''));
          }} /></label> : null}
        </div>
        </div>
      </article> : null}

      {visibleSections.services ? <article id="billing-view-expenses" className="project-billing-card">
        {workspace ? sectionHeader('expenses', 'Services refacturables', <Fuel aria-hidden="true" size={20} />, isManager ? <button className="sp-button sp-button--secondary" disabled={Boolean(busy)} onClick={() => { setExpandedSections((current) => ({ ...current, expenses: true })); openExpenseEditor(); }} type="button"><Plus aria-hidden="true" size={16} /> Ajouter</button> : undefined, expenseTotalsByCurrency.size ? [...expenseTotalsByCurrency].map(([currency, total]) => <span key={currency}>{money(total, currency)}</span>) : money(0)) : <header className="project-billing-card-heading">
          <div><Fuel aria-hidden="true" size={20} /><span><strong>Services refacturables</strong><small>{money(expenseTotal)} HT sur la période</small></span></div>
          <div className="project-billing-card-actions">
            {isManager ? <button disabled={Boolean(busy)} onClick={() => openExpenseEditor()} type="button"><Plus aria-hidden="true" size={16} /> Ajouter un frais</button> : null}
          </div>
        </header>}
        <div id="billing-content-expenses" hidden={workspace && !expandedSections.expenses}>
        {attachmentChecking ? <p className="project-billing-attachment-progress" role="status">Vérification des justificatifs…</p> : null}
        <div className="project-billing-table-scroll">
          <table className="project-billing-expense-table">
            <thead><tr><th>Actions</th><th>Fournisseur</th><th>Spécialités</th><th>PDF</th><th>Date</th><th>Facture</th><th>Montant HT</th><th>État</th><th>Pièces</th></tr></thead>
            <tbody>
              {periodExpenses.map((expense) => {
                const documents = periodDocuments.filter((document) => document.chargeableExpenseId === expense.id);
                return (
                  <tr key={expense.id} data-attachment-issue={documents.some((document) => {
                    const status = attachmentChecks[document.id]?.status;
                    return status === 'missing' || status === 'invalid' || status === 'unavailable';
                  }) || undefined}>
                    <td><div className="project-billing-row-actions">
                      {isManager ? <button aria-label={`Supprimer ${expense.invoiceNumber || expense.supplier}`} className="sp-button sp-button--secondary is-danger project-billing-row-icon" disabled={Boolean(busy)} onClick={() => void removeExpense(expense)} type="button"><Trash2 aria-hidden="true" size={14} /></button> : null}
                      {isManager ? <button aria-label={`Modifier ${expense.invoiceNumber || expense.supplier}`} className="sp-button sp-button--secondary project-billing-row-icon" disabled={Boolean(busy)} onClick={() => openExpenseEditor(expense)} type="button"><Pencil aria-hidden="true" size={14} /></button> : null}
                    </div></td>
                    <td>{expense.supplier}</td>
                    <td>{billingExpenseSpecialtyLabel(expense)}</td>
                    <td><input aria-label={`Inclure le frais ${expense.invoiceNumber || expense.supplier} dans le PDF`} checked={expense.includeInPdf !== false} disabled={!isManager || Boolean(busy)} onChange={() => void toggleExpensePdf(expense)} type="checkbox" /></td>
                    <td>{expense.invoiceDate}</td>
                    <td>{expense.invoiceNumber || '—'}</td>
                    <td>{money(expense.amountHt, expense.currency)}</td>
                    <td>{expense.includeInPdf !== false ? 'Sélectionné pour le PDF' : 'Exclu du PDF'}</td>
                    <td>
                      <div className="project-billing-expense-documents">
                        <div className="project-billing-attachment-list">
                        {!documents.length ? <span className="project-billing-attachment-empty">Aucun justificatif</span> : null}
                        {documents.map((document) => {
                          const check = attachmentChecks[document.id];
                          const status = check?.status || 'unverified';
                          const statusId = `billing-attachment-${document.id}-status`;
                          const detail = status !== 'available' ? check?.message : undefined;
                          const hasProblem = status === 'missing' || status === 'invalid' || status === 'unavailable';
                          const problemSummary = hasProblem && check ? attachmentProblemSummary(check) : null;
                          return <div className="project-billing-attachment" key={document.id}>
                          <div className="project-billing-attachment-file-row">
                          <button
                            className={hasProblem ? 'is-attachment-problem' : undefined}
                            disabled={Boolean(busy)}
                            aria-describedby={detail ? `${statusId} ${statusId}-detail` : statusId}
                            onClick={() => void openDocument(document)}
                            title={document.fileName}
                            type="button"
                          >
                            <FileText aria-hidden="true" size={14} />
                            <span>{document.fileName}</span>
                            <ExternalLink aria-hidden="true" size={12} />
                          </button>
                          <span id={statusId} className={`project-billing-attachment-status is-${status}${hasProblem ? ' is-problem' : ''}${status === 'available' ? ' sr-only' : ''}`} aria-label={`${ATTACHMENT_STATUS_LABELS[status]} : ${document.fileName}`} title={check?.message || ATTACHMENT_STATUS_LABELS[status]}>
                            {hasProblem ? <TriangleAlert aria-hidden="true" size={12} strokeWidth={2.5} /> : null}
                            <strong className={hasProblem ? 'sr-only' : undefined}>{ATTACHMENT_STATUS_LABELS[status]}</strong>
                          </span>
                          </div>
                          {problemSummary ? <span className="project-billing-attachment-problem-origin" title={check?.message}>{problemSummary}</span> : null}
                          {detail ? <small id={`${statusId}-detail`} className="sr-only">{detail}</small> : null}
                          </div>;
                        })}
                        </div>
                        {isManager ? (
                          <label className="project-billing-upload is-compact">
                            <FilePlus2 aria-hidden="true" size={14} /> Ajouter
                            <input
                              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
                              disabled={Boolean(busy)}
                              onChange={(event) => {
                                const files = Array.from(event.target.files || []);
                                if (files.length) void uploadDocument(files, expense);
                                event.currentTarget.value = '';
                              }}
                              type="file"
                              multiple
                            />
                          </label>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!periodExpenses.length ? <tr><td className="project-billing-empty" colSpan={9}>
                {periodMode === 'custom' ? 'Aucun service refacturable sur la période sélectionnée.' : 'Aucun service refacturable pour ce mois.'}
              </td></tr> : null}
            </tbody>
          </table>
        </div>
        </div>
      </article> : null}

      {visibleSections.bbtm ? <article id="billing-view-services" className="project-billing-card">
        {workspace ? sectionHeader('services', 'Prestations BBTM', <PackageCheck aria-hidden="true" size={20} />, isManager ? <><button className="sp-button sp-button--secondary" disabled={Boolean(busy)} onClick={() => { setExpandedSections((current) => ({ ...current, services: true })); addServiceDraft(); }} type="button"><Plus aria-hidden="true" size={16} /> Ajouter</button><button className="sp-button sp-button--secondary" disabled={Boolean(busy)} onClick={() => openServiceCatalog()} type="button"><PackageCheck aria-hidden="true" size={16} /> Catalogue des prestations</button></> : undefined, money(billingServicesTotal(serviceForExport))) : <header className="project-billing-card-heading">
          <div>
            <PackageCheck aria-hidden="true" size={20} />
            <span>
              <strong>Prestation BBTM</strong>
              <small>{money(billingServicesTotal(serviceForExport))} HT</small>

            </span>
          </div>
          <div className="project-billing-card-actions">
            {isManager ? (
              <button disabled={Boolean(busy)} onClick={addServiceDraft} type="button"><Plus aria-hidden="true" size={16} /> Ajouter une prestation</button>
            ) : null}
          </div>
        </header>}
        <div id="billing-content-services" hidden={workspace && !expandedSections.services}>
        <div className="project-billing-service-list">
          {calculatedServiceDrafts.map((service, index) => (
            <div className={`project-billing-service-grid${isManager ? '' : ' is-readonly'}`} key={service.key} role="group" aria-label={`Prestation ${index + 1} : ${service.category}`}>
              {isManager ? <div className="project-billing-service-row-actions">
                <button aria-label={`Supprimer la prestation ${service.category}`} className="sp-button sp-button--secondary is-danger project-billing-row-icon" disabled={Boolean(busy)} onClick={() => void removeService(service)} type="button"><Trash2 aria-hidden="true" size={15} /></button>
                <button aria-label={`Modifier la prestation ${service.category}`} className="sp-button sp-button--secondary project-billing-row-icon" disabled={Boolean(busy)} onClick={() => serviceInputs.current.get(service.key)?.focus()} type="button"><Pencil aria-hidden="true" size={15} /></button>
              </div> : null}
              <label className="project-billing-service-category">
                Catégorie
                <select ref={(node) => { if (node) serviceInputs.current.set(service.key, node); else serviceInputs.current.delete(service.key); }} aria-label={`Catégorie de la prestation ${index + 1}`} disabled={!isManager || Boolean(busy)} onChange={(event) => selectServiceCategory(service.key, Number(event.target.value))} value={service.serviceCatalogId ?? ''}>
                  {!serviceCatalog.some((entry) => entry.id === service.serviceCatalogId) && service.category ? <option value={service.serviceCatalogId ?? ''}>{service.category}</option> : null}
                  {serviceCatalog.map((entry) => <option key={entry.id} value={entry.id}>{entry.category}{entry.vesselName ? ` — ${entry.vesselName}` : ''}</option>)}
                </select>
              </label>
              <label className="project-billing-service-reference">Référence client de la prestation<input disabled={!isManager || Boolean(busy)} maxLength={200} onChange={(event) => updateServiceDraft(service.key, { clientReference: event.target.value })} value={service.clientReference || ''} /></label>
              <label>
                Montant unitaire HT
                <input disabled={!isManager || Boolean(busy)} min="0" onChange={(event) => updateServiceDraft(service.key, { unitAmountHt: Number(event.target.value) })} step="0.01" type="number" value={service.unitAmountHt} />
              </label>
              <label>
                Nombre d’unités
                <input disabled={!isManager || Boolean(busy) || service.missingDprs} readOnly={service.quantityMode !== undefined ? service.quantityMode !== 'manual' : billingServiceUsesDprs(project, service)} min="0" onChange={(event) => updateServiceDraft(service.key, { quantity: Number(event.target.value), quantityMode: 'manual' })} step="0.001" type="number" value={service.missingDprs ? '' : service.quantity} />
              </label>
              <BillingServiceQuantityFields
                quantityMode={service.quantityMode}
                quantityOperationTypes={service.quantityOperationTypes}
                operationTypes={periodDprs.map((dpr) => dpr.operation).filter(Boolean)}
                legacyLabel={service.quantityMode === undefined && billingServiceUsesDprs(project, service) ? 'Calcul existant du projet' : undefined}
                disabled={!isManager || Boolean(busy)}
                onChange={(changes) => updateServiceDraft(service.key, { ...changes, quantity: service.quantity })}
              />
              <label>Montant total HT<input disabled value={service.missingDprs ? (dprsFailed ? 'DPR indisponibles' : '…') : money(billingLineTotal(service))} /></label>
              {isManager ? <div className="project-billing-service-actions">
                <button disabled={Boolean(busy) || service.missingDprs} onClick={() => void saveService(service)} type="button"><Save aria-hidden="true" size={15} /> Enregistrer</button>
              </div> : null}
            </div>
          ))}
          {!serviceDrafts.length ? <p className="project-billing-empty">Aucune prestation BBTM pour cette période.</p> : null}
        </div>
        </div>
      </article> : null}

      <article id="billing-view-raw" className="project-billing-card" hidden={visibleSections.raw === false}>
        {workspace ? sectionHeader('raw', 'Saisie brute', <FilePlus2 aria-hidden="true" size={20} />, isManager ? <button className="sp-button sp-button--secondary" disabled={Boolean(busy)} onClick={() => openServiceCatalog()} type="button"><PackageCheck aria-hidden="true" size={16} /> Catalogue des prestations</button> : undefined, money(billingRawLinesTotal(periodRawLines))) : null}
        <div id="billing-content-raw" hidden={workspace && !expandedSections.raw}>
        <ProjectBillingRawLines
          key={`${project.id}-${selectedMonth}`}
          lines={periodRawLines}
          catalog={serviceCatalog}
          vessels={vessels}
          isManager={isManager}
          disabled={Boolean(busy)}
          initialDate={`${selectedMonth}-01`}
          startDate={exportRange.start}
          endDate={exportRange.end}
          onSave={saveRawLine}
          onDelete={removeRawLine}
          onCatalogOpen={() => openServiceCatalog()}
          onCatalogCreate={createCatalogEntry}
          onDirtyChange={setRawLinesDirty}
          showHeading={!workspace}
          initializeBlankOnOpen={workspace && expandedSections.raw && visibleSections.raw !== false}
        />
        </div>
      </article>

      </div>
      {visibleSections.billingElements ? <article className="project-billing-card project-billing-export" aria-label="Export du relevé mensuel">
        <header><CalendarRange aria-hidden="true" size={20} /><div><strong>{workspace ? 'Relevé du mois' : 'Éléments de facturation'}</strong><span>{workspace ? new Date(`${selectedMonth}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : 'Le tableau Opérations reste toujours visible ; cette sélection concerne uniquement les loyers.'}</span></div></header>
        {workspace ? <div className="project-billing-summary" aria-label="Totaux sélectionnés pour l’export">
          <dl><div><dt>Loyers d’affrètement</dt><dd>{dprsFailed ? 'Indisponibles' : dprsLoading ? '…' : money(includedHireTotal, hireCurrency)}</dd></div><div><dt>Services refacturables</dt><dd>{expenseByCurrency.size ? [...expenseByCurrency].map(([currency, total]) => <span key={currency}>{money(total, currency)}</span>) : money(0)}</dd></div><div><dt>Prestations BBTM</dt><dd>{money(includedServiceTotal)}</dd></div><div><dt>Saisie brute</dt><dd>{money(includedRawTotal)}</dd></div></dl>
          <div className="project-billing-summary-total"><span>{dprsFailed ? 'Total partiel HT hors DPR' : 'Total sélectionné HT'}</span>{[...totalsByCurrency].map(([currency, total]) => <strong key={currency}>{dprsLoading ? '…' : money(total, currency)}</strong>)}</div>
        </div> : null}
        <fieldset className="project-export-selection"><legend>Contenu du PDF</legend>
          <label><input type="checkbox" checked={selectedPeriod?.includeOperationsInPdf ?? periodDraft.includeOperationsInPdf} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ includeOperationsInPdf: !(selectedPeriod?.includeOperationsInPdf ?? periodDraft.includeOperationsInPdf) })} /> Inclure les loyers</label>
          <label><input type="checkbox" checked={selectedPeriod?.includeExpensesInPdf ?? periodDraft.includeExpensesInPdf} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ includeExpensesInPdf: !(selectedPeriod?.includeExpensesInPdf ?? periodDraft.includeExpensesInPdf) })} /> Inclure les frais et leurs pièces dans l’export</label>
          <label><input type="checkbox" checked={selectedPeriod?.includeBbtmInPdf ?? periodDraft.includeBbtmInPdf} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ includeBbtmInPdf: !(selectedPeriod?.includeBbtmInPdf ?? periodDraft.includeBbtmInPdf) })} /> Inclure les prestations BBTM</label>
          <label><input type="checkbox" checked={(selectedPeriod?.includeRawInPdf ?? periodDraft.includeRawInPdf) !== false} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ includeRawInPdf: (selectedPeriod?.includeRawInPdf ?? periodDraft.includeRawInPdf) === false })} /> Inclure la saisie brute</label>
        </fieldset>
        <div className="project-export-reference">
          <label>Référence client<input disabled={!isManager} onBlur={() => void storeReference(true).catch(() => undefined)} onChange={(event) => setReferenceDrafts((current) => ({ ...current, [referenceScope]: event.target.value }))} value={exportReference} maxLength={200} /></label>
          <span>{billingReferenceScopeLabel(referenceScope)} · Même emplacement dans le PDF.</span>
          {isManager ? <button type="button" disabled={Boolean(busy) || savingReference || !exportReference.trim()} onClick={() => void storeReference().catch(() => undefined)}>{savingReference ? 'Enregistrement…' : workspace ? 'Enregistrer la référence' : 'Enregistrer cette référence pour ce contenu'}</button> : null}
          {references.length > 0 ? <details><summary>{references.length} référence(s) du projet</summary>{references.map((reference) => <p key={reference.id}><strong>{billingReferenceScopeLabel(reference.scope)}</strong> : {reference.reference}</p>)}</details> : <small>La référence historique du mois est proposée tant qu’aucune référence n’est enregistrée pour ce contenu.</small>}
        </div>
        <div className="project-billing-export-controls">
          {!workspace ? periodControls : null}
          <label>Fichier<select onChange={(event) => setExportFormat(event.target.value as BillingExportFormat)} value={exportFormat}><option value="pdf">PDF standard</option><option value="merged-pdf">PDF + annexes PDF</option><option value="zip">ZIP + toutes les pièces</option></select></label>
          {!workspace ? <><label>Projet<input disabled value={`${project.projectCode} - ${project.title}`} /></label><label>Navire exporté<input disabled value={selectedVesselName || 'Non renseigné'} /></label>{missingDayControl}</> : null}
          {!workspace && selectedPeriod && exportDprs.length ? (
            <fieldset className="project-billing-operation-selection">
              <legend>Journées et opérations incluses dans le PDF</legend>
              {exportDprs.filter((dpr) => dpr.reportDate >= exportRange.start && dpr.reportDate <= exportRange.end).map((dpr) => {
                const key = billingOperationKey(dpr);
                const included = !(selectedPeriod.excludedOperationKeys || []).includes(key);
                return <label key={key}><input checked={included} disabled={!isManager || Boolean(busy)} onChange={() => void updatePeriodPdfSelection({ excludedOperationKeys: included ? [...(selectedPeriod.excludedOperationKeys || []), key] : (selectedPeriod.excludedOperationKeys || []).filter((item) => item !== key) })} type="checkbox" /><span>{new Date(`${dpr.reportDate}T12:00:00`).toLocaleDateString('fr-FR')} · {dpr.operation || '24/24 Operation'}{dpr.vesselName ? ` · ${dpr.vesselName}` : ''}</span></label>;
              })}
            </fieldset>
          ) : null}
          <div className="project-billing-export-actions">
            <button disabled={Boolean(busy) || dprsLoading || rawLinesDirty || (!isManager && !selectedPeriod)} onClick={() => void createExport('preview')} type="button">{workspace ? 'Prévisualiser le PDF' : 'Actualiser l’aperçu'}</button>
            <button disabled={Boolean(busy) || dprsLoading || rawLinesDirty || (!isManager && !selectedPeriod)} onClick={() => void createExport('download')} type="button"><Download aria-hidden="true" size={16} /> Exporter le PDF</button>
          </div>
          {rawLinesDirty ? <p className="project-billing-auto-quantity" role="status">Enregistrez les lignes modifiées dans Saisie brute avant l’export.</p> : null}
        </div>
        {!workspace ? previewBlob ? <ProjectPdfPreview key={`${project.id}-${selectedMonth}`} blob={previewBlob} /> : <p className="project-section-empty">Générez l’aperçu pour contrôler le document avant export.</p> : null}
      </article> : null}
      </div>
      {partialExport && dprsFailed && <AppDialog size="sm" title="Générer un relevé partiel sans DPR ?" onClose={() => setPartialExport(null)}
        footer={<div className="app-dialog__actions">
          <button type="button" className="sp-button sp-button--secondary" onClick={() => setPartialExport(null)}>Annuler</button>
          <button type="button" className="sp-button sp-button--primary" disabled={Boolean(busy)} onClick={() => void createExport(partialExport, true)}>
            {partialExport === 'download' ? 'Exporter le relevé partiel' : 'Prévisualiser le relevé partiel'}
          </button>
        </div>}>
        <p>Les DPR sont indisponibles. Le document exclura les loyers et les prestations qui en dépendent. Son titre et son total indiqueront qu’il est partiel.</p>
      </AppDialog>}
      {workspace && previewBlob ? <AppDialog size="xl" variant="preview" title="Aperçu du relevé PDF" onClose={() => setPreviewBlob(null)}><ProjectPdfPreview key={`${project.id}-${selectedMonth}`} blob={previewBlob} /></AppDialog> : null}

      {expenseEditor ? (
        <AppDialog
          footer={<div className="app-dialog__actions"><button className="is-secondary" disabled={busy === 'expense'} onClick={() => setExpenseEditor(null)} type="button">Annuler</button><button disabled={!isManager || busy === 'expense'} onClick={() => void saveExpense()} type="button">{busy === 'expense' ? 'Enregistrement…' : 'Enregistrer le frais'}</button></div>}
          icon={<ReceiptText aria-hidden="true" size={20} />}
          isBusy={busy === 'expense'}
          onClose={() => setExpenseEditor(null)}
          size="lg"
          title={expenseEditor.id ? 'Modifier le frais imputable' : 'Ajouter un frais imputable'}
        >
          <fieldset aria-label="Informations du frais imputable" className="project-billing-form project-billing-expense-fields" disabled={!isManager || busy === 'expense'}>
            <ServiceProviderPicker label="Fournisseur" onAdd={() => setProviderEditor(serviceProviderDraft())} onChange={(provider) => {
              const specialties = serviceProviderSpecialtyNames(provider);
              setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, category: 'other', nature: specialties.join(' · '), supplier: provider.name, supplierSpecialties: specialties } } : null);
            }} providers={serviceProviders.filter((provider) => provider.active)} required value={expenseEditor.draft.supplier} />
            <label>Spécialités<input disabled value={expenseEditor.draft.supplierSpecialties.join(' · ') || 'Non renseignée'} /></label>
            <label>Date facture<input required onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, invoiceDate: event.target.value } } : null)} type="date" value={expenseEditor.draft.invoiceDate} /></label>
            <label>À refacturer sur le mois<input disabled={busy === 'expense'} required onChange={(event) => setExpenseEditor((current) => current ? { ...current, billingMonth: event.target.value } : null)} type="month" value={expenseEditor.billingMonth} /></label>
            <label>N° facture<input onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, invoiceNumber: event.target.value } } : null)} value={expenseEditor.draft.invoiceNumber} /></label>
            <label>Montant HT<input inputMode="decimal" min="0" onFocus={(event) => event.currentTarget.select()} onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, amountHt: Number(event.target.value) } } : null)} placeholder="0,00" required step="0.01" type="number" value={!expenseEditor.id && expenseEditor.draft.amountHt === 0 ? '' : expenseEditor.draft.amountHt} /></label>
            <label>Montant TTC<input min="0" onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, amountTtc: event.target.value ? Number(event.target.value) : null } } : null)} step="0.01" type="number" value={expenseEditor.draft.amountTtc ?? ''} /></label>
            <label>Devise<input maxLength={3} onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, currency: event.target.value.toUpperCase() } } : null)} value={expenseEditor.draft.currency} /></label>
            <label>Quantité<input min="0" onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, quantity: event.target.value ? Number(event.target.value) : null } } : null)} step="0.001" type="number" value={expenseEditor.draft.quantity ?? ''} /></label>
            <label>Unité<input list="project-billing-units" onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, unit: event.target.value } } : null)} placeholder="Choisir ou saisir une unité" value={expenseEditor.draft.unit} /></label>
            <label className="is-wide">Commentaires<textarea onChange={(event) => setExpenseEditor((current) => current ? { ...current, draft: { ...current.draft, comments: event.target.value } } : null)} rows={3} value={expenseEditor.draft.comments} /></label>
            <div className="project-billing-expense-attachments is-wide">
              <label>Pièces jointes<input aria-label="Pièces jointes du service refacturable" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" disabled={busy === 'expense'} type="file" multiple onChange={(event) => {
                const files = Array.from(event.currentTarget.files || []);
                setExpenseEditor((current) => current ? { ...current, files: [...current.files, ...files] } : null);
                event.currentTarget.value = '';
              }} /></label>
              <small>Ajoutez un ou plusieurs justificatifs ; ils seront conservés avec ce service et disponibles dans l’export.</small>
              {expenseEditor.files.length ? <ul aria-label="Fichiers à ajouter">{expenseEditor.files.map((file, index) => <li className="project-billing-expense-attachment" key={`${file.name}-${index}`}>
                <div className="project-billing-expense-attachment-identity"><span title={file.name}>{file.name}</span><small>À ajouter à l’enregistrement</small></div>
                {isManager ? <div className="project-billing-expense-attachment-actions">
                  <label className="sp-button sp-button--secondary project-billing-expense-replace">
                    <RefreshCw aria-hidden="true" size={15} /> Remplacer
                    <input aria-label={`Remplacer le fichier à ajouter ${file.name}`} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" className="sr-only" disabled={Boolean(busy)} type="file" onChange={(event) => {
                      const replacement = event.currentTarget.files?.[0];
                      if (replacement) setExpenseEditor((current) => current ? { ...current, files: current.files.map((pending, fileIndex) => fileIndex === index ? replacement : pending) } : null);
                      event.currentTarget.value = '';
                    }} />
                  </label>
                  <button aria-label={`Retirer la pièce ${file.name}`} className="sp-button sp-button--danger" type="button" disabled={Boolean(busy)} onClick={() => setExpenseEditor((current) => current ? { ...current, files: current.files.filter((_, fileIndex) => fileIndex !== index) } : null)}><Trash2 aria-hidden="true" size={15} /> Supprimer</button>
                </div> : null}
              </li>)}</ul> : null}
              {expenseEditor.id ? <ul aria-label="Pièces jointes enregistrées">{data.documents.filter((document) => document.chargeableExpenseId === expenseEditor.id).map((document) => {
                const change = expenseEditor.documentChanges[document.id];
                const check = attachmentChecks[document.id];
                const hasProblem = check?.status === 'missing' || check?.status === 'invalid' || check?.status === 'unavailable';
                const descriptionId = `expense-editor-document-${document.id}`;
                return <li className="project-billing-expense-attachment" data-document-id={document.id} data-pending-action={change?.action} key={document.id}>
                  <div className="project-billing-expense-attachment-identity">
                    <div className="project-billing-expense-attachment-file">
                      <button aria-describedby={hasProblem ? descriptionId : undefined} className={`sp-button sp-button--secondary project-billing-expense-attachment-name${hasProblem ? ' is-attachment-problem' : ''}`} disabled={Boolean(busy)} title={document.fileName} type="button" onClick={() => void openDocument(document)}><FileText aria-hidden="true" size={15} /><span>{document.fileName}</span><ExternalLink aria-hidden="true" size={12} /></button>
                      {hasProblem ? <span aria-label={`Problème : ${document.fileName}`} className="project-billing-attachment-status is-problem" title={check?.message}><TriangleAlert aria-hidden="true" size={12} strokeWidth={2.5} /></span> : null}
                    </div>
                    {hasProblem ? <span className="sr-only" id={descriptionId}>{check?.message}</span> : null}
                    {change?.action === 'replace' ? <small title={change.file.name}>Nouveau fichier : {change.file.name}</small> : null}
                    {change?.action === 'delete' ? <small>Suppression à l’enregistrement</small> : null}
                  </div>
                  {isManager ? <div className="project-billing-expense-attachment-actions">
                    {change ? <button aria-label={`Annuler la modification de ${document.fileName}`} className="sp-button sp-button--secondary" disabled={Boolean(busy)} onClick={() => clearExpenseDocumentChange(document.id)} type="button"><Undo2 aria-hidden="true" size={15} /> Annuler</button> : null}
                    {change?.action !== 'delete' ? <>
                      <label className="sp-button sp-button--secondary project-billing-expense-replace">
                        <RefreshCw aria-hidden="true" size={15} /> Remplacer
                        <input aria-label={`Remplacer le fichier ${document.fileName}`} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" className="sr-only" disabled={Boolean(busy)} type="file" onChange={(event) => {
                          const replacement = event.currentTarget.files?.[0];
                          if (replacement) stageExpenseDocumentChange({ action: 'replace', document, file: replacement });
                          event.currentTarget.value = '';
                        }} />
                      </label>
                      <button aria-label={`Supprimer le fichier ${document.fileName}`} className="sp-button sp-button--danger" disabled={Boolean(busy)} onClick={() => stageExpenseDocumentChange({ action: 'delete', document })} type="button"><Trash2 aria-hidden="true" size={15} /> Supprimer</button>
                    </> : null}
                  </div> : null}
                </li>;
              })}</ul> : null}
            </div>
            {error ? <p className="project-billing-error is-wide" role="alert">{error}</p> : null}
            <datalist id="project-billing-units">{unitOptions.map((unit) => <option key={unit} value={unit} />)}</datalist>
          </fieldset>
        </AppDialog>
      ) : null}
      {providerEditor ? <ServiceProviderEditorDialog categories={providerCategories} draft={providerEditor} isSaving={busy === 'provider'} onChange={setProviderEditor} onClose={() => setProviderEditor(null)} onSubmit={submitProvider} serviceTypes={providerServiceTypes} /> : null}
      {serviceCatalogOpen ? <ServiceCatalogDialog canManage={isManager} client={client} vessels={vessels} initialMode={serviceCatalogMode} onChanged={updateServiceCatalog} onClose={() => setServiceCatalogOpen(false)} /> : null}
    </section>
  );
}
