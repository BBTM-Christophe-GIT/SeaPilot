import { disciplinaryBodyHasContent, disciplinaryBodyToHtml, disciplinaryBodyToPlainText, disciplinaryTextToHtml } from './disciplinaryRichText';
import { isPlanningDate, isPlanningLocalDateTime } from '../planning/planningDates';

import { REASONS, maritimeCitation, type ReasonKey } from './disciplinaryReasons';
export { REASONS, type ReasonKey };

export const LEGAL_REVIEWED_ON = '2026-12-21';
export const LEGAL_SOURCES = [
  { label: 'Service Public · licenciement pour motif personnel', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/N480' },
  { label: 'Modèle de convocation', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/R58714' },
  { label: 'Modèle de licenciement disciplinaire', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/R58717' },
  { label: 'Service Public · sanctions disciplinaires', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2234' },
  { label: 'Service Public · faute et conséquences', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F1137' },
  { label: 'Service Public · procédure de licenciement', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2839' },
  { label: 'Service Public · indemnité de licenciement', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F987' },
  { label: 'Service Public · recours et délais', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2360' },
  { label: 'Service Public · modification du contrat', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2339' },
] as const;

export const MARITIME_SOURCES = [
  { label: 'Discipline du bord · L. 5531-4', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023079876' },
  { label: 'Sanctions du bord · L. 5531-5', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023079874' },
  { label: 'Enquête de bord · R. 5531-1 à R. 5531-6', url: 'https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000023086525/LEGISCTA000037337909/' },
  { label: 'Mandat du capitaine · décret 78-389, art. 25-1', url: 'https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000702494' },
  { label: 'Préavis du marin · L. 5542-43 et L. 5542-44', url: 'https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000023086525/LEGISCTA000023091348/' },
  { label: 'Rapatriement · L. 5542-29', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023079736' },
  { label: 'Frais de rapatriement · L. 5542-33', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000027724861' },
  { label: 'Relevé de services · L. 5542-39-1', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000027719706' },
  { label: 'Litiges maritimes · L. 5542-48', url: 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000039786140' },
  { label: 'Ministère chargé de la Mer · litiges individuels', url: 'https://www.mer.gouv.fr/relations-individuelles-du-travail-maritime' },
] as const;

export const FAULTS = {
  simple: { label: 'Faute simple', definition: 'Manquement professionnel qui permet le maintien dans l’entreprise. Un licenciement suppose néanmoins une cause réelle et sérieuse.' },
  grave: { label: 'Faute grave', definition: 'Manquement rendant impossible le maintien dans l’entreprise, même pendant le préavis. La gravité dépend des circonstances et des fonctions exercées.' },
  lourde: { label: 'Faute lourde', definition: 'Faute d’une particulière gravité assortie d’une intention de nuire à l’employeur, à établir distinctement. La consommation d’alcool ou de stupéfiants ne suffit pas à établir cette intention.' },
} as const;

export const SANCTIONS = {
  avertissement: { label: 'Avertissement', definition: 'Reproche écrit et motivé sans suspension du contrat.' },
  blame: { label: 'Blâme', definition: 'Réprobation formelle et écrite. Vérifier les effets prévus par le règlement intérieur : un blâme affectant la carrière appelle un entretien.' },
  mise_a_pied: { label: 'Mise à pied disciplinaire', definition: 'Suspension temporaire du contrat et de la rémunération. La durée maximale doit être prévue par le règlement intérieur applicable.' },
  mutation: { label: 'Mutation disciplinaire', definition: 'Changement d’affectation ou de lieu de travail. Une modification du contrat exige l’accord du salarié.' },
  retrogradation: { label: 'Rétrogradation', definition: 'Abaissement de la position hiérarchique. La modification du contrat nécessite l’accord exprès du salarié.' },
  licenciement: { label: 'Licenciement disciplinaire (CDI)', definition: 'Rupture du CDI pour faute simple, grave ou lourde, après une procédure de licenciement pour motif personnel.' },
} as const;

export type FaultKey = keyof typeof FAULTS;
export type SanctionKey = keyof typeof SANCTIONS;
export type LetterKind = 'convocation' | 'notification' | 'conservatoire';
export const LETTER_KINDS: Record<LetterKind, string> = {
  convocation: 'Convocation à un entretien préalable', notification: 'Notification / proposition de sanction', conservatoire: 'Mise à pied conservatoire',
};

export interface DisciplinaryPerson {
  id: number; companyId: number; firstName: string; lastName: string; functionLabel: string;
  postalAddress: string; hiredOn: string; departedOn: string; contractType: string;
}
export interface DisciplinaryForm {
  employeeName: string; address: string; fault: FaultKey; sanction: SanctionKey; reason: ReasonKey;
  facts: string; factsOn: string; knownOn: string; vessel: string; evidence: string; rules: string;
  summonsSentOn: string; summonsReceivedOn: string; interviewAt: string; interviewPlace: string; explanations: string;
  notificationOn: string; extraHolidays: string; optionalInterview: boolean; representatives: boolean;
  advisorAddresses: string; contractType: string; protectedEmployee: boolean;
  sanctionDetails: string; harmfulIntent: string;
  // Optional for dossiers saved before the guided procedure.
  maritime?: boolean; captainMandate?: boolean; summonsDelivery?: 'registered' | 'hand';
  municipalityAddress?: string; interviewOutcome?: 'scheduled' | 'held' | 'absent';
  dismissalSummonsConfirmed?: boolean;
}
export interface DisciplinaryLetter {
  kind: LetterKind; date: string; subject: string; body: string;
  employeeName: string; address: string; emitterName: string; emitterFunction: string; signatureDataUrl: string;
  reviewedForm?: string;
}
export interface DisciplinaryCase {
  id: string; company_id: number; person_id: number; case_date: string; data: DisciplinaryForm;
  letter: DisciplinaryLetter | null; updated_at: string;
  // The list query includes the last recorded step. RPCs return only the case itself.
  last_step?: { step: string }[];
  letter_drafts?: Partial<Record<LetterKind, DisciplinaryLetter>>;
  issuer_id: string; workflow_status: 'draft' | 'in_review' | 'validated';
  validated_at?: string | null; validated_by?: string | null;
}
export function caseLetter(record: DisciplinaryCase, kind: LetterKind) {
  return record.letter?.kind === kind ? record.letter : record.letter_drafts?.[kind];
}
export function withActiveLetter(record: DisciplinaryCase, letter: DisciplinaryLetter): DisciplinaryCase {
  if (record.workflow_status === 'validated') return record;
  const drafts = { ...record.letter_drafts };
  if (record.letter) drafts[record.letter.kind] = record.letter;
  delete drafts[letter.kind];
  return { ...record, letter, letter_drafts: drafts };
}
export interface DisciplinaryDocument {
  id: string; case_id: string; file_name: string; drive_path: string; drive_url: string; document_date: string;
  kind: 'letter' | 'attachment'; created_at: string; letter_snapshot: DisciplinaryLetter | null;
}

export function formFingerprint(form: DisciplinaryForm): string {
  return JSON.stringify(Object.fromEntries(Object.entries(form).sort(([a], [b]) => a.localeCompare(b))));
}
export function isLetterReviewed(form: DisciplinaryForm, letter: DisciplinaryLetter): boolean {
  try { return formFingerprint(JSON.parse(letter.reviewedForm || 'null')) === formFingerprint(form); }
  catch { return false; }
}
export function todayParis(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function frenchDate(value: string): string {
  const key = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key.split('-').reverse().join('/') : 'à renseigner';
}
export function personName(person: Pick<DisciplinaryPerson, 'firstName' | 'lastName'>): string {
  return `${person.firstName} ${person.lastName.toLocaleUpperCase('fr-FR')}`.trim();
}
export function isEmployed(person: DisciplinaryPerson, on = todayParis()): boolean {
  return Boolean(person.hiredOn && person.hiredOn <= on && (!person.departedOn || person.departedOn > on));
}
export function initialForm(person: DisciplinaryPerson): DisciplinaryForm {
  return {
    employeeName: personName(person), address: person.postalAddress, fault: 'simple', sanction: 'avertissement',
    reason: 'autre', facts: '', factsOn: todayParis(), knownOn: todayParis(), vessel: '', evidence: '', rules: '',
    summonsSentOn: '', summonsReceivedOn: '', interviewAt: '', interviewPlace: '', explanations: '', notificationOn: '', extraHolidays: '',
    optionalInterview: false, representatives: true, advisorAddresses: '', contractType: person.contractType || '',
    protectedEmployee: false, sanctionDetails: '', harmfulIntent: '',
    maritime: false, captainMandate: false, summonsDelivery: 'registered', municipalityAddress: '',
    interviewOutcome: 'scheduled', dismissalSummonsConfirmed: false,
  };
}
export function requiresInterview(form: DisciplinaryForm): boolean {
  return !['avertissement', 'blame'].includes(form.sanction) || form.optionalInterview
    || Boolean(form.summonsSentOn || form.summonsReceivedOn);
}

// UTC date-only arithmetic avoids daylight-saving and browser time-zone drift.
function parseDay(value: string): Date {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.slice(0, 10)) || Number.isNaN(+date) || date.toISOString().slice(0, 10) !== value.slice(0, 10)) throw new Error('Date invalide.');
  return date;
}
function key(date: Date): string { return date.toISOString().slice(0, 10); }
function next(date: Date): Date { return new Date(+date + 86_400_000); }
export function frenchHolidays(year: number): string[] {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month - 1, day, 12));
  return [...['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map((v) => `${year}-${v}`),
    ...[1, 39, 50].map((offset) => key(new Date(+easter + offset * 86_400_000)))];
}
function isHoliday(date: Date, extra: string[]): boolean { return [...frenchHolidays(date.getUTCFullYear()), ...extra].includes(key(date)); }
function extendExpiry(date: Date, extra: string[]): Date {
  while ([0, 6].includes(date.getUTCDay()) || isHoliday(date, extra)) date = next(date);
  return date;
}
export function monthDeadline(value: string, months: number, extra: string[] = []): string {
  const date = parseDay(value), originalDay = date.getUTCDate();
  date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(originalDay, last));
  return key(extendExpiry(date, extra));
}
export function afterClearWorkingDays(value: string, count: number, extra: string[] = []): string {
  let date = parseDay(value), elapsed = 0;
  while (elapsed < count) { date = next(date); if (date.getUTCDay() !== 0 && !isHoliday(date, extra)) elapsed++; }
  date = next(extendExpiry(date, extra));
  while (date.getUTCDay() === 0 || isHoliday(date, extra)) date = next(date);
  return key(date);
}
function extraDays(form: DisciplinaryForm) {
  return form.extraHolidays.split(/[\s,;]+/).filter(Boolean);
}
export function invalidDisciplinaryDate(form: DisciplinaryForm, letter?: DisciplinaryLetter | null): string {
  const dates = [form.factsOn, form.knownOn, form.summonsSentOn, form.summonsReceivedOn, form.notificationOn, letter?.date, ...extraDays(form)];
  if (dates.some(date => date && !isPlanningDate(date)) || (form.interviewAt && !isPlanningLocalDateTime(form.interviewAt))) {
    return 'Date invalide. Vérifiez le jour, le mois et les quatre chiffres de l’année.';
  }
  if (form.factsOn && form.knownOn && form.factsOn > form.knownOn) return 'La connaissance des faits ne peut précéder les faits.';
  if (form.summonsSentOn && form.summonsReceivedOn && form.summonsSentOn > form.summonsReceivedOn) return 'La remise de la convocation ne peut précéder son envoi.';
  return '';
}
export function deadlines(form: DisciplinaryForm) {
  const extra = extraDays(form);
  const interview = requiresInterview(form) && isPlanningLocalDateTime(form.interviewAt);
  return {
    initiateBy: isPlanningDate(form.knownOn) ? monthDeadline(form.knownOn, 2, extra) : '',
    interviewFrom: form.sanction === 'licenciement' && isPlanningDate(form.summonsReceivedOn) ? afterClearWorkingDays(form.summonsReceivedOn, 5, extra) : '',
    notifyFrom: interview ? afterClearWorkingDays(form.interviewAt, 2, extra) : '',
    notifyBy: interview ? monthDeadline(form.interviewAt, 1, extra) : '',
  };
}

export function procedureNotes(form: DisciplinaryForm) {
  const dismissal = form.sanction === 'licenciement';
  const interview = requiresInterview(form);
  return [
    { title: 'Vérifier les faits', text: 'Engager la procédure dans les 2 mois suivant la connaissance des faits, sauf exception telle que des poursuites pénales. Vérifier la convention, le règlement intérieur et les protections du salarié.' },
    ...(form.maritime ? [{
      title: 'Enquête de bord',
      text: 'En cas de faute de bord, le capitaine inscrit l’ouverture de l’enquête au livre de bord et entend l’intéressé dans les 24 h de cette ouverture ainsi que les témoins. Garantir compréhension, communications et assistance par un représentant du personnel ou un majeur embarqué. Présenter le rapport pour signature, noter tout refus, remettre copie et consigner la remise. Transmettre au directeur interrégional de la mer du lieu d’immatriculation au plus tard au retour dans un port. Cette audition est distincte de l’entretien de l’employeur.',
    }] : []),
    ...(interview ? [
      { title: 'Convoquer', text: 'Indiquer l’objet, la date, l’heure, le lieu et les possibilités d’assistance. Garder la preuve de remise ou de première présentation. ' + (dismissal
        ? 'Laisser 5 jours ouvrables complets après cette date et avant l’entretien. Mentionner le licenciement envisagé.'
        : 'Accorder un délai raisonnable de préparation.') },
      { title: 'Tenir l’entretien', text: 'Présenter les motifs envisagés, écouter les explications et les consigner. Une absence ne constitue pas une faute. Garder la décision ouverte pendant l’entretien.' },
    ] : [{ title: 'Entretien facultatif', text: 'Un avertissement ou un blâme sans incidence sur l’emploi, la présence, la carrière ou la rémunération peut en principe être notifié directement. Vérifier les règles conventionnelles. Un entretien choisi déclenche les délais de notification.' }]),
    { title: 'Décider et notifier', text: (interview ? 'Attendre 2 jours ouvrables entiers après la date fixée et notifier dans le mois qui suit, même en cas d’absence. ' : '')
      + 'Classer sans suite ou motiver la mesure proportionnée par écrit. '
      + (dismissal ? 'Faire signer par l’employeur ou son mandataire et envoyer par recommandé avec avis de réception, sauf remise à bord sous mandat spécial.' : 'Notifier par recommandé avec avis de réception ou remise contre décharge.') },
    ...(['mutation', 'retrogradation'].includes(form.sanction) ? [{ title: 'Accord du salarié', text: 'Obtenir son accord exprès pour une modification du contrat. Un refus ne constitue pas une nouvelle faute. Vérifier la procédure et les délais avant toute autre mesure.' }] : []),
    ...(form.sanction === 'mise_a_pied' ? [{ title: 'Durée de suspension', text: 'Préciser durée et dates dans la limite prévue par le règlement intérieur. La mise à pied conservatoire est une mesure provisoire distincte qui impose d’engager rapidement la procédure.' }] : []),
    ...(dismissal ? [
      { title: 'Préavis et indemnités', text: form.fault !== 'simple'
        ? 'Faute grave ou lourde établie, sans préavis ni indemnité légale de licenciement, sauf disposition plus favorable. Indemniser les congés acquis non pris.'
        : (form.maritime
          ? 'Vérifier le contrat et la convention. Pour le même employeur, 1 mois entre 1 et moins de 2 ans de services continus avec 6 mois d’embarquement effectif continu, 2 mois dès 2 ans de services continus. Prévoir au moins un quart du préavis rémunéré à terre au port le plus proche de la résidence, hors congés.'
          : 'Vérifier contrat et convention. En principe, 1 mois de préavis à partir de 6 mois d’ancienneté, 2 mois dès 2 ans. En dessous de 6 mois, vérifier les textes et usages.')
        + ' Vérifier les indemnités de licenciement, de dispense de préavis et de congés.' },
      { title: 'Après la notification', text: 'Le salarié peut demander des précisions dans les 15 jours. L’employeur a 15 jours après réception pour répondre. Préparer les documents de fin de contrat.' + (form.maritime ? ' Prévoir le relevé de services, organiser le rapatriement et avancer les frais même en cas de débarquement pour faute grave.' : '') },
    ] : []),
    { title: 'Garanties', text: 'Aucune sanction automatique ou pécuniaire. Ne pas sanctionner deux fois les mêmes faits ni invoquer une sanction de plus de 3 ans. Exclure les motifs discriminatoires, l’exercice légitime d’un droit et les signalements protégés. Consigner la suite donnée dans l’onglet correspondant.' },
    { title: 'Contestation', text: form.maritime
      ? 'Pour un différend entre un marin et son employeur, saisir la DDTM pour une tentative de conciliation avant de saisir le tribunal judiciaire (L. 5542-48). Vérifier les règles propres au capitaine.'
      : 'Conseil de prud’hommes. Délai de droit commun de 12 mois pour la rupture, 2 ans pour l’exécution du contrat. Des délais spécifiques existent notamment pour le harcèlement et la discrimination.' },
  ];
}

function notificationInterview(form: DisciplinaryForm): string {
  if (!requiresInterview(form)) return '';
  const date = frenchDate(form.interviewAt);
  if (form.interviewOutcome === 'absent') {
    return `Vous avez été convoqué(e) à un entretien préalable fixé au ${date}. Vous ne vous y êtes pas présenté(e). Cette absence ne fait pas partie des griefs retenus.`;
  }
  if (form.interviewOutcome === 'held') {
    return `Lors de l’entretien préalable du ${date}, vous avez pu vous expliquer sur les faits évoqués. Nous avons pris en compte les observations suivantes.\n\n${form.explanations.trim() || '[Restituer les explications ou préciser que le salarié n’a pas souhaité en donner]'}`;
  }
  return '[Préciser le déroulement de l’entretien préalable ou l’absence du salarié à la date prévue]';
}

export function generateLetter(form: DisciplinaryForm, kind: LetterKind, emitter: { name: string; function: string; signature?: string }): DisciplinaryLetter {
  const dismissal = form.sanction === 'licenciement';
  const plannedDate = kind === 'convocation' ? form.summonsSentOn : kind === 'notification' ? form.notificationOn : '';
  const fragments: string[] = [];
  // Insert rich fields as complete paragraphs after escaping all plain template values.
  const rich = (value: string, fallback: string) => {
    fragments.push(disciplinaryBodyHasContent(value) ? disciplinaryBodyToHtml(value) : disciplinaryTextToHtml(fallback));
    return `\n\n\uE000${fragments.length - 1}\uE001\n\n`;
  };
  const detail = rich(form.sanctionDetails, '[Préciser les modalités de la mesure et ses conséquences]');
  const citation = form.maritime ? maritimeCitation(form.reason) : '';
  const observations = `Le ${frenchDate(form.factsOn)}${form.vessel ? ` (${form.vessel})` : ''}, les faits suivants ont été rapportés.`
    + rich(form.facts, '[Décrire des faits précis, datés et personnellement imputables]');
  const facts = observations + REASONS[form.reason].paragraph
    + rich(form.evidence, '[Préciser les éléments vérifiables et leur origine]')
    + 'Ces faits concernent les obligations professionnelles suivantes.'
    + rich(form.rules, '[Identifier les obligations et consignes applicables]') + citation;
  const captain = dismissal && form.maritime && form.captainMandate;
  const delivery = captain
    ? 'Remise en main propre contre décharge par le capitaine spécialement mandaté, avec mention au journal de bord.'
    : kind === 'convocation' && form.summonsDelivery === 'hand'
      ? 'Lettre remise en main propre contre décharge'
      : 'Lettre recommandée avec avis de réception';
  let subject: string, body: string;
  if (kind === 'convocation') {
    subject = `Convocation à un entretien préalable à une éventuelle ${dismissal ? 'mesure de licenciement' : 'sanction disciplinaire'}`;
    const article = ['avertissement', 'blame'].includes(form.sanction) ? 'un' : 'une';
    const measure = dismissal
      ? 'pouvant aller jusqu’au licenciement'
      : `qui pourrait prendre la forme d’${article} ${SANCTIONS[form.sanction].label.toLowerCase()}`;
    const assistance = dismissal && !form.representatives
      ? `Vous pouvez vous faire assister par une personne de votre choix appartenant au personnel de l’entreprise ou par un conseiller du salarié inscrit sur la liste départementale. Vous pouvez consulter cette liste auprès de l’inspection du travail (${form.advisorAddresses || '[adresse de l’inspection du travail]'}) et de la mairie compétente (${form.municipalityAddress || '[adresse de la mairie]'}).`
      : 'Vous pouvez vous faire assister par une personne de votre choix appartenant au personnel de l’entreprise.';
    body = [
      `Nous envisageons à votre égard une sanction disciplinaire ${measure}. Aucune décision n’est prise à ce stade.`,
      `Nous vous convoquons à un entretien préalable le ${frenchDate(form.interviewAt)} à ${form.interviewAt.slice(11, 16) || '[heure]'} (heure de Paris), au lieu indiqué ci-après.\n${form.interviewPlace || '[lieu de l’entretien]'}`,
      `L’entretien portera sur ${REASONS[form.reason].interviewTopic}. Nous vous exposerons les motifs de la mesure envisagée et recueillerons vos explications.`,
      assistance,
      observations + citation,
    ].join('\n\n');
  } else if (kind === 'conservatoire') {
    subject = 'Notification d’une mise à pied à titre conservatoire';
    body = `Au regard des faits ci-dessous et dans l’attente de la décision à intervenir, nous vous informons de votre mise à pied à titre conservatoire, prenant effet selon les modalités suivantes : ${detail}\n\nCette mesure provisoire ne constitue pas une sanction disciplinaire et ne préjuge pas de la décision finale. Une procédure disciplinaire est engagée sans délai. Les modalités de votre entretien vous sont communiquées par convocation distincte. Le traitement de la rémunération sera régularisé selon l’issue de la procédure et les règles applicables.\n\n${facts}`;
  } else {
    const sanctionSubjects = { avertissement: 'Notification d’un avertissement', blame: 'Notification d’un blâme', mise_a_pied: 'Notification d’une mise à pied disciplinaire', mutation: 'Proposition de mutation disciplinaire', retrogradation: 'Proposition de rétrogradation', licenciement: `Notification de licenciement pour ${FAULTS[form.fault].label.toLowerCase()}` };
    subject = sanctionSubjects[form.sanction];
    let decision: string;
    if (dismissal) {
      const consequences = form.fault === 'simple'
        ? `Voici les modalités de votre préavis et les indemnités applicables.${detail}`
        : `Votre maintien dans l’entreprise, même pendant le préavis, est impossible pour les raisons suivantes.${detail}`
          + (form.fault === 'lourde' ? `Les éléments suivants caractérisent votre intention de nuire à l’employeur.\n\n${form.harmfulIntent.trim() || '[Établir l’intention de nuire]'}\n\n` : '')
          + 'Votre contrat prend fin sans préavis ni indemnité légale de licenciement, sous réserve de dispositions plus favorables.';
      const certificate = form.maritime ? 'relevé de services tenant lieu de certificat de travail' : 'certificat de travail';
      decision = [
        `Nous vous notifions votre licenciement pour ${FAULTS[form.fault].label.toLowerCase()}.`,
        consequences,
        'Les congés payés acquis et non pris donneront lieu à une indemnité compensatrice.',
        `À la fin du contrat, nous tiendrons à votre disposition votre ${certificate}, votre attestation France Travail et votre reçu pour solde de tout compte.`,
        'Dans les 15 jours suivant la notification du licenciement, vous pouvez demander des précisions sur ses motifs par lettre recommandée avec avis de réception ou remise contre récépissé. Nous pourrons y répondre dans les mêmes formes dans les 15 jours suivant la réception de votre demande.',
      ].join('\n\n');
    } else if (['mutation', 'retrogradation'].includes(form.sanction)) {
      decision = `Nous vous proposons une ${SANCTIONS[form.sanction].label.toLowerCase()} selon les modalités suivantes.${detail}Si cette mesure modifie votre contrat, elle ne sera appliquée qu’après votre accord exprès. Nous vous invitons à nous faire connaître votre réponse écrite dans le délai indiqué ci-dessus.`;
    } else if (form.sanction === 'mise_a_pied') {
      decision = `Nous vous notifions une mise à pied disciplinaire selon les modalités suivantes.${detail}La suspension du contrat et de la rémunération est limitée à cette période.`;
    } else {
      decision = `Nous vous notifions un ${SANCTIONS[form.sanction].label.toLowerCase()}.${disciplinaryBodyHasContent(form.sanctionDetails) ? detail : ' '}Nous vous demandons de respecter les obligations rappelées ci-dessus.`;
    }
    body = [notificationInterview(form), facts, decision].filter(Boolean).join('\n\n');
  }
  const header = kind === 'convocation' || (kind === 'notification' && dismissal) ? `${delivery}\n\n` : '';
  const bodyHtml = disciplinaryTextToHtml(`${header}Madame, Monsieur,\n\n${body}\n\nVeuillez agréer, Madame, Monsieur, l’expression de nos salutations distinguées.`)
    .replace(/<p>\uE000(\d+)\uE001<\/p>/g, (_, index: string) => fragments[Number(index)] || '');
  return { kind, date: plannedDate || todayParis(), subject, body: bodyHtml, employeeName: form.employeeName, address: form.address, emitterName: emitter.name, emitterFunction: emitter.function, signatureDataUrl: emitter.signature || '', reviewedForm: formFingerprint(form) };
}

export function letterIssues(form: DisciplinaryForm, letter: DisciplinaryLetter): string[] {
  const errors: string[] = [];
  const dateIssue = invalidDisciplinaryDate(form, letter);
  if (dateIssue) return [dateIssue];
  if (!isLetterReviewed(form, letter)) errors.push('La préparation a changé. Régénérez le courrier pour intégrer les nouvelles données.');
  if (!letter.subject.trim() || !disciplinaryBodyHasContent(letter.body)) errors.push('Renseigner l’objet et le corps du courrier.');
  if (!letter.employeeName.trim() || !letter.address.trim()) errors.push('Renseigner le nom et l’adresse du collaborateur.');
  if (!letter.emitterName.trim() || !letter.emitterFunction.trim()) errors.push('Renseigner le nom et la fonction de l’émetteur.');
  if (!letter.signatureDataUrl) errors.push('Ajouter la signature de l’émetteur avant de classer le courrier final.');
  if (!disciplinaryBodyHasContent(form.facts) || !disciplinaryBodyHasContent(form.evidence) || !disciplinaryBodyHasContent(form.rules)) errors.push('Préciser les faits, leurs éléments justificatifs et les obligations applicables.');
  if (!form.factsOn || !form.knownOn || !letter.date) errors.push('Renseigner les dates des faits, de leur connaissance et du courrier.');
  if (/\[[^\]]+\]/.test(disciplinaryBodyToPlainText(letter.body))) errors.push('Compléter les passages entre crochets du modèle.');
  if (form.sanction === 'licenciement' && !/^cdi$/i.test(form.contractType.trim())) errors.push('Le modèle de licenciement nécessite un CDI confirmé. Faites adapter la procédure pour un autre contrat.');
  if (form.protectedEmployee && form.sanction === 'licenciement' && letter.kind === 'notification') errors.push('Pour un salarié protégé, utilisez un courrier adapté après la procédure spéciale et l’autorisation administrative.');
  if (letter.kind === 'notification' && form.fault === 'lourde' && !form.harmfulIntent.trim()) errors.push('Documenter séparément l’intention de nuire pour une faute lourde.');
  if ((letter.kind === 'convocation' || (letter.kind === 'notification' && requiresInterview(form))) && (!form.interviewAt || !form.interviewPlace.trim())) errors.push('Renseigner la date, l’heure et le lieu de l’entretien.');
  if (letter.kind === 'notification' && requiresInterview(form) && form.summonsReceivedOn && form.summonsReceivedOn < form.knownOn) errors.push('La remise de la convocation précède la connaissance des faits.');
  if (form.sanction === 'licenciement' && letter.kind === 'convocation' && !form.representatives && (!form.advisorAddresses.trim() || !form.municipalityAddress?.trim())) errors.push('Indiquer les adresses où consulter la liste des conseillers du salarié.');
  const dates = deadlines(form);
  const interviewDay = form.interviewAt.slice(0, 10);
  if (letter.date < form.knownOn || (form.summonsSentOn && form.summonsSentOn < form.knownOn)) errors.push('Le courrier et la convocation doivent être postérieurs ou concomitants à la connaissance des faits.');
  if (letter.kind === 'convocation' && interviewDay && interviewDay <= letter.date) errors.push('Prévoir un délai de préparation après la convocation.');
  if (requiresInterview(form) && interviewDay && interviewDay <= (form.summonsReceivedOn || form.summonsSentOn)) errors.push('Prévoir l’entretien après la remise de la convocation.');
  if (letter.kind === 'notification' && requiresInterview(form)) {
    if (!['held', 'absent'].includes(form.interviewOutcome || '') || interviewDay > todayParis()) errors.push('Consigner la tenue effective de l’entretien ou l’absence du salarié avant de notifier.');
    if (form.interviewOutcome === 'held' && !form.explanations.trim()) errors.push('Renseigner les observations du salarié ou son choix de ne pas s’exprimer.');
    if (form.sanction === 'licenciement' && !form.dismissalSummonsConfirmed) errors.push('Confirmer que la convocation mentionnait un licenciement possible et les droits à assistance.');
    if (form.sanction === 'licenciement' && !disciplinaryBodyHasContent(form.sanctionDetails)) errors.push('Préciser les conséquences du licenciement et, selon la faute, le préavis ou les raisons du maintien impossible.');
  }
  if (letter.kind !== 'conservatoire' && (form.summonsDelivery === 'hand' || (form.maritime && form.captainMandate && form.sanction === 'licenciement'))
      && form.summonsSentOn && form.summonsReceivedOn && form.summonsSentOn !== form.summonsReceivedOn) {
    errors.push('En main propre, la date de remise de la convocation doit être identique dans les deux champs.');
  }
  const notificationDate = form.notificationOn || letter.date;
  if (letter.kind === 'notification' && form.notificationOn && form.notificationOn < letter.date) errors.push('L’envoi ne peut précéder la date du courrier.');
  if (letter.kind === 'convocation' && form.summonsSentOn && form.summonsSentOn < letter.date) errors.push('L’envoi de la convocation ne peut précéder la date du courrier.');
  if (letter.kind === 'notification' && requiresInterview(form) && !form.summonsSentOn) errors.push('Renseigner la date d’envoi ou de remise de la convocation pour vérifier l’engagement de la procédure.');
  if (letter.kind === 'notification' && form.sanction === 'licenciement' && !form.summonsReceivedOn) errors.push('Renseigner la première présentation ou remise de la convocation au licenciement.');
  if (dates.initiateBy && ((letter.kind === 'convocation' && letter.date > dates.initiateBy)
    || (form.summonsSentOn && form.summonsSentOn > dates.initiateBy)
    || (letter.kind === 'notification' && !requiresInterview(form) && notificationDate > dates.initiateBy))) errors.push('Le délai initial de 2 mois est dépassé : faire vérifier les exceptions et adapter le dossier.');
  const earliest = dates.interviewFrom || (letter.kind === 'convocation' && form.sanction === 'licenciement' && letter.date
    ? afterClearWorkingDays(form.summonsSentOn || letter.date, 5, extraDays(form)) : '');
  if (earliest && interviewDay && interviewDay < earliest) errors.push('L’entretien ne respecte pas le délai de 5 jours ouvrables.');
  if (letter.kind === 'notification' && dates.notifyFrom && (letter.date < dates.notifyFrom || notificationDate < dates.notifyFrom)) errors.push('La notification est datée avant la fin du délai de réflexion.');
  if (letter.kind === 'notification' && dates.notifyBy && notificationDate > dates.notifyBy) errors.push('La notification dépasse le délai d’un mois : vérifier les exceptions avant de poursuivre.');
  return errors;
}
