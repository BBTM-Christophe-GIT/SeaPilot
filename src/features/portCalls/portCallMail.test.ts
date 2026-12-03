// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GoogleTokenClientConfig } from '../mailbox/gmailAuthorization';
import { createGmailDraft, GMAIL_DRAFT_CONFIGURATION_MESSAGE, GmailDraftConfigurationError, GMAIL_DRAFT_SCOPES, requestGmailDraftAuthorization } from './gmailDraft';
import { buildPortCallMail, copyPortCallMail, type PortCallMailInput } from './portCallMail';

const email = 'capitaine+escale@bbtm.fr';
const token = 'ya29.example-test-token';
const identity = { email_verified: true, email };
const mailInput: PortCallMailInput = {
  vesselName: 'LANDEMER', vesselPhone: '+33 (0)6 59 57 50 99', vesselEmail: 'landemer@bbtm.fr',
  departurePort: 'Dunkerque', arrivalPort: 'Rouen', callPort: 'Cherbourg', callQuay: 'Quai de France',
  arrivalDateTime: '2026-12-03T08:30', departureDateTime: '2026-12-04T15:00',
  services: [], supplies: [],
};
const emptyTow = {
  name: '', assetType: '', lengthOverallM: null, breadthOverallM: null, maxDraftM: null,
  lightDisplacementT: null, flag: '', classificationSociety: '', registrationNumber: '',
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('modèle du mail de demande d’escale', () => {
  it('porte la route, le quai, les horaires locaux et la signature en Aptos 12', () => {
    const mail = buildPortCallMail(mailInput);
    expect(mail.subject).toBe('Demande d’escale — LANDEMER — Cherbourg');
    expect(mail.text).toMatch(/^Bonjour,\n\nLANDEMER, en partance de Dunkerque pour Rouen/u);
    expect(mail.html).toContain('>LANDEMER, en partance de Dunkerque pour Rouen');
    expect(mail.text).toContain('Cherbourg, Quai de France du 03/12/2026 à 08:30 au 04/12/2026 à 15:00');
    expect(mail.text).toContain('Sincères salutations,\n\nLANDEMER\n+33 (0)6 59 57 50 99\nlandemer@bbtm.fr');
    expect(mail.html).not.toContain(' - Capitaine');
    expect(mail.text).toContain('4 Rue Pierre Guinard - Appt 42B - 76600 LE HAVRE');
    expect(mail.text).toContain('- Certificat d’enregistrement\n');
    expect(mail.text).not.toContain('le tirant d’eau est de 2 m');
    expect(mail.text).toContain('À l’arrivée, LANDEMER n’aura pas besoin de service portuaire');
    expect(mail.html).toContain('À l’arrivée, LANDEMER n’aura pas besoin de service portuaire');
    expect(mail.text).not.toContain('s’avitailler');
    expect(mail.html).toContain('font-family:Aptos,Arial,sans-serif;font-size:12pt');
    expect(mail.html).toContain('src="/bbtm-report-logo.png" alt="BBTM"');
    expect(mail.html).toContain('<strong>LANDEMER</strong>');
    expect(mail.html).toContain('href="mailto:landemer@bbtm.fr"');
    expect(mail.html).toContain('4 Rue Pierre Guinard - Appt 42B - 76600 LE HAVRE');
    expect(mail.html).not.toContain('google.com/maps');
    expect(mail.html).not.toMatch(/<a\b[^>]*>4 Rue Pierre Guinard/iu);
  });

  it('structure la demande avant les pièces jointes et signe du nom du capitaine de la bordée', () => {
    const mail = buildPortCallMail({
      ...mailInput, vesselName: 'LE ROZEL', captainName: ' Arthur MAREST ', services: ['Pilotage'], supplies: ['Eau'],
      characteristics: { lengthOverall: '19,2 m', beamOverallM: null, draftMeters: null, registrationNumber: '', imoNumber: '' },
    });
    expect(mail.text).toMatch(/^Bonjour,\n\nLE ROZEL, en partance/u);
    expect(mail.text).not.toContain('1 Demande d’escale');
    expect(mail.text).toContain([
      'LE ROZEL devra s’avitailler en eau.',
      '',
      '1 Documentation',
      '',
      'Je vous prie de trouver ci-joint les documents suivants :',
      '- Crew list',
      '- Certificat d’enregistrement',
      '- Certificats d’assurance',
      '',
      '2 Navire',
      '',
      'Caractéristiques LE ROZEL',
    ].join('\n'));
    expect(mail.text).not.toContain('Numéro IMO');
    expect(mail.text).toContain('Sincères salutations,\n\nArthur MAREST - Capitaine LE ROZEL\n+33 (0)6 59 57 50 99\nlandemer@bbtm.fr');
    expect(mail.text.match(/Arthur MAREST/gu)).toHaveLength(1);
    expect(mail.html.match(/<strong>\d+ [^<]+<\/strong>/gu)).toEqual([
      '<strong>1 Documentation</strong>', '<strong>2 Navire</strong>',
    ]);
    expect(mail.html).toContain('<strong>Caractéristiques LE ROZEL</strong>');
    expect(mail.html).not.toContain('Numéro IMO');
    expect(mail.html).toContain('Sincères salutations,</p><table');
    expect(mail.html).toContain('<strong>Arthur MAREST - Capitaine LE ROZEL</strong><br>');
    expect(mail.html.match(/Arthur MAREST/gu)).toHaveLength(1);
  });

  it('préserve la précision du navire et affiche le convoi en mètres à une décimale', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      characteristics: {
        lengthOverall: '30,62 m', beamOverallM: 8, draftMeters: 3.25,
        registrationNumber: ' LH 012345 ', imoNumber: '0012345',
      },
      convoyLength: 42,
    });

    expect(mail.text).toContain([
      '2 Navire',
      '',
      'Caractéristiques LANDEMER',
      'Longueur hors tout : 30,62 m',
      'Largeur hors tout : 8 m',
      'Tirant d’eau : 3,25 m',
      'Immatriculation : LH 012345',
      'Numéro IMO : 0012345',
      '',
      'Longueur du convoi : 42,0 m',
      '',
      'N’hésitez pas à revenir vers nous si vous avez besoin d’éléments complémentaires.',
    ].join('\n'));
    expect(mail.html).toContain('<strong>Caractéristiques LANDEMER</strong>');
    expect(mail.html).toContain('<strong>Tirant d’eau :</strong> 3,25 m');
    expect(mail.html).toContain('<strong>Numéro IMO :</strong> 0012345');
    expect(mail.html).toMatch(/0012345<\/p><p[^>]+><strong>Longueur du convoi :<\/strong> 42,0 m<\/p>/u);
    expect(mail.text).not.toContain('le tirant d’eau est de 2 m');
  });

  it('limite les caractéristiques du remorqué aux cinq données d’escale', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      towedCharacteristics: [emptyTow, {
        ...emptyTow, name: 'AR MOR', assetType: 'PONTON DRAGAGE', lengthOverallM: 30, breadthOverallM: 10.5, maxDraftM: 1.03,
        lightDisplacementT: 18.55, flag: 'France', classificationSociety: 'Bureau Veritas', registrationNumber: 'SE 102',
      }],
      convoyLength: 84.9,
    });

    expect(mail.text).toContain([
      'Caractéristiques du remorqué',
      'Nom : AR MOR',
      'Type d’engin, de navire ou de colis : PONTON DRAGAGE',
      'Longueur hors tout : 30 m',
      'Largeur hors tout : 10,5 m',
      'Tirant d’eau max : 1,03 m',
      '',
      'Longueur du convoi : 84,9 m',
      '',
      'N’hésitez pas à revenir vers nous si vous avez besoin d’éléments complémentaires.',
    ].join('\n'));
    expect(mail.text).toContain('2 Convoi\n\nCaractéristiques LANDEMER');
    expect(mail.text).not.toContain('2 Navire');
    expect(mail.html).toContain('<strong>2 Convoi</strong>');
    expect(mail.html).toContain([
      '<strong>Caractéristiques du remorqué</strong>',
      '<strong>Nom :</strong> AR MOR',
      '<strong>Type d’engin, de navire ou de colis :</strong> PONTON DRAGAGE',
      '<strong>Longueur hors tout :</strong> 30 m',
      '<strong>Largeur hors tout :</strong> 10,5 m',
      '<strong>Tirant d’eau max :</strong> 1,03 m</p>',
    ].join('<br>'));
    expect(mail.html).toMatch(/1,03 m<\/p><p[^>]+><strong>Longueur du convoi :<\/strong> 84,9 m<\/p>/u);
    for (const omitted of ['Déplacement léger', 'Pavillon', 'Société de classification', 'N° d’enregistrement']) {
      expect(mail.text).not.toContain(omitted);
      expect(mail.html).not.toContain(omitted);
    }
    const towedSection = mail.text.split('Caractéristiques du remorqué')[1];
    expect(towedSection).not.toContain('Non renseigné');
  });

  it('omet la section si le projet ne renseigne aucune caractéristique du remorqué', () => {
    const mail = buildPortCallMail({ ...mailInput, towedCharacteristics: [{ ...emptyTow, flag: 'France' }] });
    expect(mail.text).toContain('2 Convoi');
    expect(mail.text).not.toContain('Caractéristiques du remorqué');
    expect(mail.html).not.toContain('Caractéristiques du remorqué');
  });

  it('conserve les libellés de pièces jointes pour P144 quand le tirant d’eau du navire est de 2 m', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      vesselName: 'GOURY',
      characteristics: { lengthOverall: '', beamOverallM: null, draftMeters: 2, registrationNumber: '', imoNumber: '' },
    });

    expect(mail.text).toContain('Tirant d’eau : 2 m');
    expect(mail.text).toContain('\n- Crew list\n- Certificat d’enregistrement\n- Certificats d’assurance\n\n');
    expect(mail.text.match(/2 m/gu)).toHaveLength(1);
    expect(mail.html).toContain('<li>Crew list</li><li>Certificat d’enregistrement</li><li>Certificats d’assurance</li>');
  });

  it('signale les caractéristiques manquantes et omet le convoi non saisi', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      characteristics: { lengthOverall: '100 ft', beamOverallM: null, draftMeters: null, registrationNumber: '', imoNumber: '   ' },
    });

    expect(mail.text).toContain('Longueur hors tout : Non renseigné');
    expect(mail.text).toContain('Tirant d’eau : Non renseigné');
    expect(mail.text).not.toContain('Numéro IMO');
    expect(mail.html).not.toContain('Numéro IMO');
    expect(mail.text).not.toContain('Longueur du convoi');
    expect(mail.html).not.toContain('Longueur du convoi');
  });

  it('affiche les services et adapte l’avitaillement aux cases cochées', () => {
    const mail = buildPortCallMail({ ...mailInput, services: ['Lamanage', 'Pilotage'], supplies: ['Eau', 'Carburant'] });
    expect(mail.text).toContain('suivants :\n- Pilotage\n- Lamanage');
    expect(mail.text).not.toContain('Remorquage');
    expect(mail.text).toContain('LANDEMER devra s’avitailler en carburant et en eau.');
    expect(mail.html).toContain('>LANDEMER devra s’avitailler en carburant et en eau.');
    expect(buildPortCallMail({ ...mailInput, supplies: ['Eau'] }).text).toContain('devra s’avitailler en eau.');
    expect(buildPortCallMail({ ...mailInput, supplies: ['Carburant'] }).text).toContain('devra s’avitailler en carburant.');
  });

  it('ajoute la quantité normalisée à la collecte des déchets et échappe le texte en HTML', () => {
    const mail = buildPortCallMail({
      ...mailInput, services: ['Collecte des déchets', 'Courant de terre'], wasteQuantity: ' 2 sacs\n & <1 bac> ',
    });

    expect(mail.text).toContain('- Collecte des déchets – 2 sacs & <1 bac>\n- Courant de terre');
    expect(mail.html).toContain('<li>Collecte des déchets – 2 sacs &amp; &lt;1 bac&gt;</li><li>Courant de terre</li>');
  });

  it.each([undefined, ' \t\n '])('conserve le libellé de la collecte quand la quantité est vide', (wasteQuantity) => {
    const mail = buildPortCallMail({ ...mailInput, services: ['Collecte des déchets'], wasteQuantity });

    expect(mail.text).toContain('- Collecte des déchets\n');
    expect(mail.html).toContain('<li>Collecte des déchets</li>');
  });

  it('omet la quantité si la collecte des déchets est décochée', () => {
    const mail = buildPortCallMail({ ...mailInput, services: ['Courant de terre'], wasteQuantity: '2 sacs' });

    expect(mail.text).not.toContain('2 sacs');
    expect(mail.html).not.toContain('2 sacs');
    expect(mail.text).not.toContain('Collecte des déchets');
    expect(mail.html).not.toContain('Collecte des déchets');
  });

  it('échappe la saisie interactive avant l’aperçu HTML et omet les contacts manquants', () => {
    const mail = buildPortCallMail({
      ...mailInput, callQuay: '<img src=x>', vesselName: 'KROKDUR', vesselPhone: null, vesselEmail: null, captainName: 'Hélène <Martin>',
    });
    expect(mail.html).toContain('&lt;img src=x&gt;');
    expect(mail.html).not.toContain('<img src=x>');
    expect(mail.html).toContain('<strong>Hélène &lt;Martin&gt; - Capitaine KROKDUR</strong>');
    expect(mail.html).not.toContain('mailto:');
  });

  it('copie le texte si le navigateur ne dispose pas de la copie riche', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const mail = buildPortCallMail(mailInput);
    await copyPortCallMail(mail);
    expect(writeText).toHaveBeenCalledWith(mail.text);
  });
});

