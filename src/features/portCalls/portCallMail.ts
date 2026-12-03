import type { PortCallTowedCharacteristics, PortCallVesselCharacteristics } from './portCallData';

export const PORT_CALL_WASTE_COLLECTION = 'Collecte des déchets';
export const PORT_CALL_SERVICES = ['Pilotage', 'Remorquage', 'Lamanage', PORT_CALL_WASTE_COLLECTION, 'Courant de terre'] as const;
export const PORT_CALL_SUPPLIES = ['Carburant', 'Eau'] as const;

export type PortCallService = typeof PORT_CALL_SERVICES[number];
export type PortCallSupply = typeof PORT_CALL_SUPPLIES[number];

export interface PortCallMailInput {
  vesselName: string;
  vesselPhone?: string | null;
  vesselEmail?: string | null;
  captainName?: string | null;
  characteristics?: PortCallVesselCharacteristics | null;
  towedCharacteristics?: readonly PortCallTowedCharacteristics[];
  convoyLength?: number;
  departurePort: string;
  arrivalPort: string;
  callPort: string;
  callQuay?: string | null;
  arrivalDateTime: string;
  departureDateTime?: string;
  recipientEmail?: string;
  services: readonly PortCallService[];
  wasteQuantity?: string;
  supplies: readonly PortCallSupply[];
}

export interface PortCallMail {
  subject: string;
  recipientEmail?: string;
  text: string;
  html: string;
}

export const PORT_CALL_SIGNATURE_LOGO_PATH = `${import.meta.env.BASE_URL}bbtm-report-logo.png`;
const FONT = 'font-family:Aptos,Arial,sans-serif;font-size:12pt';
const COMPANY_ADDRESS = '4 Rue Pierre Guinard - Appt 42B - 76600 LE HAVRE';
const COMPANY_WEBSITE = 'www.bbtm.fr';
const MEASUREMENT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 20, useGrouping: false });
const CONVOY_MEASUREMENT = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false });
const RECIPIENT_EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function isPortCallRecipientEmail(value: string): boolean {
  return value.length <= 254 && value.indexOf('@') <= 64 && !/[\r\n]/u.test(value) && RECIPIENT_EMAIL.test(value);
}

export function portCallSignatureLogoUrl(): string {
  return typeof window === 'undefined'
    ? PORT_CALL_SIGNATURE_LOGO_PATH
    : new URL(PORT_CALL_SIGNATURE_LOGO_PATH, window.location.origin).href;
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function singleLine(text: string | null | undefined): string {
  return text?.replace(/\s+/gu, ' ').trim() ?? '';
}

function formatLocalDateTime(value: string): string {
  const date = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/u.exec(value);
  return date ? `${date[3]}/${date[2]}/${date[1]} à ${date[4]}:${date[5]}` : '…';
}

function formatMeasurement(value: number | null | undefined, formatter = MEASUREMENT): string | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? `${formatter.format(value)} m` : undefined;
}

type CharacteristicRow = [label: string, value: string];

function vesselCharacteristicRows(characteristics: PortCallMailInput['characteristics']): CharacteristicRow[] {
  const length = /^([0-9]+(?:[.,][0-9]+)?)\s*(?:m(?:ètres?)?)?$/iu.exec(characteristics?.lengthOverall.trim() ?? '');
  const missing = 'Non renseigné';
  const rows: CharacteristicRow[] = [
    ['Longueur hors tout', formatMeasurement(length ? Number(length[1].replace(',', '.')) : undefined) ?? missing],
    ['Largeur hors tout', formatMeasurement(characteristics?.beamOverallM) ?? missing],
    ['Tirant d’eau', formatMeasurement(characteristics?.draftMeters) ?? missing],
    ['Immatriculation', singleLine(characteristics?.registrationNumber) || missing],
  ];
  const imo = singleLine(characteristics?.imoNumber);
  if (imo) rows.push(['Numéro IMO', imo]);
  return rows;
}

function towedCharacteristicRows(towed: PortCallTowedCharacteristics): CharacteristicRow[] {
  const rows: [label: string, value: string | undefined][] = [
    ['Nom', singleLine(towed.name)],
    ['Type d’engin, de navire ou de colis', singleLine(towed.assetType)],
    ['Longueur hors tout', formatMeasurement(towed.lengthOverallM)],
    ['Largeur hors tout', formatMeasurement(towed.breadthOverallM)],
    ['Tirant d’eau max', formatMeasurement(towed.maxDraftM)],
  ];
  return rows.filter((row): row is CharacteristicRow => Boolean(row[1]));
}

function signatureHtml(title: string, phone: string, email: string): string {
  const escapedEmail = escapeHtml(email);
  const address = escapeHtml(COMPANY_ADDRESS);
  const website = `<a href="https://${COMPANY_WEBSITE}">${COMPANY_WEBSITE}</a>`;
  const emailLine = email
    ? `<br><a href="mailto:${encodeURIComponent(email).replaceAll('%40', '@')}">${escapedEmail}</a>`
    : '';
  const phoneLine = phone ? `<br><span style="color:#555">${escapeHtml(phone)}</span>` : '';

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;${FONT}">`
    + `<tr><td style="vertical-align:top;padding:0 20px 0 0">`
    + `<img src="${escapeHtml(portCallSignatureLogoUrl())}" alt="BBTM" width="84" height="84" style="display:block;border:0">`
    + `</td><td style="vertical-align:top;line-height:1.3;${FONT}">`
    + `<strong>${escapeHtml(title)}</strong>${phoneLine}${emailLine}`
    + `<br><br>${address}<br>${website}</td></tr></table>`;
}

interface MailParagraph {
  text: string;
  heading?: boolean;
  label?: string;
  items?: readonly string[];
  characteristicGroups?: readonly (readonly CharacteristicRow[])[];
}

