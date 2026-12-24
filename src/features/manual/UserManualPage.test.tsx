import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { RequireAuth } from '../auth/RequireAuth';
import { APP_MODULES, type ModuleKey } from '../permissions/moduleAccess';
import type { RoleKey } from '../permissions/roles';
import { AppShell } from '../shell/AppShell';
import { UserManualPage } from './UserManualPage';
import { getManualModules, MANUAL_GUIDES } from './manualGuides';

vi.mock('../serviceNotes/serviceNoteQueries', () => ({ fetchUnsignedServiceNoteNotifications: vi.fn().mockResolvedValue([]), formatServiceNoteDate: vi.fn() }));
vi.mock('../humanResources/hrDocumentNotifications', () => ({ fetchHrDocumentExpiryNotifications: vi.fn().mockResolvedValue([]), formatHrDocumentExpiryDate: vi.fn(), getHrDocumentExpiryWindow: vi.fn() }));
vi.mock('../annualReviews/annualReviewQueries', () => ({ fetchAnnualReviewNotifications: vi.fn().mockResolvedValue([]) }));
vi.mock('../actionPlan/actionPlanQueries', () => ({ fetchActionPlanNotifications: vi.fn().mockResolvedValue([]), markActionPlanNotificationRead: vi.fn() }));
vi.mock('../disciplinary/disciplinaryWorkflow', () => ({ fetchDisciplinaryNotifications: vi.fn().mockResolvedValue([]), markDisciplinaryNotificationRead: vi.fn(), DISCIPLINARY_NOTIFICATIONS_CHANGED: 'disciplinary:changed' }));

// Authenticated role fixtures go through the production role/matrix loading path.
// No administrator session, rolesOverride or previewMode is used.
function renderManual({ role = 'marin', route = '/manual', hidden = [], signedIn = true, permissionError = false }: {
  role?: RoleKey; route?: string; hidden?: ModuleKey[]; signedIn?: boolean; permissionError?: boolean;
} = {}) {
  const user = { id: `${role}-manual-fixture`, email: `${role}@example.test` };
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: signedIn ? { user } : null }, error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user: signedIn ? user : null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(),
    },
    from: vi.fn((table: string) => {
      if (table === 'user_roles') return { select: vi.fn().mockResolvedValue({ data: [{ role_key: role }], error: null }) };
      if (table === 'role_module_permissions') return { select: vi.fn().mockReturnValue({ in: vi.fn().mockResolvedValue({
        data: APP_MODULES.map((module) => ({ module_key: module.key, role_key: role, is_visible: module.allowedRoles.includes(role) && !hidden.includes(module.key) })),
        error: permissionError ? new Error('Permissions unavailable') : null,
      }) }) };
      if (table === 'people') return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({
        data: { id: 42, first_name: 'Alex', last_name: 'DUPONT', function_label: role === 'marin' ? 'Matelot' : 'Capitaine', grade_label: '' }, error: null,
      }) }) }) };
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
  render(<AuthProvider client={client as never}><MemoryRouter initialEntries={[route]}><Routes>
    <Route path="login" element={<div>Connexion requise</div>} />
    <Route element={<RequireAuth />}><Route element={<AppShell client={client as never} />}>
      <Route index element={<div>Accueil du compte</div>} />
      <Route path="manual/:moduleKey?" element={<UserManualPage />} />
      <Route path="modules/:moduleKey" element={<div>Module ouvert</div>} />
    </Route></Route>
  </Routes></MemoryRouter></AuthProvider>);
  return client;
}