describe('autorisation Gmail', () => {
  function fakeAuthorization() {
    vi.stubEnv('VITE_GMAIL_CLIENT_ID', '123456-test.apps.googleusercontent.com');
    const requestAccessToken = vi.fn();
    const initTokenClient = vi.fn<(config: GoogleTokenClientConfig) => { requestAccessToken: typeof requestAccessToken }>()
      .mockReturnValue({ requestAccessToken });
    const result = requestGmailDraftAuthorization({ initTokenClient }, email);
    return { result, requestAccessToken, config: initTokenClient.mock.calls[0][0] };
  }

  it('demande le jeton pendant le clic en limitant les portées et en indiquant le compte attendu', async () => {
    const { result, config, requestAccessToken } = fakeAuthorization();
    expect(config.scope).toBe('openid email https://www.googleapis.com/auth/gmail.compose');
    expect(requestAccessToken).toHaveBeenCalledWith({ prompt: '', login_hint: email, include_granted_scopes: false });
    config.callback({ access_token: token, expires_in: 3600, scope: GMAIL_DRAFT_SCOPES });
    await expect(result).resolves.toBe(token);
  });

  it('refuse une autorisation Gmail partielle', async () => {
    const { result, config } = fakeAuthorization();
    config.callback({ access_token: token, expires_in: 3600, scope: 'openid email' });
    await expect(result).rejects.toThrow(GmailDraftConfigurationError);
  });

  it('indique le contact à joindre si Google bloque l’autorisation', async () => {
    const { result, config } = fakeAuthorization();
    config.callback({ access_token: '', expires_in: 0, scope: '', error: 'admin_policy_enforced' });
    await expect(result).rejects.toMatchObject({
      name: 'GmailDraftConfigurationError',
      message: "Rapprochez-vous de Christophe MINASSIAN pour configurer l'envoi automatique de l'email depuis votre boite Gmail",
    });
  });

  it('indique le contact à joindre sans client OAuth SeaPilot', async () => {
    vi.stubEnv('VITE_GMAIL_CLIENT_ID', '');
    const initTokenClient = vi.fn();
    await expect(requestGmailDraftAuthorization({ initTokenClient }, email)).rejects.toThrow(GMAIL_DRAFT_CONFIGURATION_MESSAGE);
    expect(initTokenClient).not.toHaveBeenCalled();
  });
});

