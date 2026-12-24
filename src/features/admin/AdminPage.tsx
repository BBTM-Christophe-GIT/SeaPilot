import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarDays, ClipboardCheck, Database, FolderSync, Image, Link2, MailPlus, PanelLeft, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { APP_MODULES, type ModuleKey } from '../permissions/moduleAccess';
import {
  fetchNavigationPermissions,
  setNavigationPermission,
  type NavigationPermission,
} from '../permissions/navigationPermissions';
import { ROLE_KEYS, ROLE_LABELS, type RoleKey } from '../permissions/roles';
import { REGULATORY_CATEGORY_MODULES } from '../regulatoryLibrary/regulatoryModel';
import type { AppShellOutletContext } from '../shell/AppShell';
import {
  assignUserRole,
  deleteSeaPilotUser,
  fetchActionPlanAdminSettings,
  fetchAdminUsers,
  fetchSharePointImportSources,
  removeUserRole,
  resendSeaPilotUserAccess,
  saveActionPlanAdminSettings,
  type ActionPlanAdminSettings,
  type AdminInvitationResult,
  type AdminUser,
  type SharePointImportSource,
} from './adminQueries';
import { InviteUserDialog } from './InviteUserDialog';
import { AdminGoogleDriveSetup } from './AdminGoogleDriveSetup';
import { AdminCollaboratorCoverage } from './AdminCollaboratorCoverage';
import {
  adminUserEmploymentStatus, fetchAdminCollaborators, filterAdminUsers, mapAdminCollaborators,
  type AdminCollaboratorRow, type AdminPopulation,
} from './adminCollaborators';
import './adminSections.css';
import { AdminCrewPreferences } from './AdminCrewPreferences';
import { AdminFleetOrder } from './AdminFleetOrder';
import { AdminApplicationLogo } from './AdminApplicationLogo';
import { AdminWorkingTimeEditSettings } from './AdminWorkingTimeEditSettings';
import { AdminPlanningHolidaySettings } from './AdminPlanningHolidaySettings';
import { AdminRegulatoryLinks } from './AdminRegulatoryLinks';

const permissionModules = APP_MODULES.filter((module) => module.navigationKind !== 'hidden' || module.key === 'fleet');

const ADMIN_SECTIONS = [
  { key: 'users', label: 'Utilisateurs', icon: Users },
  { key: 'access', label: 'Accès et rôles', icon: ShieldCheck },
  { key: 'documents', label: 'Documents et Google Drive', icon: FolderSync },
  { key: 'regulatory', label: 'Liens réglementaires', icon: Link2 },
  { key: 'action-plan', label: 'Plan d’action', icon: ClipboardCheck },
  { key: 'crew', label: 'Équipages', icon: Users },
  { key: 'planning', label: 'Planning', icon: CalendarDays },
  { key: 'branding', label: 'Logo de l’application', icon: Image },
  { key: 'imports', label: 'Imports et migration', icon: Database },
] as const;

interface AdminPageProps {
  client?: SupabaseClient;
  previewMode?: boolean;
}

function sortRoles(roles: RoleKey[]): RoleKey[] {
  return ROLE_KEYS.filter((role) => roles.includes(role));
}

function updateUserRoles(users: AdminUser[], userId: string, role: RoleKey, checked: boolean): AdminUser[] {
  return users.map((user) => {
    if (user.id !== userId) {
      return user;
    }

    const nextRoles = checked
      ? sortRoles(Array.from(new Set([...user.roles, role])))
      : user.roles.filter((existingRole) => existingRole !== role);

    return {
      ...user,
      roles: nextRoles,
    };
  });
}

function updateNavigationPermissions(
  permissions: NavigationPermission[],
  roleKey: RoleKey,
  moduleKey: ModuleKey,
  isVisible: boolean,
): NavigationPermission[] {
  return permissions.map((permission) =>
    permission.roleKey === roleKey && permission.moduleKey === moduleKey
      ? { ...permission, isVisible }
      : permission,
  );
}