export function buildPortCallMail(input: PortCallMailInput): PortCallMail {
  const vessel = singleLine(input.vesselName);
  const phone = singleLine(input.vesselPhone);
  const email = singleLine(input.vesselEmail);
  const captain = singleLine(input.captainName);
  const signatureTitle = captain ? `${captain} - Capitaine ${vessel}` : vessel;
  const port = singleLine(input.callPort);
  const quay = singleLine(input.callQuay);
  const location = quay ? `${port}, ${quay}` : port;
  const arrival = formatLocalDateTime(input.arrivalDateTime);
  const schedule = input.departureDateTime
    ? 'du ' + arrival + ' au ' + formatLocalDateTime(input.departureDateTime) + '.'
    : 'avec une arrivée prévue le ' + arrival + '. La date de départ reste à confirmer.';
  const wasteQuantity = singleLine(input.wasteQuantity);
  const services = PORT_CALL_SERVICES.filter((service) => input.services.includes(service))
    .map((service) => service === PORT_CALL_WASTE_COLLECTION && wasteQuantity ? `${service} – ${wasteQuantity}` : service);
  const supplies = PORT_CALL_SUPPLIES.filter((supply) => input.supplies.includes(supply))
    .map((supply) => supply === 'Carburant' ? 'en carburant' : 'en eau');
  const characteristics = vesselCharacteristicRows(input.characteristics);
  const towedGroups = input.towedCharacteristics?.map(towedCharacteristicRows).filter((rows) => rows.length);
  const convoy = formatMeasurement(input.convoyLength, CONVOY_MEASUREMENT);
  const paragraphs: MailParagraph[] = [
    { text: 'Bonjour,' },
    { text: `${vessel}, en partance de ${singleLine(input.departurePort)} pour ${singleLine(input.arrivalPort)}, souhaiterait faire escale à ${location} ${schedule}` },
    services.length
      ? { text: 'À l’arrivée, nous aurons besoin des services portuaires suivants :', items: services }
      : { text: `À l’arrivée, ${vessel} n’aura pas besoin de service portuaire (ni pilotage, ni remorquage, ni lamanage).` },
  ];
  if (supplies.length) {
    paragraphs.push({ text: `${vessel} devra s’avitailler ${supplies.join(' et ')}.` });
  }
  paragraphs.push(
    { text: '1 Documentation', heading: true },
    {
      text: 'Je vous prie de trouver ci-joint les documents suivants :',
      items: ['Crew list', 'Certificat d’enregistrement', 'Certificats d’assurance'],
    },
    { text: input.towedCharacteristics?.length ? '2 Convoi' : '2 Navire', heading: true },
    { text: `Caractéristiques ${vessel}`, characteristicGroups: [characteristics] },
  );
  if (towedGroups?.length) paragraphs.push({ text: 'Caractéristiques du remorqué', characteristicGroups: towedGroups });
  if (convoy) paragraphs.push({ label: 'Longueur du convoi :', text: convoy });
  paragraphs.push(
    { text: 'N’hésitez pas à revenir vers nous si vous avez besoin d’éléments complémentaires.' },
    { text: 'Sincères salutations,' },
  );

  const plainParagraphs = paragraphs.map(({ text, label, items, characteristicGroups }) => {
    if (characteristicGroups) {
      const details = characteristicGroups.map((rows) => rows.map(([label, value]) => `${label} : ${value}`).join('\n'));
      return `${text}\n${details.join('\n\n')}`;
    }
    return [label ? `${label} ${text}` : text, ...(items ?? []).map((item) => `- ${item}`)].join('\n');
  });
  const htmlParagraphs = paragraphs.map(({ text, heading, label, items, characteristicGroups }) => {
    if (characteristicGroups) {
      const details = characteristicGroups.map((rows) =>
        rows.map(([label, value]) => `<strong>${escapeHtml(label)} :</strong> ${escapeHtml(value)}`).join('<br>'));
      return `<p style="margin:0 0 12pt;${FONT}"><strong>${escapeHtml(text)}</strong><br>${details.join('<br><br>')}</p>`;
    }
    const content = escapeHtml(text).replaceAll('\n', '<br>');
    const body = heading ? `<strong>${content}</strong>` : content;
    const prefix = label ? `<strong>${escapeHtml(label)}</strong> ` : '';
    const paragraph = `<p style="margin:0 0 12pt;${FONT}">${prefix}${body}</p>`;
    return items ? `${paragraph}<ul style="margin:0 0 12pt;${FONT}">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : paragraph;
  });
  const plainSignature = [
    [signatureTitle, phone, email].filter(Boolean).join('\n'),
    `${COMPANY_ADDRESS}\n${COMPANY_WEBSITE}`,
  ].join('\n\n');

  return {
    subject: `Demande d’escale — ${vessel} — ${port}`,
    ...(input.recipientEmail ? { recipientEmail: input.recipientEmail } : {}),
    text: [...plainParagraphs, plainSignature].join('\n\n'),
    html: `<div lang="fr" style="${FONT}">${htmlParagraphs.join('')}${signatureHtml(signatureTitle, phone, email)}</div>`,
  };
}

export async function copyPortCallMail(mail: PortCallMail): Promise<void> {
  const clipboard = navigator.clipboard;
  if (clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await clipboard.write([new ClipboardItem({
        'text/html': new Blob([mail.html], { type: 'text/html' }),
        'text/plain': new Blob([mail.text], { type: 'text/plain' }),
      })]);
      return;
    } catch (error) {
      if (!clipboard.writeText) throw error;
    }
  }
  if (!clipboard?.writeText) throw new Error('Le presse-papiers est indisponible.');
  await clipboard.writeText(mail.text);
}
