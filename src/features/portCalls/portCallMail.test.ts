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
    expect(mail.text).toContain('en partance de Dunkerque pour Rouen');
    expect(mail.text).toContain('Cherbourg, Quai de France du 03/12/2026 à 08:30 au 04/12/2026 à 15:00');
    expect(mail.text).toContain('Sincères salutations,\n\nLANDEMER\n+33 (0)6 59 57 50 99\nlandemer@bbtm.fr');
    expect(mail.text).toContain('4 Rue Pierre Guinard - Appt 42B - 76600 LE HAVRE');
    expect(mail.text).toContain('- Certificat d’enregistrement\n');
    expect(mail.text).not.toContain('le tirant d’eau est de 2 m');
    expect(mail.text).toContain('n’aura pas besoin de service portuaire');
    expect(mail.text).not.toContain('s’avitailler');
    expect(mail.html).toContain('font-family:Aptos,Arial,sans-serif;font-size:12pt');
    expect(mail.html).toContain('src="/bbtm-report-logo.png" alt="BBTM"');
    expect(mail.html).toContain('<strong>LANDEMER</strong>');
    expect(mail.html).toContain('href="mailto:landemer@bbtm.fr"');
    expect(mail.html).toContain('4 Rue Pierre Guinard - Appt 42B - 76600 LE HAVRE');
    expect(mail.html).not.toContain('google.com/maps');
    expect(mail.html).not.toMatch(/<a\b[^>]*>4 Rue Pierre Guinard/iu);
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
      'Caractéristiques du navire',
      'Longueur hors tout : 30,62 m',
      'Largeur hors tout : 8 m',
      'Tirant d’eau : 3,25 m',
      'Immatriculation : LH 012345',
      'Numéro IMO : 0012345',
      'Longueur du convoi : 42,0 m',
    ].join('\n'));
    expect(mail.html).toContain('<strong>Caractéristiques du navire</strong>');
    expect(mail.html).toContain('<strong>Tirant d’eau :</strong> 3,25 m');
    expect(mail.html).toContain('<strong>Longueur du convoi :</strong> 42,0 m');
    expect(mail.text).not.toContain('le tirant d’eau est de 2 m');
  });

  it('affiche les caractéristiques renseignées du remorqué, avec leur précision', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      towedCharacteristics: [emptyTow, {
        ...emptyTow, name: 'Barge <A>', assetType: 'Ponton', lengthOverallM: 44.25, breadthOverallM: 12.1, maxDraftM: 2.45,
        lightDisplacementT: 18.55, flag: 'France', classificationSociety: 'Bureau Veritas', registrationNumber: 'SE 102',
      }],
    });

    expect(mail.text).toContain([
      'Caractéristiques du remorqué',
      'Nom : Barge <A>',
      'Type : Ponton',
      'Longueur hors tout : 44,25 m',
      'Largeur hors tout : 12,1 m',
      'Tirant d’eau maximal : 2,45 m',
      'Déplacement léger : 18,55 t',
      'Pavillon : France',
      'Société de classification : Bureau Veritas',
      'N° d’enregistrement : SE 102',
    ].join('\n'));
    expect(mail.html).toContain('<strong>Caractéristiques du remorqué</strong>');
    expect(mail.html).toContain('<strong>Nom :</strong> Barge &lt;A&gt;');
    expect(mail.html).toContain('<strong>Tirant d’eau maximal :</strong> 2,45 m');
    const towedSection = mail.text.split('Caractéristiques du remorqué')[1];
    expect(towedSection).not.toContain('Non renseigné');
  });

  it('omet la section si le projet ne renseigne aucune caractéristique du remorqué', () => {
    const mail = buildPortCallMail({ ...mailInput, towedCharacteristics: [emptyTow] });
    expect(mail.text).not.toContain('Caractéristiques du remorqué');
    expect(mail.html).not.toContain('Caractéristiques du remorqué');
  });

  it('signale les caractéristiques manquantes et omet le convoi non saisi', () => {
    const mail = buildPortCallMail({
      ...mailInput,
      characteristics: { lengthOverall: '100 ft', beamOverallM: null, draftMeters: null, registrationNumber: '', imoNumber: '' },
    });

    expect(mail.text).toContain('Longueur hors tout : Non renseigné');
    expect(mail.text).toContain('Tirant d’eau : Non renseigné');
    expect(mail.text).not.toContain('Longueur du convoi');
    expect(mail.html).not.toContain('Longueur du convoi');
  });

  it('affiche les services et adapte l’avitaillement aux cases cochées', () => {
    const mail = buildPortCallMail({ ...mailInput, services: ['Lamanage', 'Pilotage'], supplies: ['Eau', 'Carburant'] });
    expect(mail.text).toContain('suivants :\n- Pilotage\n- Lamanage');
    expect(mail.text).not.toContain('Remorquage');
    expect(mail.text).toContain('« LANDEMER » devra s’avitailler en carburant et en eau.');
    expect(buildPortCallMail({ ...mailInput, supplies: ['Eau'] }).text).toContain('devra s’avitailler en eau.');
    expect(buildPortCallMail({ ...mailInput, supplies: ['Carburant'] }).text).toContain('devra s’avitailler en carburant.');
  });

  it('échappe la saisie interactive avant l’aperçu HTML et omet les contacts manquants', () => {
    const mail = buildPortCallMail({ ...mailInput, callQuay: '<img src=x>', vesselName: 'KROKDUR', vesselPhone: null, vesselEmail: null });
    expect(mail.html).toContain('&lt;img src=x&gt;');
    expect(mail.html).not.toContain('<img src=x>');
    expect(mail.html).toContain('<strong>KROKDUR</strong>');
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
  const attachments = [
    { filename: 'Crew list.xlsx', blob: new Blob(['workbook content'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) },
    { filename: 'Certificat – navire.pdf', blob: new Blob(['registration content'], { type: 'application/pdf' }) },
    { filename: 'Assurance du navire.pdf', blob: new Blob(['insurance content'], { type: 'application/pdf' }) },
    { filename: 'Assurance responsabilité civile du navire – attestation annuelle.pdf', blob: new Blob(['other insurance content'], { type: 'application/pdf' }) },
  ];

  it('publie un brouillon MIME avec les quatre pièces jointes et le logo incorporé', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json(identity))
      .mockResolvedValueOnce(new Response('logo', { headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(Response.json({ id: 'draft-id' }));
    vi.stubGlobal('fetch', request);
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).resolves.toEqual({
      id: 'draft-id', url: 'https://mail.google.com/mail/?authuser=capitaine%2Bescale%40bbtm.fr#drafts',
    });
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      'https://openidconnect.googleapis.com/v1/userinfo', '/bbtm-report-logo.png',
      'https://gmail.googleapis.com/upload/gmail/v1/users/me/drafts?uploadType=media',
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

  it.each([{ ...identity, email: 'autre@bbtm.fr' }, { ...identity, email_verified: false }])('refuse le dossier Gmail d’un autre compte ou sans identité vérifiée', async (profile) => {
    const request = vi.fn().mockResolvedValue(Response.json(profile));
    vi.stubGlobal('fetch', request);
    await expect(createGmailDraft({ token, accountEmail: email, mail, attachments })).rejects.toThrow('ne correspond pas');
    expect(request).toHaveBeenCalledTimes(1);
  });
});
