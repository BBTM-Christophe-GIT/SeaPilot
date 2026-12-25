import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

const profiles = [
  { role: 'marin', label: 'Marin', name: 'CI MARIN' },
  { role: 'capitaine', label: 'Capitaine', name: 'CI CAPITAINE' },
] as const;
const administrator = { role: 'admin', label: 'Admin', name: 'CI ADMIN' } as const;
type Profile = typeof profiles[number] | typeof administrator;

async function signIn(page: Page, profile: Profile, destination: string, finalDestination = destination) {
  // Acknowledge the real first-login dialog through the UI if it blocks an action.
  await page.addLocatorHandler(page.getByRole('dialog', { name: 'Note de mise à jour', exact: true }), async (dialog) => {
    await dialog.getByRole('button', { name: 'Lire plus tard', exact: true }).click();
  });
  await page.goto(destination);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle(/SeaPilot/i);
  await page.getByLabel('Email', { exact: true }).fill(`${profile.role}@seapilot-ci.example.invalid`);
  await page.getByLabel('Mot de passe', { exact: true }).fill('SeaPilot-CI-only-2026!');
  const authentication = page.waitForResponse((response) => new URL(response.url()).pathname === '/auth/v1/token'
    && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  const response = await authentication;
  expect(response.ok(), response.ok() ? 'Local Auth login' : await response.text()).toBe(true);
  await expect(page).toHaveURL(new RegExp(`${finalDestination}$`));
  await expect(page.getByRole('button', { name: `${profile.name} ${profile.label}`, exact: true })).toBeVisible();
  await expect(page.getByText('Préversion · données de démonstration', { exact: true })).toHaveCount(0);
}

async function openNavigation(page: Page) {
  const mobileMenu = page.getByRole('button', { name: 'Ouvrir la navigation', exact: true });
  if (await mobileMenu.isVisible()) await mobileMenu.click();
  const navigation = page.getByRole('navigation', { name: 'Navigation principale', exact: true });
  await expect(navigation).toBeVisible();
  return navigation;
}

async function openPortCallRequest(page: Page) {
  await expect(page.getByRole('heading', { name: 'Demande d’escale', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nouvelle demande', exact: true }).click();
  const project = page.getByRole('combobox', { name: 'Projet', exact: true });
  const scheduledMission = project.getByRole('option', { name: /P601/ });
  await expect(scheduledMission).toHaveCount(1);
  await project.selectOption({ value: (await scheduledMission.getAttribute('value'))! });
  return page.getByRole('group', { name: 'Détails de l’escale', exact: true });
}

async function selectPort(page: Page, port: Locator, name: string) {
  await port.fill(name);
  await page.getByRole('listbox').getByRole('option').filter({ has: page.getByText(name, { exact: true }) }).click();
  await expect(port).toHaveAttribute('aria-expanded', 'false');
  await expect(port).toHaveValue(name);
}

async function saveHarbourEmail(page: Page, field: Locator, email: string) {
  const saved = page.waitForResponse((response) => new URL(response.url()).pathname === '/rest/v1/rpc/save_port_call_harbour_email');
  await field.fill(email);
  await field.press('Tab');
  const response = await saved;
  expect(response.request().postDataJSON()).toMatchObject({ p_email: email });
  expect(response.ok(), await response.text()).toBe(true);
}

async function expectPortFieldsInColumns(port: Locator, quay: Locator, email: Locator) {
  const [portBox, quayBox, emailBox] = await Promise.all([port.boundingBox(), quay.boundingBox(), email.boundingBox()]);
  expect(quayBox!.x).toBeGreaterThan(portBox!.x);
  expect(quayBox!.y).toBeLessThan(emailBox!.y);
  expect(emailBox!.y).toBeGreaterThan(portBox!.y);
  expect(Math.abs(emailBox!.x - portBox!.x)).toBeLessThan(12);
}

async function openDailyDprStep(dialog: Locator) {
  // On mobile the existing UI displays numbered steps and hides their captions.
  await dialog.getByRole('navigation', { name: 'Étapes du DPR', exact: true })
    .getByRole('button', { name: /^2(?:\s|$)/ }).click();
  await expect(dialog.getByRole('heading', { name: 'Informations Journalière', exact: true })).toBeVisible();
}

async function inlinePercent(locator: Locator, property: 'left' | 'width') {
  const style = await locator.getAttribute('style');
  return Number(style?.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([\\d.]+)%`))?.[1]);
}

async function openWorkingTimeDay(page: Page, daysAgo: number) {
  const board = page.getByRole('region', { name: 'Journée de travail', exact: true });
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const selectedDate = new Date(`${today}T12:00:00Z`);
  selectedDate.setUTCDate(selectedDate.getUTCDate() - daysAgo);
  const day = selectedDate.toISOString().slice(0, 10);
  if (daysAgo > 0) {
    if (day.slice(0, 7) !== today.slice(0, 7)) await page.getByRole('button', { name: 'Mois précédent', exact: true }).click();
    await board.getByRole('tablist', { name: 'Jours du registre' }).getByRole('tab').nth(Number(day.slice(8)) - 1).click();
  }
  const grid = board.getByRole('grid', { name: `Grille horaire du ${day}`, exact: true });
  await expect(grid).toBeVisible();
  return { board, grid };
}

const browserErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  // No injected sessions or mocked business data: local Auth/RPC/RLS handles access.
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  // Also guard the URL baked into dist: a stale production build must never receive CI logins.
  const allowedOrigins = new Set(['http://127.0.0.1:4173', 'http://127.0.0.1:55321']);
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (['fetch', 'xhr'].includes(request.resourceType()) && !allowedOrigins.has(new URL(request.url()).origin)) {
      errors.push(`Blocked non-local API request: ${request.method()} ${new URL(request.url()).origin}`);
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
  test.info().annotations.push({ type: 'accounts', description: 'Real isolated Supabase Auth accounts; no role simulator.' });
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page), 'Browser errors and non-local API requests').toEqual([]);
});

test('registre du travail : le réglage Planning ouvre puis referme la correction administrative', async ({ page }) => {
  const settingsPath = '/modules/admin?section=planning';
  await signIn(page, administrator, '/modules/admin');
  await page.getByRole('navigation', { name: 'Sections de l’administration' }).getByRole('link', { name: 'Planning', exact: true }).click();
  const toggle = page.getByRole('checkbox', { name: 'Modification des datas du registre', exact: true });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();

  try {
    await toggle.click();
    await expect(page.getByText('Modification du registre activée.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(toggle).toBeChecked();

    await page.goto('/modules/workingTime');
    const catalog = page.getByRole('navigation', { name: 'Registres accessibles', exact: true });
    const sailors = catalog.getByRole('button', { name: /^Matelot\b/ });
    await expect(sailors).toBeVisible();
    if (await sailors.getAttribute('aria-expanded') === 'false') await sailors.click();
    const sailor = catalog.getByRole('button', { name: /^CI MARIN Matelot\b/ });
    await expect(sailor).toBeVisible();
    await sailor.click();
    const { grid } = await openWorkingTimeDay(page, 2);
    const recordedPeriod = grid.getByRole('gridcell', { name: /^16:00, travail enregistré/ });
    await expect(grid).toHaveAttribute('aria-readonly', 'false');
    await expect(recordedPeriod).toHaveAttribute('aria-haspopup', 'menu');
    await recordedPeriod.press('Shift+F10');
    const menu = page.getByRole('menu', { name: 'Actions de la plage enregistrée', exact: true });
    await expect(menu.getByRole('menuitem', { name: 'Corriger', exact: true })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Retirer', exact: true })).toBeVisible();
  } finally {
    await page.goto(settingsPath);
    await expect(toggle).toBeEnabled();
    if (await toggle.isChecked()) {
      await toggle.click();
      await expect(page.getByText('Modification du registre désactivée.', { exact: true })).toBeVisible();
    }
  }

  await page.reload();
  await expect(toggle).not.toBeChecked();
  await test.info().attach('modification-du-registre', { body: await toggle.locator('..').screenshot(), contentType: 'image/png' });
});

for (const profile of profiles) {
  test.describe(profile.label, () => {
    test('demande d’escale : préparer le mail et télécharger les pièces séparément', async ({ page, isMobile }) => {
      await signIn(page, profile, '/modules/portCalls');
      const readHarbourEmail = '/rest/v1/rpc/port_call_harbour_email';
      const arrivalLookup = page.waitForResponse((response) => new URL(response.url()).pathname === readHarbourEmail);
      const details = await openPortCallRequest(page);
      const arrivalPort = details.getByText('Cherbourg', { exact: true });
      const overridePort = details.getByRole('checkbox', { name: 'Saisir un autre port d’escale', exact: true });
      const escalePort = details.getByRole('combobox', { name: 'Port d’escale', exact: true });
      const quay = details.getByRole('textbox', { name: 'Quai d’escale (facultatif)', exact: true });
      const harbourEmail = details.getByRole('textbox', { name: 'e-mail de la Capitainerie', exact: true });
      const emailId = randomUUID();
      const arrivalEmail = `cherbourg-${emailId}@seapilot-ci.example.invalid`;
      const escaleEmail = `dieppe-${emailId}@seapilot-ci.example.invalid`;

      await expect(arrivalPort).toBeVisible();
      await expect(quay).toHaveValue('quai de France');
      await expect(harbourEmail).toHaveAttribute('type', 'email');
      if (!isMobile) await expectPortFieldsInColumns(arrivalPort, quay, harbourEmail);
      const arrivalContact = await arrivalLookup;
      expect(arrivalContact.ok()).toBe(true);
      await saveHarbourEmail(page, harbourEmail, arrivalEmail);

      await overridePort.check();
      const escaleLookup = page.waitForResponse((response) => new URL(response.url()).pathname === readHarbourEmail
        && response.request().postDataJSON().p_port_key !== arrivalContact.request().postDataJSON().p_port_key);
      await selectPort(page, escalePort, 'Port de Dieppe');
      await quay.fill('quai Henri IV');
      if (!isMobile) await expectPortFieldsInColumns(escalePort, quay, harbourEmail);
      expect((await escaleLookup).ok()).toBe(true);
      await saveHarbourEmail(page, harbourEmail, escaleEmail);

      const missingDetails = page.getByRole('status', { name: 'Informations à compléter pour générer le mail', exact: true });
      const missingArrival = missingDetails.getByText('Renseignez la date et l’heure d’arrivée au port.', { exact: true });
      await expect(missingArrival).toBeVisible();
      await expect(missingArrival).toHaveCSS('color', 'rgb(180, 35, 24)');

      const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
      await page.getByLabel('Date et heure d’arrivée au port').fill(day + 'T09:30');
      const departure = page.getByLabel('Date et heure de départ de l’escale');
      const departureUndefined = page.getByRole('checkbox', { name: 'Date de départ de l’escale non définie' });
      await departureUndefined.check();
      await expect(departure).toBeDisabled();

      const preview = page.getByRole('region', { name: 'Aperçu du mail' });
      const emailBody = preview.locator('.port-call-mail-preview');
      await expect(preview).toContainText('La date de départ reste à confirmer.');
      await departureUndefined.uncheck();
      await departure.fill(day + 'T17:00');
      await expect(missingDetails).toHaveCount(0);
      await expect(preview).toContainText('à 17:00.');
      await expect(emailBody).toHaveText(/^Bonjour,\s*CI VESSEL ASSIGNED, en partance de Le Havre pour Cherbourg,/u);
      await expect(emailBody).not.toContainText('« CI VESSEL ASSIGNED »');
      await expect(emailBody).not.toContainText('1 Demande d’escale');
      await expect(emailBody.getByText('Caractéristiques CI VESSEL ASSIGNED', { exact: true })).toBeVisible();
      await expect(preview.locator('li')).toHaveText(['Crew list', 'Certificat d’enregistrement', 'Certificats d’assurance']);
      const salutation = emailBody.locator('p').filter({ hasText: 'Sincères salutations,' });
      await expect(salutation).toHaveText('Sincères salutations,');
      const signature = emailBody.locator('table').filter({ has: page.getByRole('img', { name: 'BBTM', exact: true }) });
      await expect(signature.locator('strong')).toHaveText('CI CAPITAINE - Capitaine CI VESSEL ASSIGNED');
      for (const value of ['30,4 m', '10,4 m', '3,1 m', 'CI PORT CALL 01', '9000003']) {
        await expect(preview).toContainText(value);
      }
      await page.getByLabel('Longueur totale du convoi (m, facultatif)').fill('123,4');
      await expect(preview).toContainText('Longueur du convoi');
      await expect(preview).toContainText('123,4 m');
      const towed = emailBody.locator('p').filter({ hasText: 'Caractéristiques du remorqué' });
      await expect(towed.locator('strong')).toHaveText([
        'Caractéristiques du remorqué',
        'Nom :',
        'Type d’engin, de navire ou de colis :',
        'Longueur hors tout :',
        'Largeur hors tout :',
        'Tirant d’eau max :',
      ]);
      await expect(towed).toContainText('CI BARGE ESCALE');
      await expect(towed).toContainText('42,2 m');
      await expect(towed).toContainText('2,45 m');
      await expect(towed).not.toContainText(/122,6 t|Classe CI|CI BARGE 01/u);
      const message = await emailBody.innerText();
      expect(message).toMatch(/1 Documentation[\s\S]+2 Convoi[\s\S]+Caractéristiques CI VESSEL ASSIGNED/u);
      expect(message.indexOf('Longueur du convoi')).toBeGreaterThan(message.indexOf('Caractéristiques du remorqué'));
      await expect(emailBody).toContainText('À l’arrivée, CI VESSEL ASSIGNED n’aura pas besoin de service portuaire');
      await expect(preview).toContainText('Dieppe, quai Henri IV');
      await expect(preview.getByText('Destinataire', { exact: true })).toBeVisible();
      await expect(preview).toContainText(escaleEmail);
      await expect(preview).not.toContainText(arrivalEmail);
      await expect(preview).toContainText('captain.port-call@seapilot-ci.example.invalid');
      await expect(preview).toContainText('+33 2 00 00 00 02');
      await expect(signature.getByRole('img', { name: 'BBTM', exact: true })).toBeVisible();
      await page.getByRole('checkbox', { name: 'Pilotage', exact: true }).check();
      await page.getByRole('checkbox', { name: 'Eau', exact: true }).check();
      const wasteCollection = page.getByRole('checkbox', { name: 'Collecte des déchets', exact: true });
      const shorePower = page.getByRole('checkbox', { name: 'Courant de terre', exact: true });
      await expect(wasteCollection).not.toBeChecked();
      await expect(shorePower).not.toBeChecked();
      await wasteCollection.check();
      await shorePower.check();
      await expect(emailBody.locator('li').filter({ hasText: /^(Collecte des déchets|Courant de terre)$/u })).toHaveText([
        'Collecte des déchets', 'Courant de terre',
      ]);
      await wasteCollection.uncheck();
      await expect(emailBody).not.toContainText('Collecte des déchets');
      await expect(emailBody).toContainText('Courant de terre');
      await expect(preview).toContainText('nous aurons besoin des services portuaires suivants');
      await expect(emailBody).toContainText('CI VESSEL ASSIGNED devra s’avitailler en eau');
      await expect(preview.getByRole('button', { name: 'Copier le mail' })).toBeEnabled();
      await expect(preview.getByRole('button', { name: 'Ouvrir dans Gmail' })).toBeDisabled();
      await expect(preview).toContainText("Rapprochez-vous de Christophe MINASSIAN pour configurer l'envoi automatique de l'email depuis votre boite Gmail");

      const attachments = page.getByRole('region', { name: 'Pièces jointes', exact: true });
      await expect(attachments).toContainText('Bordée de l’émetteur CI Bordée');
      await expect(attachments.getByRole('button', { name: 'Certificat d’enregistrement de navire' })).toBeVisible();
      await expect(attachments.getByRole('button', { name: 'Assurance responsabilité CI' })).toBeVisible();
      await expect(attachments.getByRole('button', { name: 'Assurance corps CI' })).toBeVisible();

      // Only the binary responses are synthetic. Certificate metadata and lookup permissions come from SeaPilotCI.
      await page.route('**/api/planning-document-signature', async (route) => {
        expect(route.request().headers().authorization).toMatch(/^Bearer /);
        await route.fulfill({ path: 'public/bbtm-report-logo.png', contentType: 'image/png' });
      });
      const certificateNames = ['Enregistrement CI.pdf', 'Assurance responsabilite CI.pdf', 'Assurance corps CI.pdf'];
      const certificateFiles = new Map(await Promise.all(certificateNames.map(async (name) => {
        const pdf = await PDFDocument.create();
        pdf.addPage();
        pdf.setTitle(name);
        return [name, Buffer.from(await pdf.save())] as const;
      })));
      await page.route((url) => url.origin === 'http://127.0.0.1:55321'
        && /^\/storage\/v1\/object\/fleet-certificates\/\d+\/port-call-ci\//.test(url.pathname), async (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)!);
        const body = certificateFiles.get(name);
        expect(body).toBeDefined();
        expect(route.request().headers().authorization).toMatch(/^Bearer /);
        await route.fulfill({ body, contentType: 'application/pdf' });
      });

      const downloads: Download[] = [];
      const onDownload = (download: Download) => { downloads.push(download); };
      page.on('download', onDownload);
      try {
        await attachments.getByRole('button', { name: 'Télécharger toutes les pièces', exact: true }).click();
        const crewList = 'crew-list-ci-vessel-assigned-ci-bordee-' + day + '.xlsx';
        await expect.poll(() => downloads.map((download) => download.suggestedFilename()).sort())
          .toEqual([...certificateNames, crewList].sort());
        for (const download of downloads) {
          expect(await download.failure()).toBeNull();
          const bytes = await readFile(await download.path());
          const pdf = certificateFiles.get(download.suggestedFilename());
          if (pdf) expect(bytes.equals(pdf)).toBe(true);
          else expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304');
        }
      } finally {
        page.off('download', onDownload);
      }

      await selectPort(page, escalePort, 'Port de Cherbourg');
      await expect(harbourEmail).toHaveValue(arrivalEmail);
      await expect(preview).toContainText(arrivalEmail);
      await expect(preview).not.toContainText(escaleEmail);
      await selectPort(page, escalePort, 'Port de Dieppe');
      await expect(harbourEmail).toHaveValue(escaleEmail);
      await expect(preview).toContainText(escaleEmail);
      expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(page.viewportSize()!.width);

      await page.getByRole('button', { name: `${profile.name} ${profile.label}`, exact: true }).click();
      await page.getByRole('menuitem', { name: 'Deconnexion', exact: true }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.removeLocatorHandler(page.getByRole('dialog', { name: 'Note de mise à jour', exact: true }));
      const colleague = profile.role === 'marin' ? profiles[1] : profiles[0];
      await signIn(page, colleague, '/modules/portCalls');
      await openPortCallRequest(page);
      await expect(harbourEmail).toHaveValue(arrivalEmail);
      await overridePort.check();
      await selectPort(page, escalePort, 'Port de Dieppe');
      await expect(harbourEmail).toHaveValue(escaleEmail);
    });

    test('flotte : exporter les navires du référentiel de sa société', async ({ page }) => {
      await signIn(page, profile, '/modules/fleet', '/modules/certificates');
      await expect(page).toHaveURL(/\/modules\/certificates$/);
      await expect(page.getByRole('heading', { name: 'Certificats flotte', exact: true })).toBeVisible();
      const library = page.getByRole('region', { name: 'Navires et documents', exact: true });
      await expect(page.locator('.app-shell > .content-shell > .topbar')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
      await expect(page.locator('.app-shell > .content-shell')).toHaveCSS('background-color', 'rgb(245, 245, 247)');
      await expect(library).toHaveCSS('border-radius', '14px');
      await expect(page.getByRole('complementary', { name: 'Référentiel des actifs', exact: true })).toHaveCount(0);
      await expect(library.getByRole('searchbox', { name: 'Rechercher un navire ou un document', exact: true })).toBeVisible();
      const folder = library.getByRole('treeitem', { name: 'Navire CI VESSEL ASSIGNED', exact: true });
      const vessel = folder.getByRole('button', { name: /^CI VESSEL ASSIGNED\b/ });
      await vessel.click();
      await expect(vessel).toHaveAttribute('aria-pressed', 'true');
      await expect(folder).toHaveAttribute('aria-expanded', 'true');
      await expect(folder.getByRole('treeitem', { name: /^Catégorie / }).first()).toBeVisible();
      await expect(library.getByRole('button', { name: 'Toute la flotte', exact: true })).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'CI VESSEL ASSIGNED', exact: true })).toHaveCount(0);

      await folder.getByRole('button', { name: /^Fiche navire.*CI VESSEL ASSIGNED$/ }).click();
      const detail = page.getByRole('dialog', { name: 'CI VESSEL ASSIGNED', exact: true });
      await expect(detail.getByRole('tab', { name: 'Vue d’ensemble', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(detail.getByRole('heading', { name: 'Identification maritime', exact: true })).toBeVisible();
      await expect(detail.getByRole('heading', { name: 'Capacités', exact: true })).toBeVisible();
      await expect(detail.getByRole('heading', { name: 'Source BBTM - Flotte', exact: true })).toHaveCount(0);
      await expect(detail.getByRole('button', { name: 'Modifier', exact: true })).toHaveCount(0);

      await detail.getByRole('button', { name: 'Fermer', exact: true }).click();
      await expect(vessel).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'Flotte', exact: true }).click();

      const dialog = page.getByRole('dialog', { name: 'Exporter la flotte', exact: true });
      const vessels = dialog.getByRole('group', { name: 'Navires actifs', exact: true });
      await expect(vessels.getByRole('checkbox', { name: 'CI VESSEL UNASSIGNED', exact: true })).toBeVisible();
      await expect(dialog.getByRole('checkbox', { name: 'CI VESSEL FOREIGN', exact: true })).toHaveCount(0);
      await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(0);

      const submit = dialog.getByRole('button', { name: 'Télécharger le PDF', exact: true });
      await expect(submit).toBeDisabled();
      await vessels.getByRole('checkbox', { name: 'CI VESSEL ASSIGNED', exact: true }).check();
      await dialog.getByRole('checkbox', { name: 'Français', exact: true }).check();
      await expect(submit).toBeEnabled();

      const downloading = page.waitForEvent('download');
      await submit.click();
      const download = await downloading;
      expect(download.suggestedFilename()).toBe('Flotte-BBTM-FR.pdf');
      expect(await download.failure()).toBeNull();
    });

    test('radar : filtre limité aux unités autorisées et retour au périmètre global du profil', async ({ page }) => {
      const [permissions] = await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === '/rest/v1/role_module_permissions'
          && response.request().method() === 'GET'),
        signIn(page, profile, '/'),
      ]);
      expect(permissions.ok()).toBe(true);
      const modules: { module_key: string; role_key: string; is_visible: boolean }[] = await permissions.json();
      const canReadKpi = modules.some((item) => item.role_key === profile.role && item.module_key === 'kpi' && item.is_visible);
      const radar = page.getByRole('region', { name: 'Où agir en priorité ?', exact: true });
      await expect(radar).toBeVisible();
      const scope = radar.getByRole('button', { name: /^Périmètre du radar/ });
      await expect(scope).toContainText('Votre périmètre');
      await scope.click();
      const menu = page.getByRole('menu', { name: 'Périmètres du radar', exact: true });
      await expect(menu.getByRole('menuitem', { name: 'CI VESSEL ASSIGNED', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'CI VESSEL UNASSIGNED', exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'CI VESSEL FOREIGN', exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: 'Périmètre compagnie', exact: true })).toHaveCount(0);
      await menu.getByRole('menuitem', { name: 'CI VESSEL ASSIGNED', exact: true }).click();
      await expect(scope).toContainText('CI VESSEL ASSIGNED');
      const rh = radar.getByRole('group', { name: 'Sélectionner un processus', exact: true }).getByRole('button', { name: /Ressources humaines/ });
      const kpiLink = radar.getByRole('link', { name: 'Voir les indicateurs KPI', exact: true });
      const technical = radar.getByRole('button', { name: 'Détails techniques', exact: true });
      if (canReadKpi) {
        await expect(radar.getByText('Processus KPI', { exact: true })).toBeVisible();
        await expect(radar.getByRole('button', { name: 'Détailler Santé', exact: true })).toBeVisible();
        await rh.click();
        await expect(rh).toHaveAttribute('aria-pressed', 'true');
        await expect(kpiLink).toHaveAttribute('href', /^\/modules\/kpi\?process=humanResources&vessel=[1-9]\d*$/);
        await technical.click();
        await expect(radar.getByRole('button', { name: 'Retour aux processus KPI', exact: true })).toBeVisible();
      } else {
        await expect(kpiLink).toHaveCount(0);
        await expect(technical).toHaveCount(0);
      }
      const overview = canReadKpi ? 'Détails techniques' : 'Vue globale des processus';
      await expect(rh).toContainText('Toutes les bordées');
      await rh.click();
      await expect(rh).toHaveAttribute('aria-pressed', 'true');
      await expect(radar.getByText('Composantes · Ressources humaines', { exact: true })).toBeVisible();
      await expect(radar.locator('.process-criterion-bars')).toBeVisible();
      await expect(radar.locator('.performance-radar-canvas')).toHaveCount(0);
      await rh.click();
      await expect(rh).toHaveAttribute('aria-pressed', 'false');
      await expect(radar.getByText(overview, { exact: true })).toBeVisible();
      const safety = radar.getByRole('group', { name: 'Sélectionner un processus', exact: true }).getByRole('button', { name: /Sécurité/ });
      await expect(safety).toContainText('Toutes les bordées');
      await safety.click();
      const scores = radar.getByRole('group', { name: 'Composition du score Sécurité', exact: true });
      await expect(scores).toContainText('Exercices d’urgence');
      await expect(scores).toContainText('Taux de fréquence (TF)');
      await expect(scores).toContainText('Taux de gravité (TG)');
      const presence = radar.getByRole('region', { name: 'Présence au planning', exact: true });
      await expect(presence).toBeVisible();
      await expect(presence.getByLabel('Date de présence')).toHaveValue(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }));
      await expect(presence).toContainText('CI VESSEL ASSIGNED');
      await expect(presence).not.toContainText('CI VESSEL UNASSIGNED');
      await expect(presence).not.toContainText('CI VESSEL FOREIGN');
      await expect(presence).toContainText('hors score obligatoire');
      await safety.click();
      await expect(radar.getByText(overview, { exact: true })).toBeVisible();
      await scope.click();
      await menu.getByRole('menuitem', { name: /^Votre périmètre/ }).click();
      await expect(scope).toContainText('Votre périmètre');
      if (canReadKpi) await expect(radar.getByText('Processus KPI', { exact: true })).toBeVisible();
      await expect.poll(() => radar.getByRole('group', { name: 'Sélectionner un processus', exact: true })
        .evaluate((node) => node.scrollHeight <= node.clientHeight + 1)).toBe(true);
      await expect(radar.getByRole('button', { name: /Registre médical/ })).toHaveCount(0);
      await radar.getByRole('button', { name: 'Comparer les unités', exact: true }).click();
      await expect(radar.getByRole('img', { name: /Performance globale des unités/ })).toBeVisible();
      await radar.getByRole('group', { name: 'Sélectionner une unité', exact: true }).getByRole('button', { name: /CI VESSEL ASSIGNED/ }).click();
      await expect(radar.getByRole('img', { name: /Performance des processus/ })).toBeVisible();
      await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    });

    test('menu du compte : conserver les rubriques repliées après rechargement', async ({ page, isMobile }) => {
      await signIn(page, profile, '/');
      const account = page.getByRole('button', { name: `${profile.name} ${profile.label}`, exact: true });
      const drawer = page.getByRole('button', { name: 'Ouvrir la navigation', exact: true });
      const sections = page.getByRole('menuitemradio', { name: 'Rubriques seules', exact: true });
      const expanded = page.getByRole('menuitemradio', { name: 'Tout déplier', exact: true });

      async function saveMode(option: Locator, mode: 'sections' | 'expanded') {
        const [response] = await Promise.all([
          page.waitForResponse((response) => new URL(response.url()).pathname === '/auth/v1/user'
            && response.request().method() === 'PUT'),
          option.click(),
        ]);
        expect(response.ok()).toBe(true);
        expect(response.request().postDataJSON()).toMatchObject({ data: { seapilot_menu_mode: mode } });
        await expect(option).toHaveAttribute('aria-checked', 'true');
      }

      await account.click();
      await expect(expanded).toHaveAttribute('aria-checked', 'true');
      try {
        await saveMode(sections, 'sections');
        await expect(expanded).toHaveAttribute('aria-checked', 'false');
        await page.keyboard.press('Escape');
        await expect(account).toHaveAttribute('aria-expanded', 'false');
        await page.reload();
        await expect(account).toBeVisible();
        if (isMobile) await expect(drawer).toHaveAttribute('aria-expanded', 'false');
        await account.click();
        await expect(sections).toHaveAttribute('aria-checked', 'true');
        await page.keyboard.press('Escape');
        const navigation = await openNavigation(page);
        await expect(navigation.getByRole('button', { name: 'Registres', exact: true })).toHaveAttribute('aria-expanded', 'false');
        await expect(navigation.getByRole('button', { expanded: true })).toHaveCount(0);
        await expect(navigation.getByRole('link', { name: 'Daily Progress Report', exact: true })).toHaveCount(0);
      } finally {
        // Desktop and mobile journeys sign in to the same disposable accounts.
        if (isMobile && await drawer.getAttribute('aria-expanded') === 'true') {
          await page.getByRole('button', { name: 'Fermer le menu', exact: true }).click();
        }
        if (await account.getAttribute('aria-expanded') !== 'true') await account.click();
        if (await expanded.getAttribute('aria-checked') !== 'true') await saveMode(expanded, 'expanded');
      }
    });

    test('navigation autorisée, contrôle des outils et refus des routes administrateur', async ({ page }) => {
      await signIn(page, profile, '/modules/workingTime');
      await expect(page.getByRole('heading', { name: 'Suivi du Temps de Travail', exact: true })).toBeAttached();
      await expect(page.getByRole('navigation', { name: 'Registres accessibles', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Rapport de conformité', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Exposition HSE / IMCA', exact: true })).toHaveCount(profile.role === 'capitaine' ? 1 : 0);

      await expect(page.getByRole('link', { name: 'Administration', exact: true })).toHaveCount(0);
      const navigation = await openNavigation(page);
      await expect(navigation.getByRole('link', { name: 'Administration', exact: true })).toHaveCount(0);
      await expect(navigation.getByRole('link', { name: 'Projets', exact: true })).toHaveCount(0);
      await expect(navigation.getByRole('link', { name: 'Registre médical', exact: true })).toHaveCount(profile.role === 'capitaine' ? 1 : 0);
      await navigation.getByRole('link', { name: 'Daily Progress Report', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Daily Progress Report', exact: true })).toBeVisible();

      for (const forbidden of ['admin', 'projects', 'disciplinary', 'organigramme']) {
        await page.goto(`/modules/${forbidden}`);
        await expect(page.getByText('Acces refuse pour ce module.', { exact: true })).toBeVisible();
      }
      await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    });

    test('gestion des accessoires de levage et des remorques du navire affecté', async ({ page }) => {
      await signIn(page, profile, '/modules/lifting/apparaux');
      for (const [section, reference, description] of [
        ['apparaux', '701', 'CI LIFTING SLING'],
        ['remorques', '702', 'CI TOWING LINE'],
      ]) {
        if (section === 'remorques') await page.goto('/modules/lifting/remorques');
        const assigned = page.getByRole('button', { name: 'CI VESSEL ASSIGNED', exact: true });
        await expect(assigned).toBeEnabled();
        await assigned.click();
        const item = page.getByRole('article').filter({ hasText: description });
        await expect(item).toBeVisible();
        await expect(item.getByText('≈ 7 t', { exact: true })).toBeVisible();
        await expect(item.getByText('29 tf', { exact: true })).toBeVisible();
        await expect(item).not.toContainText('MBL estimée');
        for (const action of ['Transférer', 'Remplacer', 'Modifier', 'Supprimer']) {
          const button = item.getByRole('button', { name: `${action} ${reference}`, exact: true });
          if (profile.role === 'capitaine') await expect(button).toBeEnabled();
          else await expect(button).toHaveCount(0);
        }
        if (profile.role === 'capitaine') {
          await item.getByRole('button', { name: `Modifier ${reference}` }).click();
          const dialog = page.getByRole('dialog', { name: 'Fiche matériel' });
          await expect(dialog.getByLabel('Coefficient de sécurité')).toHaveCount(0);
          await expect(dialog.getByLabel('Longueur (m)')).toHaveValue('12.5');
          const swl = dialog.getByLabel('CMU (tonnes)');
          const mbl = dialog.getByLabel(/Charge de rupture minimale/);
          const unit = dialog.getByRole('combobox', { name: 'Unité de la CRM' });
          await expect(swl).toHaveValue('7');
          await swl.focus();
          await expect(swl).toHaveValue('6.5');
          await swl.blur();
          await expect(swl).toHaveValue('7');
          await expect(unit).toHaveValue('tf');
          await expect(mbl).toHaveValue('29');
          await unit.selectOption('kN');
          await expect(mbl).toHaveValue('284.39285');
          await unit.selectOption('tf');
          await expect(mbl).toHaveValue('29');
          await swl.focus();
          await expect(swl).toHaveValue('6.5');
          await dialog.getByRole('button', { name: 'Annuler' }).click();
          await item.getByRole('button', { name: `Transférer ${reference}` }).click();
          const transfer = page.getByRole('dialog', { name: `Transférer le matériel ${reference}` });
          await expect(transfer.getByRole('button', { name: 'CI VESSEL UNASSIGNED' })).toBeVisible();
          await expect(transfer.getByRole('button', { name: 'CI VESSEL FOREIGN' })).toHaveCount(0);
          await transfer.getByRole('button', { name: 'Annuler' }).click();
        }
      }
    });

    test('soutes : ouvrir les relevés du navire autorisé selon les droits du profil', async ({ page }) => {
      await signIn(page, profile, '/modules/seaOperations');
      const command = page.getByRole('button', { name: 'Soutes', exact: true });
      await expect(command).toBeEnabled();

      const configuration = page.waitForResponse(response =>
        new URL(response.url()).pathname === '/rest/v1/rpc/sea_operation_fuel_tanks');
      await command.click();
      const dialog = page.getByRole('dialog', { name: 'Soutes', exact: true });
      await expect(dialog).toBeVisible();
      const response = await configuration;
      expect(response.ok()).toBe(true);
      expect(await response.json()).toMatchObject({ canSetBaseline: profile.role === 'capitaine' });
      await expect(dialog.locator('.so-soutes-tank-target').first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

      const vessel = dialog.getByRole('combobox', { name: 'Navire', exact: true });
      await expect(vessel.locator('option')).toHaveText(['CI VESSEL ASSIGNED']);
      await expect(vessel.locator('option:checked')).toHaveText('CI VESSEL ASSIGNED');
      const save = dialog.getByRole('button', { name: 'Enregistrer les niveaux', exact: true });
      if (profile.role === 'capitaine') {
        const level = dialog.getByRole('spinbutton', { name: 'Niveau', exact: true });
        await expect(level).toBeEnabled();
        await level.fill('100');
        await expect(save).toBeEnabled();
      } else {
        await expect(dialog.getByText(/en consultation/i)).toBeVisible();
        await expect(save).toHaveCount(0);
      }
    });

    test('planning : lire le code et le libellé diagonal d’une mission diffusée sur une journée', async ({ page }) => {
      const published = page.waitForResponse((response) => new URL(response.url()).pathname === '/rest/v1/rpc/latest_planning_release');
      await signIn(page, profile, '/modules/planning');
      expect((await published).ok()).toBe(true);

      const missionName = 'Assistance et remorquage portuaire à Cherbourg';
      const nextMissionName = 'Inspection et assistance portuaire à Cherbourg';
      const row = page.locator('[data-vessel="CI VESSEL ASSIGNED"]');
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
      const tomorrowDate = new Date(`${today}T12:00:00Z`);
      tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
      const tomorrow = tomorrowDate.toISOString().slice(0, 10);
      const dayCell = row.locator(`[data-planning-drop-date="${today}"]`);
      const nextDayCell = row.locator(`[data-planning-drop-date="${tomorrow}"]`);
      const mission = row.getByRole('button', { name: new RegExp(`P601 - ${missionName}`) });
      const nextMission = row.getByRole('button', { name: new RegExp(`P602 - ${nextMissionName}`) });
      const title = mission.locator('xpath=..').locator(':scope > .planning-mission-caption');
      const nextTitle = nextMission.locator('xpath=..').locator(':scope > .planning-mission-caption');
      await expect(page.getByRole('switch', { name: 'Afficher les noms', exact: true })).toHaveCount(0);
      await expect(mission.getByText('P601', { exact: true })).toBeVisible();
      await expect(nextMission.getByText('P602', { exact: true })).toBeVisible();
      await expect(title).toHaveText(missionName);
      await expect(nextTitle).toHaveText(nextMissionName);
      await expect(title).toBeInViewport();
      await expect(title).toHaveCSS('white-space', 'nowrap');
      await expect(title).toHaveCSS('--planning-mission-angle', '25deg');
      await expect.poll(async () => {
        const diagonals = Promise.all([title, nextTitle].map(locator => locator.evaluate(node => {
          const browser = node.ownerDocument.defaultView;
          const { b: sine, d: cosine } = new browser.DOMMatrixReadOnly(browser.getComputedStyle(node).transform);
          const height = node.clientHeight;
          const box = node.getBoundingClientRect();
          return { x: box.x + sine * height, y: box.y, height, sine, cosine };
        })));
        const [cell, nextCell, bar, nextBar, caption, nextCaption, [firstDiagonal, secondDiagonal]] = await Promise.all([
          dayCell.boundingBox(), nextDayCell.boundingBox(), mission.boundingBox(), nextMission.boundingBox(),
          title.boundingBox(), nextTitle.boundingBox(), diagonals,
        ]);
        if (!cell || !nextCell || !bar || !nextBar || !caption || !nextCaption) return null;
        const center = (box: { x: number; width: number }) => box.x + box.width / 2;
        // The labels’ axis-aligned boxes can overlap. Their spacing along the normal keeps the rotated text separate.
        const perpendicularGap = Math.abs((secondDiagonal.y - firstDiagonal.y) * firstDiagonal.cosine
          - (secondDiagonal.x - firstDiagonal.x) * firstDiagonal.sine);
        return {
          dayWidth: Math.round(cell.width),
          compactBarWidth: Math.round(bar.width),
          nextCompactBarWidth: Math.round(nextBar.width),
          barsCentered: Math.abs(center(bar) - center(cell)) <= 1 && Math.abs(center(nextBar) - center(nextCell)) <= 1,
          barsShareTrack: Math.abs(bar.y - nextBar.y) <= 1,
          captionsUnderBars: caption.y >= bar.y + bar.height && nextCaption.y >= nextBar.y + nextBar.height,
          captionOverflows: caption.x + caption.width > cell.x + cell.width,
          captionsDoNotCollide: perpendicularGap >= firstDiagonal.height - 1,
        };
      }).toEqual({ dayWidth: 52, compactBarWidth: 48, nextCompactBarWidth: 48, barsCentered: true,
        barsShareTrack: true, captionsUnderBars: true, captionOverflows: true, captionsDoNotCollide: true });
      await expect(mission).toHaveAttribute('draggable', 'false');

      await page.getByRole('tab', { name: 'Projet', exact: true }).click();
      await expect(title).toBeInViewport();
      await expect(title).toHaveCSS('--planning-mission-angle', '25deg');
    });

    test('planning : imprimer ses douze mois diffusés sur une page', async ({ page }) => {
      const published = page.waitForResponse((response) => new URL(response.url()).pathname === '/rest/v1/rpc/latest_planning_release');
      await signIn(page, profile, '/modules/planning');
      expect((await published).ok()).toBe(true);

      await page.getByRole('button', { name: 'Imprimer mon planning', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Imprimer mon planning', exact: true });
      const collaborator = dialog.getByRole('combobox', { name: 'Collaborateur', exact: true });
      await expect(collaborator.locator('option')).toHaveText([profile.name]);
      await expect(collaborator.locator('option:checked')).toHaveText(profile.name);
      await dialog.getByRole('combobox', { name: 'Nombre de mois', exact: true }).selectOption('12');

      const downloading = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Exporter le PDF', exact: true }).click();
      const download = await downloading;
      const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 7);
      expect(download.suggestedFilename()).toBe(`planning-ci-${profile.role}-${currentMonth}.pdf`);
      expect(await download.failure()).toBeNull();

      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const bytes = new Uint8Array(await readFile(await download.path()));
      const loadingTask = getDocument({ data: bytes, useSystemFonts: true });
      try {
        const document = await loadingTask.promise;
        expect(document.numPages).toBe(1);
        const sheet = await document.getPage(1);
        const { width, height } = sheet.getViewport({ scale: 1 });
        expect(width).toBeCloseTo(841.89, 1);
        expect(height).toBeCloseTo(595.28, 1);
        const { items } = await sheet.getTextContent();
        const text = items.map((item) => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ');
        expect(text).toContain(profile.name);
        expect(text).toContain('CI VESSEL ASSIGNED');
        expect(text).not.toContain('CI VESSEL FOREIGN');
      } finally {
        await loadingTask.destroy();
      }
    });

    test('registre du travail : amplitude enregistrée et première saisie sans droit de correction', async ({ page, isMobile }) => {
      await signIn(page, profile, '/modules/workingTime');
      // Desktop and mobile exercise independent days for each real account.
      const { board } = await openWorkingTimeDay(page, isMobile ? 1 : 0);
      const timelinePanel = board.locator('.working-time-timeline-panel');
      const timeline = board.locator('.working-time-timeline-track');
      const guide = timeline.getByRole('group', { name: 'Amplitude de travail', exact: true });
      const savedMeter = guide.getByRole('meter', { name: 'Amplitude enregistrée', exact: true });
      const liveMeter = guide.getByRole('meter', { name: 'Amplitude prévue', exact: true });
      await expect(guide).toContainText('Amplitude normale 12h00');
      await expect(guide).toContainText('Amplitude maximale 14h00');
      await expect(board.getByRole('gridcell', { name: /^08:00, travail enregistré/ })).toBeVisible();
      await expect(board.getByRole('gridcell', { name: /^19:00, travail enregistré/ })).toBeVisible();
      await expect(savedMeter).toHaveAttribute('aria-valuetext', '11 h 30');
      const savedBand = savedMeter.locator('.working-time-amplitude-band');
      expect(await inlinePercent(savedBand, 'left')).toBeCloseTo(8 / 24 * 100);
      expect(await inlinePercent(savedBand, 'width')).toBeCloseTo(11.5 / 24 * 100);
      const markerPosition = (kind: 'normal' | 'maximum') => inlinePercent(guide.locator(`.working-time-amplitude-marker.is-${kind}`), 'left');
      expect(await markerPosition('normal')).toBeCloseTo(20 / 24 * 100);
      expect(await markerPosition('maximum')).toBeCloseTo(22 / 24 * 100);
      await expect(board.getByRole('grid')).toHaveAttribute('aria-readonly', 'true');
      await expect(board.getByRole('button', { name: 'Enregistrer le brouillon', exact: true })).toHaveCount(0);
      const [panelBounds, readingBounds] = await Promise.all([
        timelinePanel.boundingBox(),
        guide.locator('.working-time-amplitude-reading').boundingBox(),
      ]);
      expect(panelBounds && readingBounds && readingBounds.x >= panelBounds.x
        && readingBounds.x + readingBounds.width <= panelBounds.x + panelBounds.width + 1).toBe(true);
      await test.info().attach('jauge-amplitude', { body: await timelinePanel.screenshot(), contentType: 'image/png' });

      if (isMobile) await page.reload();
      const { grid: emptyGrid } = await openWorkingTimeDay(page, isMobile ? 5 : 4);
      await expect(emptyGrid).toHaveAttribute('aria-readonly', 'false');
      // Start immediately after permissions load. Keep the existing keyboard save
      // independent of the two temporary mouse or touch selections.
      for (const hour of ['11:00', '15:00']) {
        const cell = emptyGrid.getByRole('gridcell', { name: new RegExp('^' + hour + ', repos') });
        if (isMobile) await cell.tap();
        else await cell.click();
      }
      await expect(emptyGrid.getByRole('gridcell', { name: /période à enregistrer/ })).toHaveCount(2);
      await expect(liveMeter).toHaveAttribute('aria-valuetext', '4 h 30');
      await board.getByRole('button', { name: 'Retirer la période 2', exact: true }).click();
      await expect(liveMeter).toHaveAttribute('aria-valuetext', '0 h 30');
      await board.getByRole('button', { name: 'Retirer la période 1', exact: true }).click();
      await expect(emptyGrid.getByRole('gridcell', { name: /période à enregistrer/ })).toHaveCount(0);
      await emptyGrid.getByRole('gridcell', { name: /^08:00, repos/ }).press('Shift+ArrowRight');
      await expect(liveMeter).toHaveAttribute('aria-valuetext', '1 h 00');
      await emptyGrid.getByRole('gridcell', { name: /^08:30, repos, sélectionné/ }).press('Enter');
      const saved = page.waitForResponse((response) => new URL(response.url()).pathname === '/rest/v1/rpc/save_working_time_phases'
        && response.request().method() === 'POST');
      await board.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
      const response = await saved;
      expect(response.ok(), await response.text()).toBe(true);
      await expect(emptyGrid.getByRole('gridcell', { name: /^08:00, travail enregistré/ })).toBeVisible();
      await expect(emptyGrid).toHaveAttribute('aria-readonly', 'true');
      await expect(savedMeter).toHaveAttribute('aria-valuetext', '1 h 00');
      await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    });

    if (profile.role === 'capitaine') {
      test('registre d’un marin affecté : heures enregistrées en lecture seule', async ({ page, isMobile }) => {
        await signIn(page, profile, '/modules/workingTime');
        const catalog = page.getByRole('navigation', { name: 'Registres accessibles', exact: true });
        await catalog.getByRole('button', { name: /^Matelot\b/ }).click();
        await catalog.getByRole('button', { name: /^CI MARIN\b/ }).click();
        const { board, grid } = await openWorkingTimeDay(page, isMobile ? 3 : 2);
        await expect(grid).toHaveAttribute('aria-readonly', 'true');
        const recordedPeriod = grid.getByRole('gridcell', { name: /^16:00, travail enregistré/ });
        await expect(recordedPeriod).toBeDisabled();
        await expect(recordedPeriod).not.toHaveAttribute('aria-haspopup', 'menu');
        await expect(board.getByRole('button', { name: 'Enregistrer la correction', exact: true })).toHaveCount(0);
        await expect(board.getByRole('meter', { name: 'Amplitude enregistrée', exact: true })).toHaveAttribute('aria-valuetext', '11 h 30');
      });
    }

    test('DPR : périmètre réel du profil et brouillon conservé après rechargement', async ({ page, isMobile }) => {
      await signIn(page, profile, '/modules/dpr');
      await expect(page.getByText('CI VISIBLE REPORT', { exact: true })).toBeVisible();
      // Current RPC/RLS rules grant Capitaine the company's DPR history;
      // the pure Marin is limited to their own reports and assigned vessels.
      await expect(page.getByText('CI UNASSIGNED REPORT', { exact: true })).toHaveCount(profile.role === 'capitaine' ? 1 : 0);
      await expect(page.getByText('CI HIDDEN FOREIGN REPORT', { exact: true })).toHaveCount(0);

      await page.getByRole('button', { name: 'Saisir un DPR', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Saisie Daily Progress Report', exact: true });
      await expect(dialog).toBeVisible();
      const vessel = dialog.getByRole('combobox', { name: 'NAVIRE', exact: true });
      await expect(vessel).toHaveValue(/\d+/);
      await expect(vessel.locator('option:checked')).toHaveText('CI VESSEL ASSIGNED');
      await dialog.getByRole('combobox', { name: 'PROJET', exact: true }).selectOption({ label: 'Navire à quai' });
      await openDailyDprStep(dialog);
      const description = `CI ${profile.role} ${test.info().project.name} ${Date.now()}`;
      await dialog.getByRole('textbox', { name: 'DESCRIPTION DE LA JOURNÉE', exact: true }).fill(description);
      const saved = page.waitForResponse((response) => response.url().endsWith('/rest/v1/rpc/dpr_save_payload') && response.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click();
      const response = await saved;
      expect(response.ok(), await response.text()).toBe(true);
      const result = await response.json();
      const savedId = Number((Array.isArray(result) ? result[0] : result).id);
      expect(savedId).toBeGreaterThan(0);
      await expect(dialog.getByRole('status')).toHaveText('Brouillon enregistré.');
      await dialog.getByRole('button', { name: 'Fermer', exact: true }).click();

      const refreshedReports = page.waitForResponse((reportResponse) => {
        const url = new URL(reportResponse.url());
        return url.pathname === '/rest/v1/dpr_reports' && reportResponse.request().method() === 'GET'
          && Boolean(url.searchParams.get('select')?.includes('description'));
      });
      await page.reload();
      const refreshed = await refreshedReports;
      expect(refreshed.ok()).toBe(true);
      const reports = await refreshed.json() as Array<{ id: number; description: string; issuer_name_snapshot: string }>;
      expect(reports.find((item) => Number(item.id) === savedId)).toMatchObject({ description, issuer_name_snapshot: profile.name });
      const savedReport = page.locator('.dpr-row').filter({ has: page.getByText(`Brouillon #${savedId}`, { exact: true }) });
      await expect(savedReport).toBeVisible();
      await expect(savedReport).toContainText(profile.name);
      // Existing mobile rows hide the edit action. Verify their real RLS-backed
      // reload response above; desktop additionally reopens the persisted form.
      if (!isMobile) {
        await savedReport.getByRole('button', { name: 'Modifier', exact: true }).click();
        await openDailyDprStep(dialog);
        await expect(dialog.getByRole('textbox', { name: 'DESCRIPTION DE LA JOURNÉE', exact: true })).toHaveValue(description);
      }
      await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    });
  });
}