export function AdminPage({ client = supabase, previewMode = false }: AdminPageProps) {
  const [searchParams] = useSearchParams();
  const context = useOutletContext<AppShellOutletContext | null>();
  const visible = new Set(context?.visibleModules?.map((module) => module.key));
  const regulatoryCategories = (['safety', 'transport'] as const).filter((category) =>
    context?.roles.includes('admin') && visible.has('admin') && visible.has('regulatoryLibrary')
      && visible.has(REGULATORY_CATEGORY_MODULES[category]),
  );
  const sections = ADMIN_SECTIONS.filter(({ key }) => key !== 'regulatory' || regulatoryCategories.length > 0);
  const activeSection = sections.find((section) => section.key === searchParams.get('section'))?.key ?? 'users';
  const needsDirectoryData = activeSection !== 'branding' && activeSection !== 'regulatory';
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [people, setPeople] = useState<AdminCollaboratorRow[]>([]);
  const [population, setPopulation] = useState<AdminPopulation>('current');
  const [directoryReady, setDirectoryReady] = useState(false);
  const [importSources, setImportSources] = useState<SharePointImportSource[]>([]);
  const [navigationPermissions, setNavigationPermissions] = useState<NavigationPermission[]>([]);
  const [actionPlanSettings, setActionPlanSettings] = useState<ActionPlanAdminSettings>({ editButtonEnabled: true });
  const [isLoading, setIsLoading] = useState(true);
  const [savingRoleKey, setSavingRoleKey] = useState<string | null>(null);
  const [savingUserActionKey, setSavingUserActionKey] = useState<string | null>(null);
  const [savingNavigationKey, setSavingNavigationKey] = useState<string | null>(null);
  const [isSavingActionPlanSettings, setIsSavingActionPlanSettings] = useState(false);
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!needsDirectoryData) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    setIsLoading(true);
    setDirectoryReady(false);
    setErrorMessage(null);

    Promise.all([
      fetchAdminUsers(client),
      fetchSharePointImportSources(client),
      fetchNavigationPermissions(client),
      fetchActionPlanAdminSettings(client).catch(() => ({ editButtonEnabled: true })),
      fetchAdminCollaborators(client),
    ])
      .then(([loadedUsers, loadedImportSources, loadedNavigationPermissions, loadedActionPlanSettings, loadedPeople]) => {
        if (isMounted) {
          setUsers(loadedUsers);
          setPeople(loadedPeople);
          setDirectoryReady(true);
          setImportSources(loadedImportSources);
          setNavigationPermissions(loadedNavigationPermissions);
          setActionPlanSettings(loadedActionPlanSettings);
        }
      })
      .catch(() => {
        if (isMounted) {
          setErrorMessage("Impossible de charger les utilisateurs.");
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [client, needsDirectoryData]);

  async function handleRoleChange(userId: string, role: RoleKey, checked: boolean) {
    const operationKey = `${userId}:${role}`;

    setSavingRoleKey(operationKey);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      if (checked) {
        await assignUserRole(client, userId, role);
      } else {
        await removeUserRole(client, userId, role);
      }

      setUsers((currentUsers) => updateUserRoles(currentUsers, userId, role, checked));
      setStatusMessage("Role mis a jour.");
    } catch {
      setErrorMessage("Impossible de modifier ce role.");
    } finally {
      setSavingRoleKey(null);
    }
  }

  async function handleNavigationPermissionChange(roleKey: RoleKey, moduleKey: ModuleKey, isVisible: boolean) {
    const operationKey = `${roleKey}:${moduleKey}`;

    setSavingNavigationKey(operationKey);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      await setNavigationPermission(client, roleKey, moduleKey, isVisible);
      setNavigationPermissions((currentPermissions) =>
        updateNavigationPermissions(currentPermissions, roleKey, moduleKey, isVisible),
      );
      setStatusMessage('Acces de navigation mis a jour.');
    } catch {
      setErrorMessage("Impossible de modifier cet acces de navigation.");
    } finally {
      setSavingNavigationKey(null);
    }
  }

  async function handleResendAccess(user: AdminUser) {
    setSavingUserActionKey(`${user.id}:resend`);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      setStatusMessage(await resendSeaPilotUserAccess(client, user.id));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible d'envoyer un nouveau lien.");
    } finally {
      setSavingUserActionKey(null);
    }
  }

  async function handleDeleteUser(user: AdminUser) {
    const confirmed = window.confirm(
      `Supprimer l’utilisateur ${user.displayName} (${user.email}) ?\n\n`
      + 'Son accès sera désactivé définitivement. Sa fiche RH et son historique métier seront conservés.',
    );
    if (!confirmed) return;

    setSavingUserActionKey(`${user.id}:delete`);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const message = await deleteSeaPilotUser(client, user.id);
      setUsers((currentUsers) => currentUsers.filter((candidate) => candidate.id !== user.id));
      setPeople((currentPeople) => currentPeople.map((person) => person.user_id === user.id ? { ...person, user_id: null } : person));
      setStatusMessage(message);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Impossible de supprimer cet utilisateur.");
    } finally {
      setSavingUserActionKey(null);
    }
  }

  async function handleUserInvited(delivery: AdminInvitationResult['delivery']) {
    if (delivery === 'email') {
      setIsInviteDialogOpen(false);
      setStatusMessage("Invitation envoyée. L'utilisateur doit maintenant activer son compte depuis l'email reçu.");
    } else {
      setStatusMessage("Compte créé. Utilisez le lien d'activation personnel affiché dans la fenêtre.");
    }

    try {
      const [loadedUsers, loadedPeople] = await Promise.all([fetchAdminUsers(client), fetchAdminCollaborators(client)]);
      setUsers(loadedUsers);
      setPeople(loadedPeople);
    } catch {
      setErrorMessage("Le compte a bien été créé, mais la liste des utilisateurs n'a pas pu être actualisée.");
    }
  }

  async function handleActionPlanSettingsChange(editButtonEnabled: boolean) {
    const previous = actionPlanSettings;
    setActionPlanSettings({ editButtonEnabled });
    setIsSavingActionPlanSettings(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      setActionPlanSettings(await saveActionPlanAdminSettings(client, { editButtonEnabled }));
      setStatusMessage(editButtonEnabled
        ? 'Le bouton « Modifier la fiche » est affiché aux Administrateurs.'
        : 'Le bouton « Modifier la fiche » est maintenant masqué.');
    } catch {
      setActionPlanSettings(previous);
      setErrorMessage("Impossible de modifier le réglage du Plan d'action.");
    } finally {
      setIsSavingActionPlanSettings(false);
    }
  }

  const collaborators = mapAdminCollaborators(people, users);
  const visibleUsers = filterAdminUsers(users, collaborators, population);

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <p className="module-family">Paramètres de SeaPilot</p>
        <h1>Administration</h1>
        <p>Gérez les utilisateurs, les accès et les outils de votre équipe.</p>
      </header>

      <nav className="admin-section-menu" aria-label="Sections de l’administration">
        {sections.map(({ key, label, icon: Icon }) => {
          const params = new URLSearchParams(searchParams);
          params.set('section', key);
          return (
            <Link key={key} to={{ search: `?${params.toString()}` }} aria-current={activeSection === key ? 'page' : undefined}>
              <Icon aria-hidden="true" size={21} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      {activeSection !== 'regulatory' && (
        <div className="admin-notices" aria-live="polite">
          {statusMessage ? <p className="admin-success">{statusMessage}</p> : null}
          {errorMessage ? <p className="form-error">{errorMessage}</p> : null}
        </div>
      )}

      {activeSection === 'crew' ? <AdminCrewPreferences client={client} /> : null}

      {isLoading && needsDirectoryData && activeSection !== 'documents' ? <div className="admin-state" role="status">Chargement des paramètres...</div> : null}

      {activeSection === 'users' && !isLoading && directoryReady ? (
        <>
          <section className="admin-panel admin-population" aria-label="Population des collaborateurs">
            <label htmlFor="admin-population">Collaborateurs affichés</label>
            <select id="admin-population" value={population} onChange={(event) => setPopulation(event.target.value as AdminPopulation)}>
              <option value="current">En poste</option>
              <option value="former">Anciens collaborateurs</option>
              <option value="all">Tous les collaborateurs</option>
            </select>
            <p className="admin-section-description">Ce filtre s’applique aux deux tableaux. Les comptes sans fiche RH restent accessibles dans la vue « En poste ».</p>
          </section>
          <AdminCollaboratorCoverage collaborators={collaborators} population={population} />
        </>
      ) : null}

      <section className="admin-panel admin-users" hidden={activeSection !== 'users' || isLoading || !directoryReady} aria-labelledby="admin-users-title">
        <div className="admin-header">
          <div>
            <h2 id="admin-users-title">Gestion des utilisateurs</h2>
            <p className="admin-section-description">Invitez vos collaborateurs et attribuez leurs rôles.</p>
          </div>
          <div className="admin-header-actions">
            <div className="admin-summary" aria-label="Nombre d'utilisateurs">
              <Users aria-hidden="true" size={18} />
              <strong>{visibleUsers.length}</strong>
            </div>
            <button className="admin-primary-button" onClick={() => setIsInviteDialogOpen(true)} type="button">
              <UserPlus aria-hidden="true" size={18} />
              Inviter un utilisateur
            </button>
          </div>
        </div>

        {visibleUsers.length === 0 ? (
          <div className="admin-state">Aucun compte utilisateur dans cette catégorie.</div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table" aria-label="Comptes SeaPilot">
              <thead>
                <tr>
                  <th scope="col">Utilisateur</th>
                  {ROLE_KEYS.map((role) => (
                    <th key={role} scope="col">
                      {ROLE_LABELS[role]}
                    </th>
                  ))}
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">
                      <span className="admin-user-name">{user.displayName}</span>
                      <span className="admin-user-email">{user.email}</span>
                      {adminUserEmploymentStatus(user, collaborators) === 'former' ? <span className="admin-warning-chip">Ancien collaborateur</span> : null}
                    </th>
                    {ROLE_KEYS.map((role) => {
                      const operationKey = `${user.id}:${role}`;
                      const isSaving = savingRoleKey === operationKey;

                      return (
                        <td key={role}>
                          <label className="role-toggle">
                            <input
                              aria-label={`${ROLE_LABELS[role]} pour ${user.email}`}
                              checked={user.roles.includes(role)}
                              disabled={savingRoleKey !== null || savingUserActionKey !== null}
                              onChange={(event) => void handleRoleChange(user.id, role, event.target.checked)}
                              type="checkbox"
                            />
                            <span aria-hidden="true">
                              <ShieldCheck size={16} />
                            </span>
                            {isSaving ? <em>...</em> : null}
                          </label>
                        </td>
                      );
                    })}
                    <td>
                      <div className="admin-user-actions">
                        <button
                          aria-label={`Renvoyer le lien à ${user.email}`}
                          className="admin-user-action-button"
                          disabled={savingUserActionKey !== null}
                          onClick={() => void handleResendAccess(user)}
                          type="button"
                        >
                          <MailPlus aria-hidden="true" size={15} />
                          {savingUserActionKey === `${user.id}:resend` ? 'Envoi…' : 'Renvoyer'}
                        </button>
                        <button
                          aria-label={`Supprimer ${user.email}`}
                          className="admin-user-action-button is-danger"
                          disabled={savingUserActionKey !== null}
                          onClick={() => void handleDeleteUser(user)}
                          type="button"
                        >
                          <Trash2 aria-hidden="true" size={15} />
                          {savingUserActionKey === `${user.id}:delete` ? 'Suppression…' : 'Supprimer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-panel admin-navigation-access" hidden={activeSection !== 'access' || isLoading} aria-label="Accès de navigation par rôle">
        <div className="admin-header admin-section-header">
          <div>
            <p className="module-family">Navigation</p>
            <h2>Accès aux menus par rôle</h2>
            <p className="admin-section-description">
              Choisissez les menus visibles pour chaque rôle. Ces règles s’appliquent aussi à l’accès direct aux modules.
            </p>
          </div>
          <div className="admin-summary" aria-label="Modules configurables">
            <PanelLeft aria-hidden="true" size={18} />
            <strong>{permissionModules.length}</strong>
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table navigation-access-table">
            <thead>
              <tr>
                <th scope="col">Menu</th>
                {ROLE_KEYS.map((role) => (
                  <th key={role} scope="col">
                    {ROLE_LABELS[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {permissionModules.map((module) => (
                <tr key={module.key}>
                  <th scope="row">
                    <span className="admin-user-name">{module.key === 'certificates' ? 'Certificats flotte · Documents' : module.label}</span>
                    <span className="admin-user-email">{module.family}</span>
                  </th>
                  {ROLE_KEYS.map((role) => {
                    const operationKey = `${role}:${module.key}`;
                    const permission = navigationPermissions.find(
                      (candidate) => candidate.roleKey === role && candidate.moduleKey === module.key,
                    );
                    const roleRestricted = (module.key === 'admin' && role !== 'admin')
                      || (['disciplinary', 'organigramme'].includes(module.key) && !['admin', 'direction'].includes(role))
                      || (module.key === 'medicalLogbook' && !['admin', 'capitaine'].includes(role));

                    return (
                      <td key={role}>
                        <label className="role-toggle">
                          <input
                            aria-label={`${module.label} visible pour ${ROLE_LABELS[role]}`}
                            checked={roleRestricted ? false : permission?.isVisible || false}
                            disabled={savingNavigationKey !== null || roleRestricted}
                            onChange={(event) =>
                              void handleNavigationPermissionChange(role, module.key, event.target.checked)
                            }
                            type="checkbox"
                          />
                          <span aria-hidden="true">
                            <ShieldCheck size={16} />
                          </span>
                          {savingNavigationKey === operationKey ? <em>...</em> : null}
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {activeSection === 'documents' ? <AdminGoogleDriveSetup client={client} previewMode={previewMode} /> : null}
      {activeSection === 'regulatory' ? (
        <AdminRegulatoryLinks key={regulatoryCategories.join()} client={client} previewMode={previewMode} categories={regulatoryCategories} />
      ) : null}
      {activeSection === 'planning' ? (
        <>
          {context?.roles.includes('admin') && <AdminPlanningHolidaySettings client={client} previewMode={previewMode} />}
          <AdminWorkingTimeEditSettings client={client} />
          <AdminFleetOrder client={client} />
        </>
      ) : null}
      {activeSection === 'branding' ? <AdminApplicationLogo client={client} previewMode={previewMode} /> : null}

      <section className="admin-panel admin-action-plan-settings" hidden={activeSection !== 'action-plan' || isLoading} aria-label="Réglages du Plan d'action">
        <div className="admin-header admin-section-header">
          <div>
            <p className="module-family">Plan d&apos;action</p>
            <h2>Réglages des fiches</h2>
            <p className="admin-section-description">
              Activez ou masquez le bouton de correction factuelle sans modifier le workflow ni les droits côté serveur.
            </p>
          </div>
          <div className="admin-summary" aria-hidden="true"><ClipboardCheck size={18} /></div>
        </div>
        <label className="admin-setting-card">
          <span><strong>Afficher « Modifier la fiche »</strong><small>Le bouton est réservé aux profils Administrateur et Direction.</small></span>
          <input
            aria-label="Afficher Modifier la fiche"
            checked={actionPlanSettings.editButtonEnabled}
            disabled={isSavingActionPlanSettings}
            onChange={(event) => void handleActionPlanSettingsChange(event.target.checked)}
            type="checkbox"
          />
          <i aria-hidden="true" />
        </label>
      </section>

      <section className="admin-panel admin-import-monitor" hidden={activeSection !== 'imports' || isLoading} aria-label="Suivi import SharePoint">
        <div className="admin-header admin-section-header">
          <div>
            <p className="module-family">Migration</p>
            <h2>Suivi import SharePoint</h2>
          </div>
          <div className="admin-summary" aria-label="Sources SharePoint">
            <Database aria-hidden="true" size={18} />
            <strong>{importSources.length}</strong>
          </div>
        </div>

        {importSources.length === 0 ? (
          <div className="admin-state">Aucune source SharePoint referencee.</div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Module</th>
                  <th scope="col">Type</th>
                  <th scope="col">Table cible</th>
                  <th scope="col">Priorite</th>
                  <th scope="col">Statut</th>
                </tr>
              </thead>
              <tbody>
                {importSources.map((source) => (
                  <tr key={source.key}>
                    <th scope="row">
                      <span className="admin-user-name">{source.title}</span>
                      <span className="admin-user-email">{source.key}</span>
                    </th>
                    <td>{source.moduleKey}</td>
                    <td>{source.sourceType}</td>
                    <td>{source.targetTable || '-'}</td>
                    <td>{`Priorite ${source.importPriority}`}</td>
                    <td>
                      <span className={source.confirmed ? 'admin-success-chip' : 'admin-warning-chip'}>
                        {source.confirmed ? 'Confirmee' : 'A confirmer'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isInviteDialogOpen ? (
        <InviteUserDialog
          client={client}
          onClose={() => setIsInviteDialogOpen(false)}
          onInvited={handleUserInvited}
        />
      ) : null}
    </section>
  );
}
