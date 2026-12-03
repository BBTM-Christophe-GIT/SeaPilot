import { getGmailClientId, loadGmailAuthorization, type GoogleAuthorizationApi } from '../mailbox/gmailAuthorization';
import { isPortCallRecipientEmail, portCallSignatureLogoUrl, type PortCallMail } from './portCallMail';

const GMAIL_COMPOSE_SCOPE = 'https://www.googleapis.com/auth/gmail.compose';
export const GMAIL_DRAFT_SCOPES = `openid email ${GMAIL_COMPOSE_SCOPE}`;
const AUTHORIZATION_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = 90_000;
const DRAFT_LINK_TIMEOUT_MS = 2_500;
const GMAIL_MCP_URL = 'https://gmailmcp.googleapis.com/mcp/v1self';
const GMAIL_MESSAGE_LIMIT = 35 * 1024 * 1024;
const LOGO_CONTENT_ID = 'seapilot-bbtm-signature@bbtm.fr';
const UTF8 = new TextEncoder();
const CRLF = '\r\n';
const CANCELLED_MESSAGE = 'La création du brouillon Gmail a été annulée.';
export const GMAIL_DRAFT_CONFIGURATION_MESSAGE = 'Rapprochez-vous de Christophe MINASSIAN pour configurer l\'envoi automatique de l\'email depuis votre boite Gmail';
const CONFIGURATION_ERRORS = new Set(['access_denied', 'admin_policy_enforced', 'invalid_client', 'invalid_scope', 'org_internal', 'unauthorized_client']);

export { loadGmailAuthorization as prepareGmailDraftAuthorization };

export class GmailDraftConfigurationError extends Error {
  constructor() {
    super(GMAIL_DRAFT_CONFIGURATION_MESSAGE);
    this.name = 'GmailDraftConfigurationError';
  }
}

function normalizedAccountEmail(email: string): string {
  const accountEmail = email.trim().toLowerCase();
  if (accountEmail.length > 320 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu.test(accountEmail)) {
    throw new GmailDraftConfigurationError();
  }
  return accountEmail;
}

function validAccessToken(token: unknown): token is string {
  return typeof token === 'string' && token.length <= 16_384 && /^[A-Za-z0-9._~+/-]+=*$/u.test(token);
}

/** Call from the button click after the Google SDK has been preloaded. */
export function requestGmailDraftAuthorization(api: GoogleAuthorizationApi, email: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const clientId = getGmailClientId();
    if (!clientId) throw new GmailDraftConfigurationError();
    const accountEmail = normalizedAccountEmail(email);
    if (signal?.aborted) throw new Error(CANCELLED_MESSAGE);
    const timeout = setTimeout(() => fail('La connexion Google n’a pas abouti. Réessayez.'), AUTHORIZATION_TIMEOUT_MS);
    const abort = () => fail(CANCELLED_MESSAGE);
    const cleanup = () => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    };
    function fail(error: string | Error) {
      cleanup();
      reject(typeof error === 'string' ? new Error(error) : error);
    }
    signal?.addEventListener('abort', abort, { once: true });

    try {
      const client = api.initTokenClient({
        client_id: clientId,
        scope: GMAIL_DRAFT_SCOPES,
        login_hint: accountEmail,
        include_granted_scopes: false,
        callback: (response) => {
          if (response?.error && CONFIGURATION_ERRORS.has(response.error)) {
            fail(new GmailDraftConfigurationError());
            return;
          }
          if (!response || response.error || !validAccessToken(response.access_token)) {
            fail('La connexion à Gmail a échoué. Réessayez.');
            return;
          }
          const scopes = new Set(typeof response.scope === 'string' ? response.scope.split(/\s+/u) : []);
          if (!scopes.has('openid') || !scopes.has(GMAIL_COMPOSE_SCOPE)
            || !(scopes.has('email') || scopes.has('https://www.googleapis.com/auth/userinfo.email'))) {
            fail(new GmailDraftConfigurationError());
            return;
          }
          cleanup();
          resolve(response.access_token);
        },
        error_callback: (error) => {
          if (error?.type === 'popup_closed') fail('La fenêtre de connexion Google a été fermée.');
          else if (error?.type === 'popup_failed_to_open') fail('Autorisez l’ouverture de la fenêtre Google et réessayez.');
          else fail('La connexion à Gmail a échoué. Réessayez.');
        },
      });
      client.requestAccessToken({ prompt: '', login_hint: accountEmail, include_granted_scopes: false });
    } catch {
      fail('La connexion à Gmail a échoué. Réessayez.');
    }
  });
}

export interface GmailDraftAttachment {
  filename: string;
  blob: Blob;
}

interface CreateGmailDraftInput {
  token: string;
  accountEmail: string;
  mail: PortCallMail;
  attachments: readonly GmailDraftAttachment[];
  signal?: AbortSignal;
}