describe('création du brouillon Gmail', () => {
  const mail = buildPortCallMail(mailInput);
  const uploadUrl = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/drafts?uploadType=media';
  const lookupUrl = 'https://gmailmcp.googleapis.com/mcp/v1self';
  const draftsUrl = 'https://mail.google.com/mail/?authuser=capitaine%2Bescale%40bbtm.fr#drafts';
  const googleViewUrl = 'https://mail.google.com/mail/u/0/#drafts?compose=google-draft';
  const composeUrl = `${draftsUrl}?compose=google-draft`;
  const attachments = [
    { filename: 'Crew list.xlsx', blob: new Blob(['workbook content'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) },
    { filename: 'Certificat – navire.pdf', blob: new Blob(['registration content'], { type: 'application/pdf' }) },
    { filename: 'Assurance du navire.pdf', blob: new Blob(['insurance content'], { type: 'application/pdf' }) },
    { filename: 'Assurance responsabilité civile du navire – attestation annuelle.pdf', blob: new Blob(['other insurance content'], { type: 'application/pdf' }) },
  ];

  function mockDraftUpload() {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(identity))
      .mockResolvedValueOnce(new Response('logo', { headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(Response.json({ id: 'draft-id' }));
    vi.stubGlobal('fetch', request);
    return request;
  }

  it('publie un brouillon MIME avec les quatre pièces jointes et le logo incorporé si le lien direct est indisponible', async () => {
    const request = mockDraftUpload().mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).resolves.toEqual({
      id: 'draft-id', url: draftsUrl,
    });
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      'https://openidconnect.googleapis.com/v1/userinfo', '/bbtm-report-logo.png', uploadUrl, lookupUrl,
    ]);
    const upload = request.mock.calls[2][1];
    expect(upload.method).toBe('POST');
    expect(upload.headers).toMatchObject({ 'Content-Type': 'message/rfc822', Authorization: `Bearer ${token}` });
    const mime = await (upload.body as Blob).text();
    expect(mime).not.toMatch(/^To:/mu);
    expect(mime).toContain('Content-Type: multipart/alternative;');
    expect(mime).toContain('Content-ID: <seapilot-bbtm-signature@bbtm.fr>');
    expect(mime.match(/^Content-Disposition: attachment;/gmu)).toHaveLength(4);
    expect(mime).toContain('filename="Crew list.xlsx"');
    expect(mime).toContain("filename*=utf-8''Certificat%20%E2%80%93%20navire.pdf");
    expect(mime).not.toContain('filename="Certificat _ navire.pdf"');
    expect(mime).toContain('filename="Assurance du navire.pdf"');
    const continuedName = [...mime.matchAll(/^[ ]filename\*\d+\*=(?:utf-8'')?([^;\r\n]+)/gmu)].map((match) => match[1]).join('');
    expect(decodeURIComponent(continuedName)).toBe(attachments[3].filename);
    expect(mime).toContain(Buffer.from('workbook content').toString('base64'));
    expect(mime).toContain(Buffer.from('other insurance content').toString('base64'));
    const inlineHtml = mail.html.replace('/bbtm-report-logo.png', 'cid:seapilot-bbtm-signature@bbtm.fr');
    expect(mime).toContain(Buffer.from(inlineHtml).toString('base64').match(/.{1,76}/gu)?.join('\r\n'));
  });

  it('place l’adresse de la capitainerie dans le destinataire du brouillon Gmail', async () => {
    const recipientEmail = 'Capitainerie+Escale@ports.example.test';
    const addressedMail = buildPortCallMail({ ...mailInput, recipientEmail });
    const request = mockDraftUpload().mockResolvedValueOnce(new Response(null, { status: 403 }));

    await expect(createGmailDraft({ token, accountEmail: email, mail: addressedMail, attachments })).resolves.toMatchObject({ id: 'draft-id' });
    const mime = await (request.mock.calls[2][1].body as Blob).text();
    expect(mime).toContain(`From: ${email}\r\nTo: ${recipientEmail}\r\n`);
    expect(addressedMail.text).not.toContain(recipientEmail);
    expect(addressedMail.html).not.toContain(recipientEmail);
  });

  it.each([
    'capitainerie', 'capitainerie@-port.example.test', 'capitainerie@port.example.test\r\n',
    'capitainerie@port.example.test, accueil@port.example.test',
  ])('refuse une valeur de destinataire invalide avant de contacter Gmail', async (recipientEmail) => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);

    await expect(createGmailDraft({ token, accountEmail: email, mail: { ...mail, recipientEmail }, attachments }))
      .rejects.toThrow('Renseignez une adresse e-mail valide pour la capitainerie.');
    expect(request).not.toHaveBeenCalled();
  });

  it('résout le lien d’édition Google du brouillon déjà créé avec une demande de métadonnées', async () => {
    const request = mockDraftUpload().mockResolvedValueOnce(Response.json({
      id: 1, result: { structuredContent: { id: 'draft-id', viewUrl: googleViewUrl } },
    }));
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).resolves.toEqual({
      id: 'draft-id', url: draftsUrl, composeUrl,
    });
    const [target, lookup] = request.mock.calls[3];
    expect(target).toBe(lookupUrl);
    expect(lookup).toMatchObject({
      method: 'POST', credentials: 'omit', headers: {
        Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`,
      },
    });
    expect(JSON.parse(lookup.body)).toEqual({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'get_draft', arguments: { draftId: 'draft-id', messageFormat: 'METADATA_ONLY' } },
    });
    expect(request.mock.calls.filter(([url]) => url === uploadUrl)).toHaveLength(1);
  });

  it('résout le lien d’édition retourné dans un événement du flux Google', async () => {
    const encoder = new TextEncoder();
    const result = JSON.stringify({ id: 1, result: { content: [{ type: 'text', text: JSON.stringify({ viewUrl: googleViewUrl }) }] } });
    const cancel = vi.fn();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('event: message\r\ndata: {"method":"notifications/progress"}\r\n\r\n'));
        controller.enqueue(encoder.encode('event: message\r\ndata: '));
        controller.enqueue(encoder.encode(`${result}\r\n\r\n`));
      },
      cancel,
    });
    mockDraftUpload().mockResolvedValueOnce(new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }));
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).resolves.toEqual({
      id: 'draft-id', url: draftsUrl, composeUrl,
    });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([
    undefined, 'https://mail.google.com.example.test/mail/#drafts', 'http://mail.google.com/mail/#drafts',
    'https://user@mail.google.com/mail/#drafts', 'https://mail.google.com/not-mail/#drafts',
  ])('conserve le dossier Brouillons si le lien d’édition est absent ou invalide : %s', async (viewUrl) => {
    mockDraftUpload().mockResolvedValueOnce(Response.json({ id: 1, result: { structuredContent: { viewUrl } } }));
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).resolves.toEqual({
      id: 'draft-id', url: draftsUrl,
    });
  });

  it('rend le brouillon créé si la recherche de son lien d’édition dépasse le délai', async () => {
    vi.useFakeTimers();
    try {
      let markLookupStarted: (() => void) | undefined;
      const lookupStarted = new Promise<void>((resolve) => { markLookupStarted = resolve; });
      const request = mockDraftUpload().mockImplementationOnce((_url, options: RequestInit) => {
        markLookupStarted?.();
        return new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
        });
      });
      const draft = createGmailDraft({ token, accountEmail: email, mail, attachments });
      await lookupStarted;
      await vi.advanceTimersByTimeAsync(2_500);
      await expect(draft).resolves.toEqual({ id: 'draft-id', url: draftsUrl });
      expect(request.mock.calls.filter(([url]) => url === uploadUrl)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([{ ...identity, email: 'autre@bbtm.fr' }, { ...identity, email_verified: false }])('refuse le dossier Gmail d’un autre compte ou sans identité vérifiée', async (profile) => {
    const request = vi.fn().mockResolvedValue(Response.json(profile));
    vi.stubGlobal('fetch', request);
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).rejects.toThrow('ne correspond pas');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