describe('Manuel d’utilisation', () => {
  it('covers every module permitted by the Marin catalog, including the documentary route', () => {
    const modules = APP_MODULES.filter((module) => module.allowedRoles.includes('marin'));
    expect(getManualModules(modules).map((module) => module.key)).toEqual(modules.filter((module) => module.key !== 'fleet').map((module) => module.key));
    expect(MANUAL_GUIDES.marad?.access).toContain('lecture seule');
    expect(MANUAL_GUIDES.technicalDocuments?.access).toContain('attente de migration');
  });

  it.each(['marin', 'capitaine'] as const)('opens through help after the mailbox and before identity for an authenticated %s', async (role) => {
    const user = userEvent.setup();
    const client = renderManual({ role, route: '/' });
    const help = await screen.findByRole('link', { name: 'Manuel d’utilisation' });
    const mailbox = screen.getByRole('link', { name: `Ouvrir Gmail pour ${role}@example.test dans une nouvelle fenêtre` });
    expect(help.previousElementSibling).toBe(mailbox);
    expect(mailbox.previousElementSibling).toContainElement(screen.getByRole('button', { name: 'Notifications' }));
    expect(help.nextElementSibling).toHaveClass('user-menu');
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    await user.click(help);
    expect(await screen.findByRole('heading', { level: 1, name: 'Manuel d’utilisation' })).toBeInTheDocument();
    expect(screen.queryByText('Vous êtes à jour.')).not.toBeInTheDocument();
    expect(client.from).toHaveBeenCalledWith('user_roles');
    expect(client.from).toHaveBeenCalledWith('role_module_permissions');
    const navigation = screen.getByRole('navigation', { name: 'Modules du manuel' });
    for (const module of APP_MODULES.filter((item) => item.allowedRoles.includes('marin') && item.key !== 'fleet')) {
      expect(within(navigation).getByRole('link', { name: module.label })).toHaveAttribute('href', `/manual/${module.key}`);
    }
    expect(within(navigation).queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
  });

  it('opens a notice, moves focus to the article and links to the correct module', async () => {
    const user = userEvent.setup();
    renderManual();
    const navigation = await screen.findByRole('navigation', { name: 'Modules du manuel' });
    await user.click(within(navigation).getByRole('link', { name: 'Daily Progress Report' }));
    expect(screen.getByRole('article')).toHaveFocus();
    expect(screen.getByRole('article')).toHaveTextContent('3 jours suivant leur création');
    expect(screen.getByRole('article')).toHaveTextContent('un mois avant l’embarquement');
    expect(screen.getByRole('article')).toHaveTextContent('un mois après le débarquement');
    expect(screen.getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', '/modules/dpr');
    await user.click(screen.getByRole('link', { name: 'Ouvrir le module' }));
    expect(screen.getByText('Module ouvert')).toBeInTheDocument();
  });

  it('searches content without accents and recovers from no results', async () => {
    const user = userEvent.setup();
    renderManual();
    const input = await screen.findByRole('searchbox', { name: 'Rechercher dans le manuel' });
    await user.type(input, 'indemnites kilometriques');
    expect(within(screen.getByRole('navigation', { name: 'Modules du manuel' })).getAllByRole('link')).toHaveLength(1);
    await user.click(within(screen.getByRole('navigation', { name: 'Modules du manuel' })).getByRole('link', { name: 'Notes de frais' }));
    expect(screen.getByRole('article')).toHaveTextContent('Émettre une note de frais');
    await user.clear(input);
    await user.type(input, 'zzzzzz');
    expect(screen.getByText('Aucune notice ne correspond à votre recherche.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Effacer la recherche' }));
    expect(input).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent(`${getManualModules(APP_MODULES.filter((module) => module.allowedRoles.includes('marin'))).length} notices disponibles`);
  });

  it.each(['marin', 'capitaine'] as const)('documents the internal audit workflow and its actual restrictions for an authenticated %s', async (role) => {
    renderManual({ role, route: '/manual/internalAudits' });
    const navigation = await screen.findByRole('navigation', { name: 'Modules du manuel' });
    expect(within(navigation).getByRole('heading', { name: 'Audits' })).toBeInTheDocument();
    for (const label of ['OVID', 'eCMID', 'Audit ISM Externe', 'Audit ISM Interne', 'Audit Client']) {
      expect(within(navigation).getByRole('link', { name: label })).toBeInTheDocument();
    }
    const article = screen.getByRole('article');
    expect(within(article).getByRole('heading', { name: 'Audit ISM Interne', level: 2 })).toBeInTheDocument();
    expect(within(article).getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', '/modules/internalAudits');
    for (const detail of ['61 questions', '3 points par question', '± 3 mois calendaires', 'N/A retire entièrement le barème', 'Grille LE ROZEL', 'Capitaines LE ROZEL', 'Chefs Mécaniciens LE ROZEL', 'Équipage LE ROZEL', 'délai de traitement', 'figés et conservés', 'année N−1', 'même site ou navire']) {
      expect(article).toHaveTextContent(detail);
    }
    expect(article).toHaveTextContent('Marin et Capitaine consultent les audits de leur périmètre');
    expect(article).toHaveTextContent('affectés à leur personne ou à une fonction qu’ils exercent');
    expect(article).toHaveTextContent('La clôture est réservée aux responsables habilités');
    expect(article).toHaveTextContent('Chaque enregistrement reste dans l’historique');
    expect(article).toHaveTextContent('La finalisation fige la grille ; elle ne clôture pas automatiquement les écarts.');
  });

  it.each([
    ['ovid', 'OVID'], ['ecmid', 'eCMID'], ['externalIsmAudits', 'Audit ISM Externe'], ['clientAudits', 'Audit Client'],
  ] as const)('documents the common annual documentary audit workflow in %s', async (moduleKey, label) => {
    renderManual({ route: `/manual/${moduleKey}` });
    const article = await screen.findByRole('article');
    expect(within(article).getByRole('heading', { name: label, level: 2 })).toBeInTheDocument();
    if (moduleKey === 'clientAudits') {
      expect(article).toHaveTextContent('dépliez l’année et choisissez le dossier du client');
      expect(article).toHaveTextContent('Nouvel audit client');
    } else {
      expect(article).toHaveTextContent('année et le navire');
    }
    expect(article).toHaveTextContent('Findings');
    expect(article).toHaveTextContent('un seul écart');
    expect(article).toHaveTextContent('fonction réellement exercée');
    expect(within(article).getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', `/modules/${moduleKey}`);
  });

  it.each((['marin', 'capitaine'] as const).flatMap((role) => [
    { role, moduleKey: 'regulatoryLibrary', label: 'Bibliothèque Réglementaire', details: ['un mois calendaire', 'Historique', 'changer son adresse impose une nouvelle revue', 'elles ne sont pas détectées automatiquement'] },
    { role, moduleKey: 'regulatorySafety', label: 'Sécurité Maritime', details: ['Division 160', 'Division 213', 'Division 214', 'Division 222', 'Lire le PDF dans SeaPilot, même si le texte ne figure pas dans vos favoris', 'Précédente et Suivante', 'Réessayer ou sur Ouvrir le PDF'] },
    { role, moduleKey: 'regulatoryTransport', label: 'Code des Transports', details: ['Légifrance bloque son affichage intégré', 'un nouvel onglet', 'Valider la revue', 'suivi mensuel'] },
  ]))('documents $moduleKey and the real $role read-only access', async ({ role, moduleKey, label, details }) => {
    renderManual({ role, route: `/manual/${moduleKey}` });
    const article = await screen.findByRole('article');
    expect(within(article).getByRole('heading', { name: label, level: 2 })).toBeInTheDocument();
    expect(within(article).getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', `/modules/${moduleKey}`);
    expect(article).toHaveTextContent('Marin et Capitaine consultent les textes');
    expect(article).toHaveTextContent('Administration, Direction et Armement peuvent ajouter ou modifier les liens et enregistrer les revues de leur société.');
    expect(article).toHaveTextContent('Seuls les administrateurs peuvent supprimer un lien dans Administration → Liens réglementaires.');
    expect(article).toHaveTextContent('SeaPilot conserve les revues précédentes sans les afficher.');
    expect(article).toHaveTextContent('télécharger depuis le Carnet de veille ou depuis Mes favoris');
    expect(article).toHaveTextContent('chaque revue conserve la pièce jointe');
    expect(article).toHaveTextContent('Administration, Direction et Armement utilisent Ajouter un lien.');
    expect(article).toHaveTextContent('La rubrique est présélectionnée et tous les champs sont facultatifs.');
    expect(article).toHaveTextContent('HTTPS sans identifiant ni mot de passe');
    expect(article).toHaveTextContent('le nom du fichier, à défaut le domaine du lien, puis « Référence sans titre »');
    expect(article).toHaveTextContent('remplacer ou retirer le fichier');
    expect(article).toHaveTextContent('cliquez sur Enregistrer.');
    expect(article).not.toHaveTextContent('Enregistrer le lien');
    if (moduleKey !== 'regulatoryLibrary') {
      expect(article).not.toHaveTextContent('Liens directs');
      expect(article).toHaveTextContent('Choisir mes favoris affiche tous les liens de la rubrique');
      expect(article).toHaveTextContent('enregistré immédiatement pour votre compte');
      expect(article).toHaveTextContent('retirer le favori sans modifier la bibliothèque partagée');
    }
    for (const detail of details) expect(article).toHaveTextContent(detail);
  });

  it.each(['marin', 'capitaine'] as const)('hides all regulatory notices from %s when the parent library permission is denied', async (role) => {
    renderManual({ role, route: '/manual/regulatorySafety', hidden: ['regulatoryLibrary'] });
    expect(await screen.findByRole('heading', { name: 'Notice indisponible' })).toBeInTheDocument();
    const navigation = within(screen.getByRole('navigation', { name: 'Modules du manuel' }));
    for (const label of ['Bibliothèque Réglementaire', 'Sécurité Maritime', 'Code des Transports']) {
      expect(navigation.queryByRole('link', { name: label })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: 'Ouvrir le module' })).not.toBeInTheDocument();
  });

  it.each(['/manual/dpr', '/manual/unknown'])('refuses a hidden or unknown direct notice at %s', async (route) => {
    renderManual({ route, hidden: ['dpr'] });
    expect(await screen.findByRole('heading', { name: 'Notice indisponible' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ouvrir le module' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Modules du manuel' })).queryByRole('link', { name: 'Daily Progress Report' })).not.toBeInTheDocument();
  });

  it('fails closed when permissions cannot load', async () => {
    renderManual({ permissionError: true });
    expect(await screen.findByText("Impossible de charger vos droits d'acces.")).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Modules du manuel' })).not.toBeInTheDocument();
  });

  it('requires a signed-in account for direct manual links', async () => {
    renderManual({ signedIn: false, route: '/manual/planning' });
    expect(await screen.findByText('Connexion requise')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Manuel d’utilisation' })).not.toBeInTheDocument();
  });
});