function base64Lines(bytes: Uint8Array): string[] {
  const chunkSize = 57 * 512;
  const lines: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    const encoded = btoa(String.fromCharCode(...chunk));
    lines.push(encoded.match(/.{1,76}/gu)?.join(CRLF) ?? '');
  }
  return lines;
}

function mimeSubject(subject: string): string {
  const words = subject.replace(/[\r\n]+/gu, ' ').match(/.{1,10}/gu) ?? [];
  return words.map((word) => `=?UTF-8?B?${btoa(String.fromCharCode(...UTF8.encode(word)))}?=`).join(`${CRLF} `);
}

function attachmentHeaders({ filename, blob }: GmailDraftAttachment): string[] {
  const mediaType = /^[a-z0-9_.+-]+\/[a-z0-9_.+-]+$/iu.test(blob.type) ? blob.type : 'application/octet-stream';
  const name = filename.split(/[\\/]/u).at(-1)?.replace(/\p{Cc}/gu, '_') || 'document';
  const headers = [`Content-Type: ${mediaType}`, 'Content-Disposition: attachment;'];
  if (/^[ -~]{1,60}$/u.test(name)) {
    return [...headers, ` filename="${name.replaceAll('"', '\\"')}"`];
  }
  const encoded = encodeURIComponent(name).replace(/[!'()*]/gu, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  const fragments = encoded.match(/(?:%[0-9A-F]{2}|[^%]){1,40}/gu) ?? [];
  const extended = fragments.length === 1 ? [` filename*=utf-8''${encoded}`]
    : fragments.map((fragment, index) => ` filename*${index}*=${index === 0 ? "utf-8''" : ''}${fragment}`);
  return [...headers, extended.join(`;${CRLF}`)];
}

async function buildMime(mail: PortCallMail, attachments: readonly GmailDraftAttachment[], logo: Blob, email: string, signal: AbortSignal): Promise<Blob> {
  const boundary = (suffix: string) => `SeaPilot_${crypto.randomUUID()}_${suffix}`;
  const mixed = boundary('mixed');
  const alternative = boundary('alternative');
  const related = boundary('related');
  const parts: BlobPart[] = [];

  function append(lines: string[]) {
    parts.push(lines.join(CRLF), CRLF);
  }
  function appendPart(headers: string[], bytes: Uint8Array) {
    append([...headers, 'Content-Transfer-Encoding: base64', '']);
    append(base64Lines(bytes));
  }

  const html = mail.html.replace(portCallSignatureLogoUrl(), `cid:${LOGO_CONTENT_ID}`);
  append([
    `From: ${email}`,
    ...(mail.recipientEmail ? [`To: ${mail.recipientEmail}`] : []),
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Subject: ${mimeSubject(mail.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    '', `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alternative}"`, '',
    `--${alternative}`,
  ]);
  appendPart(['Content-Type: text/plain; charset=utf-8'], UTF8.encode(mail.text.replace(/\r?\n/gu, CRLF)));
  append([
    `--${alternative}`,
    `Content-Type: multipart/related; type="text/html"; boundary="${related}"`,
    '', `--${related}`,
  ]);
  appendPart(['Content-Type: text/html; charset=utf-8'], UTF8.encode(html));
  appendPart([
    `--${related}`, 'Content-Type: image/png', `Content-ID: <${LOGO_CONTENT_ID}>`, 'Content-Disposition: inline',
  ], new Uint8Array(await logo.arrayBuffer()));
  append([`--${related}--`, `--${alternative}--`]);

  for (const attachment of attachments) {
    signal.throwIfAborted();
    const bytes = new Uint8Array(await attachment.blob.arrayBuffer());
    appendPart([`--${mixed}`, ...attachmentHeaders(attachment)], bytes);
  }
  append([`--${mixed}--`]);
  return new Blob(parts, { type: 'message/rfc822' });
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function readObject(response: Response): Promise<Record<string, unknown> | null> {
  try {
    return asObject(await response.json());
  } catch {
    return null;
  }
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return null;
  }
}

async function readDraftLinkResponse(response: Response): Promise<Record<string, unknown> | null> {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return readObject(response);
  if (!response.body) return null;

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return null;
      pending += value;
      const events = pending.split(/\r?\n\r?\n|\r\r/u);
      pending = events.pop() ?? '';
      for (const event of events) {
        const data = event.split(/\r\n|[\r\n]/u).filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /u, '')).join('\n');
        const reply = parseObject(data);
        if (reply?.id === 1) return reply;
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

function getDraftViewUrl(reply: Record<string, unknown> | null): string | undefined {
  if (reply?.id !== 1) return undefined;
  const result = asObject(reply.result);
  if (!result || result.isError === true) return undefined;
  const structuredUrl = asObject(result.structuredContent)?.viewUrl;
  if (typeof structuredUrl === 'string') return structuredUrl;
  if (!Array.isArray(result.content)) return undefined;
  for (const block of result.content) {
    const item = asObject(block);
    if (item?.type !== 'text' || typeof item.text !== 'string') continue;
    const viewUrl = parseObject(item.text)?.viewUrl;
    if (typeof viewUrl === 'string') return viewUrl;
  }
  return undefined;
}

async function lookupGmailComposeUrl(draftId: string, email: string, token: string, parentSignal?: AbortSignal): Promise<string | undefined> {
  if (parentSignal?.aborted) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DRAFT_LINK_TIMEOUT_MS);
  const signal = parentSignal ? AbortSignal.any([parentSignal, controller.signal]) : controller.signal;
  try {
    const response = await fetch(GMAIL_MCP_URL, {
      method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'get_draft', arguments: { draftId, messageFormat: 'METADATA_ONLY' } },
      }),
    });
    if (!response.ok) return undefined;
    const viewUrl = getDraftViewUrl(await readDraftLinkResponse(response));
    if (!viewUrl) return undefined;
    const url = new URL(viewUrl);
    if (url.origin !== 'https://mail.google.com' || url.username || url.password || !/^\/mail(?:\/|$)/u.test(url.pathname)) {
      return undefined;
    }
    url.pathname = url.pathname.replace(/^\/mail\/u\/\d+(?=\/|$)/u, '/mail');
    url.searchParams.set('authuser', email);
    return url.href;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

/** Creates an unsent draft in the verified mailbox of the connected SeaPilot account. */
export async function createGmailDraft(input: CreateGmailDraftInput): Promise<{ id: string; url: string; composeUrl?: string }> {
  const { token, mail, attachments } = input;
  if (mail.recipientEmail !== undefined && !isPortCallRecipientEmail(mail.recipientEmail)) {
    throw new Error('Renseignez une adresse e-mail valide pour la capitainerie.');
  }
  const email = normalizedAccountEmail(input.accountEmail);
  if (!validAccessToken(token)) throw new Error('La connexion à Gmail est indisponible.');
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
  signal.throwIfAborted();

  const errorTooLarge = 'Les pièces jointes dépassent la taille autorisée pour un brouillon Gmail.';
  const attachmentsSize = attachments.reduce((size, attachment) => size + attachment.blob.size, 0);
  if (attachmentsSize >= GMAIL_MESSAGE_LIMIT * 0.75) throw new Error(errorTooLarge);
  const request: RequestInit = { cache: 'no-store', credentials: 'omit', redirect: 'error', signal };
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };

  let profile: Response;
  try {
    profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { ...request, headers });
  } catch {
    if (input.signal?.aborted) throw new Error(CANCELLED_MESSAGE);
    throw new Error('L’identité du compte Google n’a pas pu être vérifiée. Réessayez.');
  }
  if (profile.status === 403) throw new GmailDraftConfigurationError();
  const identity = profile.ok ? await readObject(profile) : null;
  if (!identity) throw new Error('L’identité du compte Google n’a pas pu être vérifiée. Reconnectez-vous.');
  if (identity.email_verified !== true || typeof identity.email !== 'string' || identity.email.toLowerCase() !== email) {
    throw new Error('Le compte Google ne correspond pas au compte SeaPilot connecté.');
  }

  let mime: Blob;
  try {
    const response = await fetch(portCallSignatureLogoUrl(), { cache: 'force-cache', signal });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/png') throw new Error('Signature indisponible');
    mime = await buildMime(mail, attachments, await response.blob(), email, signal);
  } catch {
    if (input.signal?.aborted) throw new Error(CANCELLED_MESSAGE);
    throw new Error('Le message et ses pièces jointes n’ont pas pu être préparés. Réessayez.');
  }
  if (mime.size > GMAIL_MESSAGE_LIMIT) throw new Error(errorTooLarge);
  if (signal.aborted) throw new Error(input.signal?.aborted ? CANCELLED_MESSAGE : 'La connexion à Gmail a expiré. Réessayez.');

  let response: Response;
  try {
    response = await fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/drafts?uploadType=media', {
      ...request,
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'message/rfc822' },
      body: mime,
    });
  } catch {
    if (input.signal?.aborted) throw new Error(CANCELLED_MESSAGE);
    throw new Error('Gmail n’a pas confirmé la création. Vérifiez vos brouillons avant de réessayer.');
  }
  if (response.status === 401) throw new Error('La connexion à Gmail a expiré. Reconnectez-vous.');
  if (response.status === 403) throw new GmailDraftConfigurationError();
  if (response.status === 413) throw new Error(errorTooLarge);
  if (!response.ok) throw new Error('Gmail n’a pas pu créer le brouillon.');
  const draft = await readObject(response);
  if (typeof draft?.id !== 'string' || !draft.id) throw new Error('Gmail n’a pas confirmé la création. Vérifiez vos brouillons avant de réessayer.');
  const composeUrl = await lookupGmailComposeUrl(draft.id, email, token, input.signal);
  const url = `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#drafts`;
  return composeUrl ? { id: draft.id, url, composeUrl } : { id: draft.id, url };
}
