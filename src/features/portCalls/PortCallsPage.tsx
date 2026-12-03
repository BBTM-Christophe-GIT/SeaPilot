import type { SupabaseClient } from '@supabase/supabase-js';
import { Anchor, ClipboardCopy, Download, Mail, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { useAuth } from '../auth/AuthProvider';
import { getGmailClientId, type GoogleAuthorizationApi } from '../mailbox/gmailAuthorization';
import { formatPlanningDate, isPlanningLocalDateTime, planningLocalDateTimeToUtc } from '../planning/planningDates';
import { ProjectPortCombobox } from '../projects/ProjectPortCombobox';
import { projectPortContactKey, type ProjectPort } from '../projects/projectPorts';
import type { AppShellOutletContext } from '../shell/AppShell';
import { createGmailDraft, GMAIL_DRAFT_CONFIGURATION_MESSAGE, prepareGmailDraftAuthorization, requestGmailDraftAuthorization } from './gmailDraft';
import {
  downloadPortCallCertificate,
  fetchPortCallCaptainContact,
  fetchPortCallCertificates,
  fetchPortCallCrew,
  fetchPortCallHarbourEmail,
  fetchPortCallProjects,
  fetchPortCallTowedCharacteristics,
  fetchPortCallVesselCharacteristics,
  generatePortCallCrewAttachment,
  savePortCallHarbourEmail,
  type PortCallProject,
} from './portCallData';
import {
  buildPortCallMail,
  copyPortCallMail,
  isPortCallRecipientEmail,
  PORT_CALL_SERVICES,
  PORT_CALL_SUPPLIES,
  PORT_CALL_WASTE_COLLECTION,
  type PortCallService,
  type PortCallSupply,
} from './portCallMail';
import './portCalls.css';

type Result<T> = { data: T } | { error: true };

interface PortCallNotice {
  text: string;
  error?: boolean;
  gmail?: { url: string; composeUrl?: string };
}

interface HarbourEmailEdit {
  value: string;
  saved?: string;
  saving?: boolean;
  saveFailed?: boolean;
}

function usePortCallResource<T>(load: (() => Promise<T>) | null) {
  const [request, setRequest] = useState(0);
  const [resolved, setResolved] = useState<{ load: () => Promise<T>; request: number; result: Result<T> }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    void load().then(
      (data) => { if (active) setResolved({ load, request, result: { data } }); },
      () => { if (active) setResolved({ load, request, result: { error: true } }); },
    );
    return () => { active = false; };
  }, [load, request]);
  return {
    result: resolved?.load === load && resolved.request === request ? resolved.result : undefined,
    retry: () => setRequest((current) => current + 1),
  };
}

function ResourceFeedback({ result, noun, retry }: { result: Result<unknown> | undefined; noun: string; retry: () => void }) {
  if (!result) return <p role="status">Chargement {noun}…</p>;
  if ('error' in result) return (
    <div className="port-call-feedback" role="alert">
      <p>Le chargement {noun} a échoué.</p>
      <button className="sp-button sp-button--secondary" type="button" onClick={retry}>Réessayer</button>
    </div>
  );
  return null;
}

function downloadFile({ filename, blob }: { filename: string; blob: Blob }) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="port-call-field"><span>{label}</span>{children}</label>;
}

function Choices<T extends string>({ legend, options, selected, onChange, detail }: {
  legend: string;
  options: readonly T[];
  selected: readonly T[];
  onChange: (selection: T[]) => void;
  detail?: { option: T; content: ReactNode };
}) {
  return (
    <fieldset className="port-call-choices">
      <legend>{legend}</legend>
      {options.map((option) => {
        const checked = selected.includes(option);
        const choice = (
          <label key={option} className="port-call-check">
            <input type="checkbox" checked={checked}
              onChange={(event) => onChange(options.filter((item) => item === option ? event.target.checked : selected.includes(item)))} />
            {option}
          </label>
        );
        return detail?.option === option
          ? <div key={option} className="port-call-choice-detail">{choice}{checked && detail.content}</div>
          : choice;
      })}
    </fieldset>
  );
}

function PortCallComposer({ client, project, issuerPersonId, accountEmail, publishedOnly }: {
  client: SupabaseClient;
  project: PortCallProject;
  publishedOnly: boolean;
  issuerPersonId: number | null;
  accountEmail?: string;
}) {
  const [vesselId, setVesselId] = useState(project.vessels.length === 1 ? project.vessels[0].id : 0);
  const [departurePort, setDeparturePort] = useState(project.departurePort);
  const [arrivalPort, setArrivalPort] = useState(project.arrivalPort);
  const [arrivalPortKey, setArrivalPortKey] = useState(() => projectPortContactKey(project.arrivalPort));
  const [arrivalQuay, setArrivalQuay] = useState(project.arrivalQuay);
  const [customPort, setCustomPort] = useState(project.arrivalPort);
  const [customPortKey, setCustomPortKey] = useState(arrivalPortKey);
  const [customQuay, setCustomQuay] = useState(project.arrivalQuay);
  const [useCustomPort, setUseCustomPort] = useState(!project.arrivalPort);
  const [harbourEmailEdits, setHarbourEmailEdits] = useState<Record<string, HarbourEmailEdit>>({});
  const harbourEmailSaves = useRef(new Map<string, { email: string; task: Promise<void> }>());
  const [arrival, setArrival] = useState('');
  const [departure, setDeparture] = useState('');
  const [departureDateUnknown, setDepartureDateUnknown] = useState(false);
  const [convoyLengthInput, setConvoyLengthInput] = useState('');
  const [services, setServices] = useState<PortCallService[]>([]);
  const [wasteQuantity, setWasteQuantity] = useState('');
  const [supplies, setSupplies] = useState<PortCallSupply[]>([]);
  const [chosenWatch, setChosenWatch] = useState({ forCrew: '', name: '' });
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<PortCallNotice>();
  const [authApi, setAuthApi] = useState<GoogleAuthorizationApi>();
  const [authError, setAuthError] = useState(false);
  const [authAttempt, setAuthAttempt] = useState(0);
  const operation = useRef<AbortController | null>(null);
  const canUseGmail = Boolean(accountEmail && getGmailClientId());

  useEffect(() => {
    if (!canUseGmail) return;
    let active = true;
    void prepareGmailDraftAuthorization().then(
      (api) => { if (active) setAuthApi(api); },
      () => { if (active) setAuthError(true); },
    );
    return () => { active = false; };
  }, [canUseGmail, authAttempt]);

  useEffect(() => () => operation.current?.abort(), []);

  const vessel = project.vessels.find((item) => item.id === vesselId);
  const hasArrivalDate = isPlanningLocalDateTime(arrival);
  const hasDepartureDate = isPlanningLocalDateTime(departure);
  const arrivalDay = hasArrivalDate ? arrival.slice(0, 10) : '';
  const loadCrew = useCallback(
    () => fetchPortCallCrew(client, { vesselId, date: arrivalDay, issuerPersonId, publishedOnly }),
    [client, vesselId, arrivalDay, issuerPersonId, publishedOnly],
  );
  const loadCertificates = useCallback(() => fetchPortCallCertificates(client, vesselId), [client, vesselId]);
  const loadCharacteristics = useCallback(() => fetchPortCallVesselCharacteristics(client, vesselId), [client, vesselId]);
  const loadTowedCharacteristics = useCallback(
    () => fetchPortCallTowedCharacteristics(client, { projectId: project.id, vesselId }),
    [client, project.id, vesselId],
  );
  const towedResource = usePortCallResource(vesselId ? loadTowedCharacteristics : null);
  const towedCharacteristics = towedResource.result && 'data' in towedResource.result ? towedResource.result.data : undefined;
  const characteristicsResource = usePortCallResource(vesselId ? loadCharacteristics : null);
  const characteristics = characteristicsResource.result && 'data' in characteristicsResource.result
    ? characteristicsResource.result.data : undefined;
  const crewResource = usePortCallResource(vesselId && arrivalDay ? loadCrew : null);
  const certificateResource = usePortCallResource(vesselId ? loadCertificates : null);
  const crew = crewResource.result && 'data' in crewResource.result ? crewResource.result.data : undefined;
  const certificates = certificateResource.result && 'data' in certificateResource.result ? certificateResource.result.data : undefined;
  const crewContextKey = [vesselId, arrivalDay, issuerPersonId].join('/');
  const soleWatch = crew?.watches.length === 1 ? crew.watches[0].name : '';
  const watch = crew?.issuerWatch || soleWatch || (chosenWatch.forCrew === crewContextKey ? chosenWatch.name : '');
  const selectedWatch = crew?.watches.find((item) => item.name === watch);
  const watchExists = Boolean(selectedWatch);
  const incompleteProfiles = selectedWatch?.incompleteProfiles ?? [];
  const availableCertificates = certificates?.filter((item) => item.available);
  const registration = availableCertificates?.find((item) => item.kind === 'registration');
  const hasInsurance = availableCertificates?.some((item) => item.kind === 'insurance');
  const hasRegistration = Boolean(registration);
  const awaitingCrew = Boolean(arrivalDay && (!crew || (crew.watches.length > 0 && !watchExists)));
  const useCaptainContact = Boolean(vessel && !vessel.phone && !vessel.email);
  const loadCaptainContact = useCallback(
    () => fetchPortCallCaptainContact(client, { projectId: project.id, vesselId, date: arrivalDay, watchGroup: watch }),
    [client, project.id, vesselId, arrivalDay, watch],
  );
  const captainContactRequired = useCaptainContact && watchExists;
  const captainContactResource = usePortCallResource(captainContactRequired ? loadCaptainContact : null);
  const captainContactResult = captainContactResource.result;
  const captainContact = captainContactResult && 'data' in captainContactResult ? captainContactResult.data : null;
  const signaturePhone = useCaptainContact ? captainContact?.phone : vessel?.phone;
  const signatureEmail = useCaptainContact ? captainContact?.email : vessel?.email;
  const crewUnavailable = Boolean(crewResource.result && 'error' in crewResource.result);
  const signatureReady = (!awaitingCrew || (crewUnavailable && !useCaptainContact))
    && (!captainContactRequired || Boolean(captainContactResult && 'data' in captainContactResult));
  const canDownloadAttachments = Boolean(availableCertificates && !awaitingCrew && (watchExists || availableCertificates.length > 0));
  const callPort = (useCustomPort ? customPort : arrivalPort).trim();
  const callQuay = (useCustomPort ? customQuay : arrivalQuay).trim();
  const callPortKey = useCustomPort ? customPortKey : arrivalPortKey;
  const loadHarbourEmail = useCallback(() => fetchPortCallHarbourEmail(client, callPortKey), [client, callPortKey]);
  const harbourEmailResource = usePortCallResource(callPortKey ? loadHarbourEmail : null);
  const harbourEmailResult = harbourEmailResource.result;
  const harbourEmailEdit = harbourEmailEdits[callPortKey];
  const savedHarbourEmail = harbourEmailEdit?.saved
    ?? (harbourEmailResult && 'data' in harbourEmailResult ? harbourEmailResult.data : '');
  const harbourEmailValue = harbourEmailEdit?.value ?? savedHarbourEmail;
  const recipientEmail = harbourEmailValue.trim();
  const recipientError = Boolean(recipientEmail && !isPortCallRecipientEmail(recipientEmail));
  const recipientLoading = Boolean(callPortKey && !harbourEmailEdit && !harbourEmailResult);
  const convoyLengthText = convoyLengthInput.trim();
  const parsedConvoyLength = /^\d+(?:[.,]\d)?$/u.test(convoyLengthText) ? Number(convoyLengthText.replace(',', '.')) : Number.NaN;
  const convoyLength = Number.isFinite(parsedConvoyLength) ? parsedConvoyLength : undefined;
  const convoyLengthError = Boolean(convoyLengthText && convoyLength === undefined);
  let timeError = '';
  if (hasArrivalDate) {
    try {
      const arrivalInstant = planningLocalDateTimeToUtc(arrival);
      if (!departureDateUnknown && hasDepartureDate && planningLocalDateTimeToUtc(departure) <= arrivalInstant) {
        timeError = 'Le départ doit être postérieur à l’arrivée.';
      }
    } catch {
      timeError = 'Renseignez des heures locales valides pour l’escale.';
    }
  }
  const mailInputIssues = [
    !vessel && { id: 'vessel', message: project.vessels.length ? 'Sélectionnez un navire.' : 'Aucun navire accessible pour ce projet.' },
    !departurePort.trim() && { id: 'departure-port', message: 'Renseignez le port de départ.' },
    !arrivalPort.trim() && { id: 'arrival-port', message: 'Renseignez le port d’arrivée.' },
    useCustomPort && !callPort && { id: 'call-port', message: 'Renseignez le port d’escale.' },
    recipientError && { id: 'harbour-email', message: 'Renseignez une adresse e-mail de capitainerie valide.' },
    !hasArrivalDate && { id: 'arrival-time', message: 'Renseignez la date et l’heure d’arrivée au port.' },
    !departureDateUnknown && !hasDepartureDate && { id: 'departure-time', message: 'Renseignez la date et l’heure de départ de l’escale ou cochez « Date de départ de l’escale non définie ».' },
    Boolean(timeError) && { id: 'time', message: timeError },
    convoyLengthError && { id: 'convoy-length', message: 'Saisissez une longueur du convoi en mètres avec au plus une décimale.' },
  ].filter((issue) => issue !== false);
  const gmailAttachmentIssues = [
    crew && !watchExists && (crew.watches.length ? 'Sélectionnez une bordée pour générer la crew list et renseigner le capitaine dans la signature.' : 'Aucune crew list disponible pour ce navire à cette date.'),
    certificates && !hasRegistration && 'Certificat d’enregistrement indisponible.',
    certificates && !hasInsurance && 'Aucun certificat d’assurance disponible.',
  ].filter((issue) => typeof issue === 'string');
  const mail = vessel && characteristics !== undefined && towedCharacteristics !== undefined && !mailInputIssues.length
    ? buildPortCallMail({
      vesselName: vessel.name, vesselPhone: signaturePhone, vesselEmail: signatureEmail, captainName: selectedWatch?.captainName,
      departurePort, arrivalPort, callPort, callQuay, recipientEmail: recipientEmail || undefined,
      arrivalDateTime: arrival, departureDateTime: departureDateUnknown ? undefined : departure, services, wasteQuantity, supplies,
      characteristics: characteristics ?? undefined, convoyLength, towedCharacteristics,
    })
    : null;

  function persistHarbourEmail() {
    if (!callPortKey || !harbourEmailEdit || !recipientEmail || recipientError) return;
    const previous = harbourEmailSaves.current.get(callPortKey);
    if (previous ? previous.email === recipientEmail : savedHarbourEmail === recipientEmail) return;

    function settle(saveFailed: boolean) {
      const latest = harbourEmailSaves.current.get(callPortKey)?.task === task;
      if (latest) harbourEmailSaves.current.delete(callPortKey);
      setHarbourEmailEdits((edits) => ({
        ...edits,
        [callPortKey]: {
          ...edits[callPortKey],
          ...(!saveFailed && { saved: recipientEmail }),
          ...(latest && { saving: false, saveFailed }),
        },
      }));
    }

    const task: Promise<void> = (previous?.task ?? Promise.resolve())
      .then(() => savePortCallHarbourEmail(client, callPortKey, recipientEmail))
      .then(() => settle(false), () => settle(true));
    harbourEmailSaves.current.set(callPortKey, { email: recipientEmail, task });
    setHarbourEmailEdits((edits) => ({
      ...edits, [callPortKey]: { ...edits[callPortKey], saving: true, saveFailed: false },
    }));
  }

  function changeCustomPort(value: string, selectedPort?: ProjectPort) {
    const key = selectedPort ? projectPortContactKey(value, selectedPort) : '';
    setCustomPort(value);
    setCustomPortKey(key);
    if (key && key === arrivalPortKey && key !== customPortKey) setCustomQuay(arrivalQuay);
    else if (value !== customPort || (key && customPortKey && key !== customPortKey)) setCustomQuay('');
  }

  async function run(label: string, action: (signal: AbortSignal) => Promise<PortCallNotice>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(label);
    setNotice(undefined);
    try {
      const result = await action(controller.signal);
      if (!controller.signal.aborted) setNotice(result);
    } catch (error) {
      if (!controller.signal.aborted) setNotice({ text: error instanceof Error ? error.message : 'L’action a échoué. Réessayez.', error: true });
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy('');
    }
  }

  function prepareAttachments() {
    return Promise.all([
      ...(crew && watchExists ? [generatePortCallCrewAttachment(client, crew, watch)] : []),
      ...(availableCertificates ?? []).map((certificate) => downloadPortCallCertificate(client, certificate)),
    ]);
  }

  function downloadAttachments() {
    if (!canDownloadAttachments) return;
    void run('Préparation des pièces jointes…', async (signal) => {
      const attachments = await prepareAttachments();
      signal.throwIfAborted();
      attachments.forEach(downloadFile);
      if (attachments.length === 1) return { text: 'Le téléchargement du fichier a été demandé.' };
      return { text: 'Le téléchargement de ' + attachments.length + ' fichiers a été demandé. Si votre navigateur le demande, autorisez les téléchargements multiples.' };
    });
  }

  function openInGmail() {
    if (!authApi || !accountEmail || !mail || recipientLoading || !signatureReady || !watchExists || !hasInsurance || !hasRegistration) return;
    persistHarbourEmail();
    void run('Préparation du message Gmail…', async (signal) => {
      const token = await requestGmailDraftAuthorization(authApi, accountEmail, signal);
      signal.throwIfAborted();
      const attachments = await prepareAttachments();
      signal.throwIfAborted();
      const draft = await createGmailDraft({ token, accountEmail, mail, attachments, signal });
      signal.throwIfAborted();
      if (draft.composeUrl) window.open(draft.composeUrl, '_blank', 'noopener,noreferrer');
      return { text: 'Le message est prêt dans Gmail avec ' + attachments.length + ' pièces jointes.', gmail: draft };
    });
  }

  const quayField = (
    <Field label="Quai d’escale (facultatif)">
      <input value={useCustomPort ? customQuay : arrivalQuay}
        onChange={(event) => {
          const value = event.target.value;
          const samePort = Boolean(arrivalPortKey && arrivalPortKey === customPortKey);
          if (useCustomPort || samePort) setCustomQuay(value);
          if (!useCustomPort || samePort) setArrivalQuay(value);
        }} />
    </Field>
  );
  const harbourEmailField = (
    <div className="port-call-harbour-email">
      <Field label="e-mail de la Capitainerie">
        <input type="email" autoComplete="off" value={harbourEmailValue} maxLength={254}
          disabled={!callPortKey} aria-invalid={recipientError || undefined}
          aria-describedby={recipientError ? 'port-call-mail-issue-harbour-email' : undefined}
          onBlur={persistHarbourEmail} onKeyDown={(event) => { if (event.key === 'Enter') persistHarbourEmail(); }}
          onChange={(event) => {
            const value = event.target.value;
            setHarbourEmailEdits((edits) => ({
              ...edits,
              [callPortKey]: { ...edits[callPortKey], value, saveFailed: false },
            }));
          }} />
      </Field>
      {!harbourEmailEdit?.saved && callPortKey && (!harbourEmailEdit || harbourEmailResult) && (
        <ResourceFeedback result={harbourEmailResult} noun="de l’adresse de la capitainerie" retry={harbourEmailResource.retry} />
      )}
      {harbourEmailEdit?.saving && <p role="status">Enregistrement de l’adresse…</p>}
      {harbourEmailEdit?.saveFailed && (
        <div className="port-call-feedback" role="alert">
          <p>Impossible d’enregistrer l’adresse de la capitainerie.</p>
          <button type="button" className="sp-button sp-button--secondary" onClick={persistHarbourEmail}>Réessayer</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="port-call-composer">
      <div className="port-call-grid">
        <fieldset className="sp-panel port-call-card port-call-fields" disabled={Boolean(busy)}>
          <legend className="port-call-sr-only">Détails de l’escale</legend>
          <h2>Détails de l’escale</h2>
          {project.vessels.length > 1 ? (
            <Field label="Navire">
              <select value={vesselId} onChange={(event) => setVesselId(Number(event.target.value))}>
                <option value="0">Sélectionner un navire</option>
                {project.vessels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
          ) : <p><strong>Navire</strong> {vessel?.name || 'Aucun navire accessible pour ce projet'}</p>}
          {project.departurePort ? (
            <dl className="port-call-location"><dt>Port de départ du projet</dt><dd>{project.departurePort}</dd></dl>
          ) : (
            <div className="port-call-field">
              <label htmlFor="port-call-departure-port">Renseigner le port de départ</label>
              <ProjectPortCombobox id="port-call-departure-port" value={departurePort} onChange={setDeparturePort} disabled={Boolean(busy)} />
            </div>
          )}
          <div className="port-call-port-details">
            {project.arrivalPort ? (
              <dl className="port-call-location"><dt>Port d’arrivée du projet</dt><dd>{project.arrivalPort}</dd></dl>
            ) : (
              <div className="port-call-field" onBlur={() => {
                if (!arrivalPortKey) setArrivalPortKey(projectPortContactKey(arrivalPort));
              }}>
                <label htmlFor="port-call-arrival-port">Port d’arrivée du projet</label>
                <ProjectPortCombobox id="port-call-arrival-port" value={arrivalPort} onChange={(value) => {
                  setArrivalPort(value);
                  setArrivalPortKey('');
                }} onSelectPort={(port) => setArrivalPortKey(projectPortContactKey(port.port, port))} disabled={Boolean(busy)} />
              </div>
            )}
            {!useCustomPort && quayField}
            {!useCustomPort && harbourEmailField}
          </div>
          <label className="port-call-check">
            <input type="checkbox" checked={useCustomPort} onChange={(event) => setUseCustomPort(event.target.checked)} />
            Saisir un autre port d’escale
          </label>
          {useCustomPort && (
            <div className="port-call-port-details">
              <div className="port-call-field" onBlur={() => {
                if (customPortKey) return;
                const key = projectPortContactKey(customPort);
                setCustomPortKey(key);
                if (key && key === arrivalPortKey) setCustomQuay(arrivalQuay);
              }}>
                <label htmlFor="port-call-alternative-port">Port d’escale</label>
                <ProjectPortCombobox id="port-call-alternative-port" value={customPort}
                  onChange={changeCustomPort} onSelectPort={(port) => changeCustomPort(port.port, port)} disabled={Boolean(busy)} />
              </div>
              {quayField}
              {harbourEmailField}
            </div>
          )}
          <div className="port-call-time">
            <Field label="Date et heure d’arrivée au port">
              <input type="datetime-local" value={arrival} onChange={(event) => setArrival(event.target.value)}
                aria-describedby={hasArrivalDate ? undefined : 'port-call-mail-issue-arrival-time'} />
            </Field>
            <Field label="Date et heure de départ de l’escale">
              <input type="datetime-local" value={departureDateUnknown ? '' : departure} disabled={departureDateUnknown}
                aria-describedby={!departureDateUnknown && !hasDepartureDate ? 'port-call-mail-issue-departure-time' : undefined}
                onChange={(event) => setDeparture(event.target.value)} />
            </Field>
          </div>
          <label className="port-call-check">
            <input type="checkbox" checked={departureDateUnknown} onChange={(event) => setDepartureDateUnknown(event.target.checked)} />
            Date de départ de l’escale non définie
          </label>
          <p className="port-call-muted">Heures locales de Paris</p>
          <Field label="Longueur totale du convoi (m, facultatif)">
            <input type="text" inputMode="decimal" value={convoyLengthInput}
              aria-invalid={convoyLengthError || undefined}
              aria-describedby={convoyLengthError ? 'port-call-mail-issue-convoy-length' : undefined}
              onChange={(event) => setConvoyLengthInput(event.target.value)} />
          </Field>
          <Choices legend="Besoin de services portuaires" options={PORT_CALL_SERVICES} selected={services} onChange={setServices}
            detail={{ option: PORT_CALL_WASTE_COLLECTION, content: (
              <Field label="Quantité de déchets">
                <input type="text" placeholder="Ex. 1,5 m³" value={wasteQuantity} onChange={(event) => setWasteQuantity(event.target.value)} />
              </Field>
            ) }} />
          <Choices legend="Avitaillement" options={PORT_CALL_SUPPLIES} selected={supplies} onChange={setSupplies} />
        </fieldset>

        <section className="sp-panel port-call-card" aria-labelledby="port-call-attachments">
          <header className="port-call-attachment-heading">
            <h2 id="port-call-attachments">Pièces jointes</h2>
            <button type="button" className="sp-button sp-button--secondary"
              disabled={!canDownloadAttachments || Boolean(busy)} onClick={downloadAttachments}>
              <Download size={16} aria-hidden="true" /> Télécharger toutes les pièces
            </button>
          </header>
          <h3>Crew list Excel</h3>
          {!vessel || !arrivalDay ? <p>Sélectionnez un navire et renseignez l’arrivée.</p> : (
            <ResourceFeedback result={crewResource.result} noun="des bordées" retry={crewResource.retry} />
          )}
          {crew && (crew.watches.length === 0 ? <p>Aucune bordée accessible pour ce navire à cette date.</p> : (
            <>
              {crew.issuerWatch ? <p>Bordée de l’émetteur <strong>{crew.issuerWatch}</strong></p> : (
                <Field label="Bordée pour la crew list">
                  <select value={watch} disabled={Boolean(busy)}
                    onChange={(event) => setChosenWatch({ forCrew: crewContextKey, name: event.target.value })}>
                    {!soleWatch && <option value="">Choisir une bordée</option>}
                    {crew.watches.map((item) => (
                      <option key={item.name} value={item.name}>{item.name} · {item.captainName || 'Capitaine non renseigné'}</option>
                    ))}
                  </select>
                </Field>
              )}
              {incompleteProfiles.length > 0 && <p className="port-call-muted">Données incomplètes ou indisponibles pour {incompleteProfiles.join(', ')}.</p>}
              <button className="sp-button sp-button--secondary" type="button" disabled={!watchExists || Boolean(busy)}
                onClick={() => void run('Génération de la crew list…', async (signal) => {
                  const file = await generatePortCallCrewAttachment(client, crew, watch);
                  signal.throwIfAborted();
                  downloadFile(file);
                  return { text: 'La crew list Excel est prête.' };
                })}>
                <Download size={16} aria-hidden="true" /> Télécharger la crew list
              </button>
            </>
          ))}
          <h3>Certificat d’enregistrement de navire</h3>
          {certificates && !hasRegistration && <p>Aucun certificat d’enregistrement disponible.</p>}
          {renderCertificates('registration')}
          <h3>Certificats d’assurance</h3>
          {certificates && !hasInsurance && <p>Aucun certificat d’assurance disponible.</p>}
          {renderCertificates('insurance')}
          {vessel ? <ResourceFeedback result={certificateResource.result} noun="des certificats" retry={certificateResource.retry} />
            : <p>Sélectionnez un navire pour afficher ses certificats.</p>}
        </section>
      </div>

      <section className="sp-panel port-call-card" aria-labelledby="port-call-mail">
        <h2 id="port-call-mail">Aperçu du mail</h2>
        {mailInputIssues.length > 0 && (
          <div className="port-call-missing" role="status" aria-labelledby="port-call-mail-issues">
            <p id="port-call-mail-issues"><strong>Informations à compléter pour générer le mail</strong></p>
            <ul>{mailInputIssues.map(({ id, message }) => <li key={id} id={`port-call-mail-issue-${id}`}>{message}</li>)}</ul>
          </div>
        )}
        {vessel && (
          <>
            <ResourceFeedback result={characteristicsResource.result} noun="des caractéristiques du navire" retry={characteristicsResource.retry} />
            <ResourceFeedback result={towedResource.result} noun="des caractéristiques du remorqué" retry={towedResource.retry} />
          </>
        )}
        {mail && (
          <>
            {mail.recipientEmail && <p><strong>Destinataire</strong> {mail.recipientEmail}</p>}
            <p><strong>Objet</strong> {mail.subject}</p>
            <div className="port-call-mail-preview" dangerouslySetInnerHTML={{ __html: mail.html }} />
            {captainContactRequired && (
              <ResourceFeedback result={captainContactResult} noun="des coordonnées du capitaine" retry={captainContactResource.retry} />
            )}
            {signatureReady && (!signaturePhone || !signatureEmail) && (
              <p className="port-call-muted">{useCaptainContact
                ? 'Les coordonnées du capitaine de cette bordée sont incomplètes ou indisponibles.'
                : 'Complétez les coordonnées du navire dans Navires pour les reprendre dans la signature.'}</p>
            )}
            {gmailAttachmentIssues.length > 0 && (
              <div className="port-call-missing" role="status" aria-labelledby="port-call-gmail-issues">
                <p id="port-call-gmail-issues"><strong>Pièces manquantes pour ouvrir le mail dans Gmail</strong></p>
                <ul>{gmailAttachmentIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
              </div>
            )}
          </>
        )}
        {canUseGmail && authError && (
          <div className="port-call-feedback" role="alert">
            <p>{GMAIL_DRAFT_CONFIGURATION_MESSAGE}</p>
            <button type="button" className="sp-button sp-button--secondary" onClick={() => {
              setAuthError(false);
              setAuthAttempt((current) => current + 1);
            }}>Réessayer la connexion</button>
          </div>
        )}
        <div className="sp-toolbar port-call-actions">
          <button type="button" className="sp-button sp-button--secondary" disabled={!mail || !signatureReady || Boolean(busy)}
            onClick={() => {
              if (mail) void run('Copie du mail…', async () => {
                persistHarbourEmail();
                await copyPortCallMail(mail);
                return { text: 'Le mail a été copié.' };
              });
            }}>
            <ClipboardCopy size={16} aria-hidden="true" /> Copier le mail
          </button>
          <button type="button" className="sp-button sp-button--primary"
            disabled={!mail || recipientLoading || !signatureReady || !authApi || !watchExists || !hasInsurance || !hasRegistration || Boolean(busy)}
            onClick={openInGmail}>
            <Mail size={16} aria-hidden="true" /> Ouvrir dans Gmail
          </button>
        </div>
        {!canUseGmail && <p role="status">{GMAIL_DRAFT_CONFIGURATION_MESSAGE}</p>}
        {canUseGmail && !authApi && !authError && <p role="status">Chargement de la connexion Gmail…</p>}
      </section>
      <div className="port-call-status" aria-live="polite">
        {busy && <p role="status">{busy}</p>}
        {notice && (
          <p role={notice.error ? 'alert' : 'status'}>
            {notice.text}{' '}
            {notice.gmail?.composeUrl && (
              <><a href={notice.gmail.composeUrl} target="_blank" rel="noopener noreferrer">Ouvrir la rédaction Gmail</a>{' '}</>
            )}
            {notice.gmail && <a href={notice.gmail.url} target="_blank" rel="noopener noreferrer">Ouvrir mes brouillons Gmail</a>}
          </p>
        )}
      </div>
    </div>
  );

  function renderCertificates(kind: 'insurance' | 'registration') {
    const documents = certificates?.filter((item) => item.kind === kind);
    if (!documents?.length) return null;
    return (
      <ul className="port-call-documents">
        {documents.map((certificate) => (
          <li key={certificate.id}>
            <button className="sp-button sp-button--secondary" type="button" disabled={Boolean(busy) || !certificate.available}
              onClick={() => void run('Téléchargement du certificat…', async (signal) => {
                const file = await downloadPortCallCertificate(client, certificate);
                signal.throwIfAborted();
                downloadFile(file);
                return { text: 'Le certificat est prêt.' };
              })}>
              <Download size={16} aria-hidden="true" /> {certificate.name}{!certificate.available ? ' · Fichier indisponible' : certificate.status === 'expired' ? ' · Expiré' : ''}
            </button>
          </li>
        ))}
      </ul>
    );
  }
}

function PortCallProjectPicker({ client, issuerPersonId, accountEmail, publishedOnly }: {
  client: SupabaseClient;
  publishedOnly: boolean;
  issuerPersonId: number | null;
  accountEmail?: string;
}) {
  const [projectId, setProjectId] = useState(0);
  const loadProjects = useCallback(() => fetchPortCallProjects(client), [client]);
  const { result, retry } = usePortCallResource(loadProjects);
  const projects = result && 'data' in result ? result.data : undefined;
  const project = projects?.find((item) => item.id === projectId);

  return (
    <>
      <section className="sp-panel port-call-card" aria-labelledby="port-call-projects">
        <h2 id="port-call-projects">Projets des cinq prochains jours</h2>
        <ResourceFeedback result={result} noun="des projets" retry={retry} />
        {projects && (projects.length ? (
          <Field label="Projet">
            <select autoFocus value={projectId} onChange={(event) => setProjectId(Number(event.target.value))}>
              <option value="0">Sélectionner un projet du planning</option>
              {projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {formatPlanningDate(item.startsOn)}
                  {item.endsOn !== item.startsOn ? ' au ' + formatPlanningDate(item.endsOn) : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : <p>Aucun projet accessible sur cette période.</p>)}
        {Boolean(projects?.length) && !project && (
          <p className="port-call-missing" role="status">Sélectionnez un projet du planning pour générer le mail.</p>
        )}
      </section>
      {project && <PortCallComposer key={project.id} client={client} project={project} issuerPersonId={issuerPersonId}
        accountEmail={accountEmail} publishedOnly={publishedOnly} />}
    </>
  );
}

export function PortCallsPage() {
  const { client, currentPerson, previewMode, roles } = useOutletContext<AppShellOutletContext>();
  const { session } = useAuth();
  const [request, setRequest] = useState(0);

  return (
    <div className="port-call-page">
      <header className="sp-module-header port-call-heading">
        <h1><Anchor size={26} aria-hidden="true" /> Demande d’escale</h1>
      </header>
      <ModuleRibbon ariaLabel="Commandes de la demande d’escale" singleRow>
        <ModuleRibbonGroup label="Demande d’escale">
          <ModuleRibbonCommand icon={<Plus size={22} aria-hidden="true" />} label="Nouvelle demande"
            onClick={() => setRequest((current) => current + 1)} />
        </ModuleRibbonGroup>
      </ModuleRibbon>
      {request > 0 && (
        <PortCallProjectPicker key={[session?.user.id, request].join('/')} client={client}
          issuerPersonId={currentPerson?.id ?? null}
          publishedOnly={!roles.some((role) => ['admin', 'direction', 'armement'].includes(role))} accountEmail={previewMode ? undefined : session?.user.email} />
      )}
    </div>
  );
}
