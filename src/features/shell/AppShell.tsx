import { SeaPilotLogo } from '../../components/SeaPilotLogo';
import { preloadBeta } from '../home/vessels/loadBeta';
import { UserAvatar } from '../../components/UserAvatar';
import { PersonalPlanningCalendar } from '../planning/PersonalPlanningCalendar';
import { useMenuPreference } from './useMenuPreference';
import { useNotificationSource } from './useNotificationSource';
import './notificationStatus.css';
import { MailShortcutHeader } from './MailShortcutHeader';
import { useGmailUnreadCount } from '../mailbox/useGmailUnreadCount';
import { fetchDisciplinaryNotifications, markDisciplinaryNotificationRead, DISCIPLINARY_NOTIFICATIONS_CHANGED, type DisciplinaryNotification } from '../disciplinary/disciplinaryWorkflow';
import { fetchPharmacyNotifications } from '../pharmacy/pharmacyQueries';
import { formatPharmacyDate, pharmacyNotificationHref, type PharmacyNotification } from '../pharmacy/pharmacyModel';
import { usePharmacyAlertPolling, type PharmacyAlertPolling } from '../pharmacy/usePharmacyAlertPolling';
import { PharmacyIcon } from '../pharmacy/PharmacyIcon';
import { LiftingOperationsIcon } from '../lifting/LiftingIcons';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Anchor,
  BarChart3,
  Bell,
  BookOpenCheck,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  ClipboardCheck,
  FileCheck2,
  FileText,
  FlaskConical,
  FolderKanban,
  Gauge,
  Home,
  HeartPulse,
  LayoutDashboard,
  Link2,
  LifeBuoy,
  List,
  ListTree,
  LogOut,
  PanelLeftClose,
  Mail,
  Map,
  Menu,
  Network,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  ReceiptText,
  Scale,
  Ship,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { ReleaseNotes } from '../releaseNotes/ReleaseNotes';
import { LIFTING_SECTIONS } from '../lifting/liftingSections';
import './liftingNavigationLinks.css';
import './regulatoryNavigation.css';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../auth/AuthProvider';
import { loadPortrait } from '../humanResources/portraitMedia';
import {
  fetchHrDocumentExpiryNotifications,
  formatHrDocumentExpiryDate,
  getHrDocumentExpiryWindow,
  type HrDocumentExpiryNotification,
} from '../humanResources/hrDocumentNotifications';
import { APP_MODULES, TOWING_PLAN_ROUTE, fleetWorkspaceNavigation, type AppModule, type ModuleKey } from '../permissions/moduleAccess';
import { isSeaPilotLocalPreview } from '../preview/previewMode';
import { fetchVisibleModulesForRoles, getDefaultVisibleModules } from '../permissions/navigationPermissions';
import { ROLE_KEYS, ROLE_LABELS, type RoleKey } from '../permissions/roles';
import { fetchCurrentPersonSummary, fetchCurrentUserRoles, type CurrentPersonSummary } from '../profiles/profileQueries';
import { fetchUnsignedServiceNoteNotifications, formatServiceNoteDate, type ServiceNoteNotification } from '../serviceNotes/serviceNoteQueries';
import { fetchAnnualReviewNotifications, type AnnualReviewNotification } from '../annualReviews/annualReviewQueries';
import { fetchPlanningLeaveNotifications, markPlanningLeaveNotificationRead, PLANNING_NOTIFICATIONS_CHANGED, type PlanningLeaveNotification } from '../planning/planningLeaveNotifications';
import {
  fetchActionPlanNotifications,
  markActionPlanNotificationRead,
  type ActionPlanNotification,
} from '../actionPlan/actionPlanQueries';

interface AppShellProps {
  rolesOverride?: RoleKey[];
  client?: SupabaseClient;
  previewMode?: boolean;
}

export interface AppShellOutletContext {
  userId?: string;
  visibleModules?: AppModule[];
  roles: RoleKey[];
  client: SupabaseClient;
  previewMode: boolean;
  currentPerson: CurrentPersonSummary | null;
  pharmacyAlerts?: PharmacyAlertPolling<PharmacyNotification[]>;
  setLiftingNavigationBlocked?: (blocked: boolean) => void;
  liftingVesselId?: number;
  setLiftingVesselId?: (id: number) => void;
}

type SidebarFamily = Exclude<AppModule['family'], 'Administration'>;

const NAVIGATION_FAMILIES: SidebarFamily[] = [
  'Accueil',
  'QHSE',
  'Registres',
  'Audits',
  'Opérations',
  'Achats',
  'Facturation',
  'Planning',
  'Ressources Humaines',
  'Maintenance',
  'Bibliothèque Réglementaire',
];

const FAMILY_ICONS: Record<SidebarFamily, LucideIcon> = {
  Accueil: Home,
  QHSE: ShieldCheck,
  Registres: BookOpenCheck,
  Audits: ClipboardCheck,
  Opérations: Gauge,
  Achats: ShoppingCart,
  Facturation: ReceiptText,
  Planning: CalendarDays,
  'Ressources Humaines': Users,
  Maintenance: Wrench,
  'Bibliothèque Réglementaire': BookOpen,
};

const FAMILY_THEME_KEYS: Record<SidebarFamily, string> = {
  Accueil: 'home',
  QHSE: 'qhse',
  Registres: 'registers',
  Audits: 'audits',
  Opérations: 'operations',
  Achats: 'purchasing',
  Facturation: 'billing',
  Planning: 'planning',
  'Ressources Humaines': 'human-resources',
  Maintenance: 'maintenance',
  'Bibliothèque Réglementaire': 'regulatory',
};

const MENU_MODES = [
  { mode: 'expanded', label: 'Tout déplier', Icon: ListTree },
  { mode: 'sections', label: 'Rubriques seules', Icon: List },
  { mode: 'icons', label: 'Icônes seules sur ordinateur', Icon: PanelLeftClose },
] as const;

const MODULE_ICONS: Record<ModuleKey, LucideIcon> = {
  home: LayoutDashboard,
  kpi: BarChart3,
  qhse: ShieldCheck,
  qhsePolicy: ShieldCheck,
  workPermits: ClipboardCheck,
  chemicals: FlaskConical,
  emergencyExercises: BookOpenCheck,
  lsa: LifeBuoy,
  medicalLogbook: HeartPulse,
  pharmacy: PharmacyIcon,
  certificates: FileCheck2,
  procedures: FileText,
  serviceNotes: Mail,
  actionPlan: ClipboardCheck,
  ovid: FileCheck2,
  ecmid: FileCheck2,
  externalIsmAudits: ShieldCheck,
  internalAudits: ClipboardCheck,
  clientAudits: FileCheck2,
  dpr: Gauge,
  seaOperations: Map,
  portCalls: Anchor,
  purchaseRequests: ShoppingCart,
  expenseNotes: ReceiptText,
  serviceProviders: Store,
  billingElements: ReceiptText,
  planning: CalendarDays,
  fleet: Ship,
  humanResources: Users,
  organigramme: Network,
  annualReviews: ClipboardCheck,
  disciplinary: ShieldCheck,
  workingTime: Clock3,
  projects: FolderKanban,
  marad: Wrench,
  technicalDocuments: BookOpenCheck,
  lifting: LiftingOperationsIcon,
  regulatoryLibrary: BookOpen,
  regulatorySafety: ShieldCheck,
  regulatoryTransport: Scale,
  admin: Settings,
  usefulLinks: Link2,
};

function getRequestedModule(pathname: string) {
  const normalizedPathname = pathname.replace(/\/+$/, '');
  const [, section, moduleKey] = normalizedPathname.split('/');

  if (!section && !moduleKey) {
    return APP_MODULES.find((module) => module.key === 'home');
  }

  if (section !== 'modules' || !moduleKey) {
    return undefined;
  }

  const key = moduleKey.toLowerCase();
  return APP_MODULES.find((module) => module.key.toLowerCase() === (key === 'fleet' ? 'certificates' : key));
}

function getInitials(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return 'SP';
  }

  return words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('');
}

export function AppShell({ rolesOverride, client = supabase, previewMode = false }: AppShellProps) {
  const mobileNavigationId = useId();
  const mobileNavigationTrigger = useRef<HTMLButtonElement>(null);
  const mobileNavigationClose = useRef<HTMLButtonElement>(null);
  const { session, signOut } = useAuth();
  const location = useLocation();
  const sessionUserId = session?.user.id;
  const gmailCounter = useGmailUnreadCount(sessionUserId, session?.user.email, !previewMode);
  const [roles, setRoles] = useState<RoleKey[]>(rolesOverride || []);
  const [rolesUserId, setRolesUserId] = useState<string>();
  const [visibleModules, setVisibleModules] = useState<AppModule[]>(
    rolesOverride ? getDefaultVisibleModules(rolesOverride) : [],
  );
  const [isLoadingRoles, setIsLoadingRoles] = useState(!rolesOverride);
  const [hasRoleLoadError, setHasRoleLoadError] = useState(false);
  const [personRead, setPersonRead] = useState<{ client: SupabaseClient; userId?: string; person: CurrentPersonSummary | null; failed: boolean }>();
  const [personRevision, setPersonRevision] = useState(0);
  const activePerson = personRead?.client === client && personRead.userId === sessionUserId ? personRead : undefined;
  const currentPerson = activePerson?.person ?? null;
  const [personPhotoSource, setPersonPhotoSource] = useState<{ path: string; userId: string | undefined } | null>(null);
  const [personPhoto, setPersonPhoto] = useState<{ path: string; userId: string | undefined; url: string } | null>(null);
  const personPhotoPath = personPhotoSource?.userId === sessionUserId ? personPhotoSource?.path : undefined;
  const isLoadingPerson = (previewMode || (!rolesOverride && Boolean(sessionUserId))) && !activePerson;
  const menu = useMenuPreference(client, session?.user, previewMode, NAVIGATION_FAMILIES);
  const userMenu = useRef<HTMLDivElement>(null);
  const userMenuTrigger = useRef<HTMLButtonElement>(null);
  const [isLiftingNavigationBlocked, setLiftingNavigationBlocked] = useState(false);
  const [liftingVesselId, setLiftingVesselId] = useState(0);
  const [isMobileNavigationOpen, setIsMobileNavigationOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isPersonalCalendarOpen, setIsPersonalCalendarOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const signOutPending = useRef(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const isSidebarCollapsed = menu.compact && !isMobileNavigationOpen;

  useEffect(() => {
    setRolesUserId(undefined);
    if (rolesOverride) {
      setRoles(rolesOverride);
      setVisibleModules(getDefaultVisibleModules(rolesOverride));
      setIsLoadingRoles(false);
      setHasRoleLoadError(false);
      return;
    }

    if (!sessionUserId) {
      setRoles([]);
      setVisibleModules([]);
      setIsLoadingRoles(true);
      setHasRoleLoadError(false);
      return;
    }

    let isMounted = true;

    setRoles([]);
    setVisibleModules([]);
    setIsLoadingRoles(true);
    setHasRoleLoadError(false);

    fetchCurrentUserRoles(client)
      .then(async (loadedRoles) => {
        const loadedVisibleModules = await fetchVisibleModulesForRoles(client, loadedRoles);

        if (isMounted) {
          setRolesUserId(sessionUserId);
          setRoles(loadedRoles);
          setVisibleModules(loadedVisibleModules);
          setHasRoleLoadError(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setRoles([]);
          setVisibleModules([]);
          setHasRoleLoadError(true);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoadingRoles(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [client, rolesOverride, sessionUserId]);

  useEffect(() => {
    if ((rolesOverride && !previewMode) || (!sessionUserId && !previewMode)) {
      setPersonRead(undefined);
      setPersonPhotoSource(null);
      return;
    }
    let isMounted = true;
    fetchCurrentPersonSummary(client)
      .then((person) => {
        if (isMounted) {
          setPersonRead({ client, userId: sessionUserId, person, failed: false });
          setPersonPhotoSource(person?.photoStoragePath ? { path: person.photoStoragePath, userId: sessionUserId } : null);
        }
      })
      .catch(() => { if (isMounted) { setPersonRead({ client, userId: sessionUserId, person: null, failed: true }); setPersonPhotoSource(null); } });
    return () => { isMounted = false; };
  }, [client, previewMode, rolesOverride, sessionUserId, personRevision]);

  useEffect(() => {
    setPersonPhoto(null);
    if (!personPhotoPath) return;

    let isMounted = true;
    void loadPortrait(client, personPhotoPath)
      .then((url) => { if (isMounted) setPersonPhoto({ path: personPhotoPath, userId: sessionUserId, url }); })
      .catch(() => { /* The identity and account menu remain available without a portrait. */ });

    return () => { isMounted = false; };
  }, [client, personPhotoPath, sessionUserId]);

  useEffect(() => {
    setIsMobileNavigationOpen(false);
    setIsUserMenuOpen(false);
    setIsNotificationsOpen(false);
  }, [location.key, location.pathname, sessionUserId]);

  useEffect(() => {
    if (!isUserMenuOpen) return;
    userMenu.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]')?.focus();
    function closeOutside(event: Event) {
      if (event.target instanceof Node && !userMenu.current?.contains(event.target)) setIsUserMenuOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [isUserMenuOpen]);

  useEffect(() => {
    if (!isMobileNavigationOpen) return;
    const frame = window.requestAnimationFrame(() => mobileNavigationClose.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [isMobileNavigationOpen]);

  const notificationScope = !previewMode && sessionUserId && (rolesOverride || rolesUserId === sessionUserId)
    ? JSON.stringify([sessionUserId, roles, visibleModules.map(module => module.key)]) : undefined;
  const canReceiveDisciplinary = roles.some((r) => r === 'admin' || r === 'direction') && visibleModules.some((m) => m.key === 'disciplinary');
  const personalScope = currentPerson?.id ? notificationScope : undefined;
  const demo = useMemo(() => previewMode ? {
    notes: [{ noteId: 9001, chronologyCode: 'NS 08-26', subject: 'Consignes de sécurité avant appareillage', publishedAt: new Date().toISOString() }],
    documents: [{ documentId: 9401, title: 'Visite médicale d’aptitude', expiresOn: getHrDocumentExpiryWindow().endsOn, daysUntilExpiry: 40 }],
    actions: [{ id: 9899, actionItemId: 9861, type: 'action_closure_requested' as const, title: 'Clôture à contre-valider',
      body: 'Luc MARTIN demande la clôture de la fiche « Contrôler la protection du poste de manœuvre ».', createdAt: new Date().toISOString() }],
    leave: [
      { id: 99001, absenceId: 99001, title: 'Congés acceptés', body: 'Votre demande de congés du 14/09/2026 au 18/09/2026 a été acceptée.', createdAt: new Date().toISOString() },
      { id: 99002, absenceId: 99002, title: 'Congés refusés', body: 'Votre demande de congés du 21/09/2026 au 25/09/2026 a été refusée. Commentaire : effectif insuffisant sur cette période.', createdAt: new Date().toISOString() },
    ],
  } : undefined, [previewMode]);
  const notes = useNotificationSource<ServiceNoteNotification>(client, notificationScope, 'Notes de service', 'service-notes:changed',
    fetchUnsignedServiceNoteNotifications, { preview: demo?.notes });
  const documents = useNotificationSource<HrDocumentExpiryNotification>(client, personalScope, 'Documents RH', 'hr-documents:changed',
    fetchHrDocumentExpiryNotifications, { personId: currentPerson?.id, preview: demo?.documents });
  const reviews = useNotificationSource<AnnualReviewNotification>(client, personalScope, 'Entretiens', 'annual-reviews:changed',
    fetchAnnualReviewNotifications, { personId: currentPerson?.id });
  const actions = useNotificationSource<ActionPlanNotification>(client, notificationScope, 'Plan d’action', 'action-plan:changed',
    fetchActionPlanNotifications, { preview: demo?.actions });
  const leave = useNotificationSource<PlanningLeaveNotification>(client, notificationScope, 'Demandes de congés', PLANNING_NOTIFICATIONS_CHANGED,
    fetchPlanningLeaveNotifications, { poll: true, preview: demo?.leave });
  const disciplinary = useNotificationSource<DisciplinaryNotification>(client, canReceiveDisciplinary ? notificationScope : undefined,
    'Sanctions disciplinaires', DISCIPLINARY_NOTIFICATIONS_CHANGED, fetchDisciplinaryNotifications, { poll: true });
  const serviceNoteNotifications = notes.items, hrDocumentNotifications = documents.items, annualReviewNotifications = reviews.items;
  const actionPlanNotifications = actions.items, leaveNotifications = leave.items, disciplinaryNotifications = disciplinary.items;

  function openDisciplinaryNotification(notification: DisciplinaryNotification) {
    setIsNotificationsOpen(false);
    void markDisciplinaryNotificationRead(client, notification.id)
      .then(() => disciplinary.dismiss(item => item.id === notification.id)).catch(() => undefined);
  }

  const canReceivePharmacy = visibleModules.some((module) => module.key === 'pharmacy');
  const pharmacyScope = canReceivePharmacy ? notificationScope : undefined;
  const pharmacyAlerts = usePharmacyAlertPolling(client, pharmacyScope, fetchPharmacyNotifications);
  const notificationSources = [notes, documents, reviews, actions, leave, disciplinary, { ...pharmacyAlerts, label: 'Pharmacie' }];
  const failures = notificationSources.filter(source => source.error);
  const personUnavailable = !previewMode && activePerson?.failed;
  const incompleteNotifications = failures.length > 0 || personUnavailable;
  const loadingNotifications = notificationSources.some(source => source.loading) || !previewMode && !notificationScope;

  const betaPath = previewMode && isSeaPilotLocalPreview(window.location.hostname, location.search) ? '/seapilot-beta?preview=1' : '/seapilot-beta';
  const isSeaPilotBeta = useMatch('/seapilot-beta') !== null;
  const isTowingPlan = useMatch(TOWING_PLAN_ROUTE.path) !== null;
  const requestedModule = isTowingPlan
    ? APP_MODULES.find((module) => module.key === TOWING_PLAN_ROUTE.permission)
    : getRequestedModule(isSeaPilotBeta ? '/' : location.pathname);
  const liftingSection = requestedModule?.key === 'lifting' ? LIFTING_SECTIONS.find((section) => location.pathname.replace(/\/+$/, '').endsWith(`/${section.path}`)) : undefined;
  const isManualPage = location.pathname === '/manual' || location.pathname.startsWith('/manual/');
  const activeVisibleModules = useMemo(() => fleetWorkspaceNavigation(visibleModules), [visibleModules]);
  const adminModule = activeVisibleModules.find(module => module.key === 'admin' && module.navigationKind !== 'hidden');
  const canOpenRegulatoryLibrary = activeVisibleModules.some((module) => module.key === 'regulatoryLibrary');
  const canCreateQuotes = roles.some((role) => role === 'admin' || role === 'direction');
  const canOpenTowingPlan = !previewMode && !rolesOverride && Boolean(sessionUserId)
    && rolesUserId === sessionUserId && roles.includes('admin')
    && activeVisibleModules.some((module) => module.key === TOWING_PLAN_ROUTE.permission);
  const isQuoteRoute = useMatch('/modules/projects/devis') !== null;
  const isRequestedModuleDenied = isTowingPlan ? !canOpenTowingPlan : isQuoteRoute
    ? !canCreateQuotes || !activeVisibleModules.some((module) => module.key === 'projects')
    : Boolean(requestedModule && (
      !activeVisibleModules.some((module) => module.key === requestedModule.key)
      || (requestedModule.family === 'Bibliothèque Réglementaire' && !canOpenRegulatoryLibrary)
    ));
  const groupedModules = useMemo(
    () =>
      NAVIGATION_FAMILIES.map((family) => ({
        family,
        modules: activeVisibleModules.filter(
          (module) => module.family === family && module.navigationKind !== 'hidden' && module.key !== 'regulatoryLibrary',
        ),
      })).filter((group) => (
        group.family === 'Bibliothèque Réglementaire' ? canOpenRegulatoryLibrary : group.modules.length > 0
      )),
    [activeVisibleModules, canOpenRegulatoryLibrary],
  );
  const userMetadata = (session?.user.user_metadata || {}) as Record<string, unknown>;
  const personPhotoUrl = personPhoto?.path === personPhotoPath && personPhoto?.userId === sessionUserId ? personPhoto?.url : undefined;
  const userPhotoUrl = personPhotoUrl || [userMetadata.avatar_url, userMetadata.picture, userMetadata.photo_url].find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const userEmail = previewMode ? 'preview@bbtm.local' : session?.user.email || 'utilisateur@bbtm.fr';
  const sessionDisplayName = [userMetadata.full_name, userMetadata.display_name, userMetadata.name].find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const personDisplayName = currentPerson
    ? `${currentPerson.firstName} ${currentPerson.lastName}`.trim()
    : '';
  const userDisplayName = personDisplayName
    || (previewMode ? 'Préversion BBTM' : sessionDisplayName || userEmail.split('@')[0] || 'Utilisateur');
  const primaryRole = ROLE_KEYS.find((role) => roles.includes(role));
  const primaryRoleLabel = primaryRole ? ROLE_LABELS[primaryRole] : 'Utilisateur';
  const activePharmacyNotifications = pharmacyAlerts.data ?? [];
  const notificationCount = serviceNoteNotifications.length + hrDocumentNotifications.length + annualReviewNotifications.length + actionPlanNotifications.length + leaveNotifications.length + disciplinaryNotifications.length + activePharmacyNotifications.length;

  function openLeaveNotification(notification: PlanningLeaveNotification) {
    setIsNotificationsOpen(false);
    if (previewMode) {
      leave.dismiss(item => item.id === notification.id);
      return;
    }
    void markPlanningLeaveNotificationRead(client, notification.id)
      .then(() => leave.dismiss(item => item.id === notification.id))
      .catch(() => undefined);
  }

  function openActionPlanNotification(notification: ActionPlanNotification) {
    setIsNotificationsOpen(false);
    if (previewMode) actions.dismiss(item => item.id === notification.id);
    else void markActionPlanNotificationRead(client, notification.id)
      .then(() => actions.dismiss(item => item.id === notification.id)).catch(() => undefined);
  }

  async function handleSignOut() {
    if (signOutPending.current) return;
    signOutPending.current = true;
    setIsSigningOut(true);
    setSignOutError('');

    try {
      await signOut();
    } catch {
      setSignOutError('Déconnexion impossible. Vérifiez votre connexion puis réessayez.');
    } finally {
      signOutPending.current = false;
      setIsSigningOut(false);
    }
  }

  function handleUserMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setIsUserMenuOpen(false);
      userMenuTrigger.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    const index = items.findIndex((item) => item === document.activeElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  function closeMobileNavigation() {
    setIsMobileNavigationOpen(false);
    mobileNavigationTrigger.current?.focus({ preventScroll: true });
  }

  function handleMobileNavigationKey(event: KeyboardEvent<HTMLElement>) {
    const { currentTarget, defaultPrevented, key, shiftKey, target } = event;
    // Portals, including release notes, manage their own keyboard interactions.
    if (defaultPrevented || !(target instanceof HTMLElement) || !currentTarget.contains(target) ||
      !mobileNavigationClose.current?.getClientRects().length) return;
    if (key === 'Escape') {
      event.preventDefault();
      closeMobileNavigation();
    } else if (key === 'Tab') {
      const controls = Array.from(currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href]:not([aria-disabled="true"])',
      )).filter((control) => {
        const visibility = getComputedStyle(control).visibility;
        return control.tabIndex >= 0 && control.getClientRects().length > 0 && visibility !== 'hidden' && visibility !== 'collapse';
      });
      const first = controls[0];
      const last = controls.at(-1);
      if (shiftKey ? target === first : target === last) {
        event.preventDefault();
        (shiftKey ? last : first)?.focus();
      }
    }
  }

  if (isLoadingRoles || isLoadingPerson) {
    return <div className="auth-loading">Chargement des droits...</div>;
  }

  if (hasRoleLoadError) {
    return (
      <div className="auth-loading">
        <p>Impossible de charger vos droits d'acces.</p>
        <button disabled={isSigningOut} onClick={() => void handleSignOut()} type="button">
          <LogOut aria-hidden="true" size={16} />
          {isSigningOut ? 'Déconnexion en cours…' : 'Deconnexion'}
        </button>
        {signOutError ? <p className="form-error" role="alert">{signOutError}</p> : null}
      </div>
    );
  }

  if (activeVisibleModules.length === 0) {
    return <div className="auth-loading">Aucun module autorise pour ce compte.</div>;
  }

  return (
    <div className={`app-shell${isSidebarCollapsed ? ' sidebar-is-collapsed' : ''}`}>
      <button
        aria-label="Fermer la navigation"
        className={`sidebar-backdrop${isMobileNavigationOpen ? ' is-visible' : ''}`}
        onClick={closeMobileNavigation}
        tabIndex={-1}
        type="button"
      />
      <aside
        className={`sidebar${isMobileNavigationOpen ? ' is-mobile-open' : ''}`}
        id={mobileNavigationId}
        onKeyDown={isMobileNavigationOpen ? handleMobileNavigationKey : undefined}
      >
        <div className="brand-block">
          <SeaPilotLogo />
          <button
            aria-label="Fermer le menu"
            className="sidebar-mobile-close"
            onClick={closeMobileNavigation}
            ref={mobileNavigationClose}
            type="button"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>

        <nav aria-label="Navigation principale" className="sidebar-navigation">
          {groupedModules.map(({ family, modules }) => {
            const FamilyIcon = FAMILY_ICONS[family];
            const isExpanded = !isSidebarCollapsed && menu.open.has(family);
            const directModule =
              modules.length === 1 && modules[0]?.navigationKind === 'direct' ? modules[0] : undefined;
            const isRegulatoryFamily = family === 'Bibliothèque Réglementaire';
            const canOpenRegulatoryOverview = isRegulatoryFamily && canOpenRegulatoryLibrary;

            if (directModule) {
              return (
                <section
                  className="navigation-family navigation-direct-family"
                  data-family-theme={FAMILY_THEME_KEYS[family]}
                  key={family}
                >
                  <NavLink
                    aria-label={directModule.label}
                    className="navigation-direct-link"
                    end={directModule.key === 'home'}
                    title={directModule.label}
                    to={directModule.key === 'home' ? '/' : `/modules/${directModule.key}`}
                  >
                    <span className="navigation-icon-tile">
                      <FamilyIcon aria-hidden="true" size={20} />
                    </span>
                    <span className="navigation-link-label">{directModule.label}</span>
                    <ChevronRight aria-hidden="true" className="navigation-direct-chevron" size={17} />
                  </NavLink>
                  {directModule.key === 'home' && (
                    <NavLink aria-label="SeaPilot - beta" className="navigation-direct-link" title="SeaPilot - beta" to={betaPath}>
                      <span className="navigation-icon-tile"><Ship aria-hidden="true" size={20} /></span>
                      <span className="navigation-link-label">SeaPilot - beta</span>
                      <ChevronRight aria-hidden="true" className="navigation-direct-chevron" size={17} />
                    </NavLink>
                  )}
                </section>
              );
            }

            return (
              <section className={`navigation-family${isRegulatoryFamily ? ' navigation-regulatory-family' : ''}`} data-family-theme={FAMILY_THEME_KEYS[family]} key={family}>
                {canOpenRegulatoryOverview ? (
                  <div className="navigation-regulatory-header">
                    <NavLink aria-label={family} className="navigation-direct-link" end title={family} to="/modules/regulatoryLibrary">
                      <span className="navigation-icon-tile"><FamilyIcon aria-hidden="true" size={20} /></span>
                      <span className="navigation-link-label">{family}</span>
                    </NavLink>
                    {modules.length > 0 ? (
                      <button
                        aria-controls="regulatory-navigation-links"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Replier' : 'Déplier'} ${family}`}
                        className="navigation-regulatory-toggle"
                        onClick={() => menu.toggleFamily(family, isMobileNavigationOpen)}
                        title={`${isExpanded ? 'Replier' : 'Déplier'} ${family}`}
                        type="button"
                      >
                        {isExpanded ? <ChevronDown aria-hidden="true" size={15} /> : <ChevronRight aria-hidden="true" size={15} />}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <button
                    aria-expanded={isExpanded}
                    aria-label={family}
                    className="navigation-family-button"
                    onClick={() => menu.toggleFamily(family, isMobileNavigationOpen)}
                    title={family}
                    type="button"
                  >
                    <span className="navigation-icon-tile">
                      <FamilyIcon aria-hidden="true" size={20} />
                    </span>
                    <span className="navigation-label">{family}</span>
                    {isExpanded ? (
                      <ChevronDown aria-hidden="true" className="navigation-chevron" size={15} />
                    ) : (
                      <ChevronRight aria-hidden="true" className="navigation-chevron" size={15} />
                    )}
                  </button>
                )}
                {isExpanded ? (
                  <div className="navigation-family-links" id={isRegulatoryFamily ? 'regulatory-navigation-links' : undefined}>
                    {modules.map((module) => {
                      const ModuleIcon = MODULE_ICONS[module.key];
                      if (module.key === 'lifting') return LIFTING_SECTIONS.map((section) => (
                        <NavLink className="lifting-navigation-link" aria-label={section.title} aria-disabled={isLiftingNavigationBlocked || undefined} onClick={(event) => { if (isLiftingNavigationBlocked) event.preventDefault(); }} key={section.key} title={isLiftingNavigationBlocked ? 'Terminez l’opération et enregistrez vos modifications avant de changer de rubrique.' : section.title} to={`/modules/lifting/${section.path}`}>
                          <span aria-hidden="true" className={`navigation-equipment-icon navigation-equipment-icon--${section.key}`} />
                          <span className="navigation-link-label">{section.title}</span>
                        </NavLink>
                      ));

                      const moduleLink = (
                        <NavLink
                          aria-label={module.label}
                          end={module.key === 'projects'}
                          key={module.key}
                          title={module.label}
                          to={module.key === 'home' ? '/' : `/modules/${module.key}`}
                        >
                          <ModuleIcon aria-hidden="true" size={16} />
                          <span className="navigation-link-label">{module.label}</span>
                        </NavLink>
                      );
                      if (module.key === 'home') return [
                        moduleLink,
                        <NavLink key="seapilot-beta" aria-label="SeaPilot - beta" title="SeaPilot - beta" to={betaPath}
                          onPointerEnter={preloadBeta} onFocus={preloadBeta} onTouchStart={preloadBeta}>
                          <Ship aria-hidden="true" size={16} />
                          <span className="navigation-link-label">SeaPilot - beta</span>
                        </NavLink>,
                      ];
                      if (module.key === TOWING_PLAN_ROUTE.permission && canOpenTowingPlan) return [
                        moduleLink,
                        <NavLink key="towing-plan" end aria-label={TOWING_PLAN_ROUTE.label} title={TOWING_PLAN_ROUTE.label}
                          to={TOWING_PLAN_ROUTE.path}>
                          <Ship aria-hidden="true" size={16} />
                          <span className="navigation-link-label">{TOWING_PLAN_ROUTE.label}</span>
                        </NavLink>,
                      ];
                      if (module.key !== 'projects' || !canCreateQuotes) return moduleLink;

                      return [
                        moduleLink,
                        <NavLink aria-label="Devis" end key="project-quote" title="Devis" to="/modules/projects/devis">
                          <FileText aria-hidden="true" size={16} />
                          <span className="navigation-link-label">Devis</span>
                        </NavLink>,
                      ];
                    })}
                  </div>
                ) : null}
              </section>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <ReleaseNotes key={`${previewMode ? 'preview' : sessionUserId}-${roles.join(',')}`} client={client} userId={sessionUserId} previewMode={previewMode} roles={roles} />
          <button
            aria-label={isSidebarCollapsed ? 'Agrandir le menu' : 'Réduire le menu'}
            className="sidebar-collapse-button"
            onClick={menu.toggleCompact}
            type="button"
          >
            {isSidebarCollapsed ? (
              <ChevronRight aria-hidden="true" size={17} />
            ) : (
              <ChevronLeft aria-hidden="true" size={17} />
            )}
            <span>{isSidebarCollapsed ? 'Agrandir' : 'Réduire'}</span>
          </button>
        </div>
      </aside>

      <div className="content-shell">
        <header className="topbar">
          <div className="topbar-context">
            <button
              aria-controls={mobileNavigationId}
              aria-expanded={isMobileNavigationOpen}
              aria-label="Ouvrir la navigation"
              className="topbar-menu-button"
              onClick={() => setIsMobileNavigationOpen(true)}
              ref={mobileNavigationTrigger}
              type="button"
            >
              <Menu aria-hidden="true" size={20} />
            </button>
            <span>{isManualPage ? 'Aide' : requestedModule?.family || 'BBTM'}</span>
            <ChevronRight aria-hidden="true" size={16} />
            <strong>{isSeaPilotBeta ? 'SeaPilot - beta' : isManualPage ? 'Manuel d’utilisation' : isTowingPlan ? TOWING_PLAN_ROUTE.label : liftingSection?.title || requestedModule?.label || 'Accueil'}</strong>
            {previewMode ? <span className="preview-mode-badge">Préversion · données de démonstration</span> : null}
          </div>

          <div className="topbar-actions">
            <div className="topbar-notifications">
              <button aria-expanded={isNotificationsOpen} aria-description={incompleteNotifications ? 'Notifications incomplètes' : undefined} aria-label={`Notifications${notificationCount ? `, ${notificationCount} élément(s) à traiter` : ''}`} className="topbar-icon-button" onClick={() => { if (!isNotificationsOpen) { window.dispatchEvent(new Event(PLANNING_NOTIFICATIONS_CHANGED)); window.dispatchEvent(new Event(DISCIPLINARY_NOTIFICATIONS_CHANGED)); } setIsNotificationsOpen((open) => !open); setIsUserMenuOpen(false); }} type="button">
                <Bell aria-hidden="true" size={19} />
                {notificationCount ? <span className="topbar-notification-badge">{notificationCount > 9 ? '9+' : notificationCount}</span> : null}
                {incompleteNotifications && <span className="topbar-notification-warning" title="Notifications incomplètes" aria-hidden="true">!</span>}
              </button>
              {isNotificationsOpen ? <div className="topbar-notification-popover">
                <header><div><strong>Notifications</strong><span>{notificationCount} élément{notificationCount > 1 ? 's' : ''} à traiter</span></div><Bell aria-hidden="true" size={18} /></header>
                <div className="topbar-notification-list">
                  {incompleteNotifications && <div className="topbar-notification-status" role="status">
                    <strong>Notifications incomplètes</strong>
                    {personUnavailable && <span>Profil RH indisponible. Les alertes personnelles ne sont pas vérifiées.</span>}
                    {failures.map(source => <span key={source.label}>{source.label} · {source.updatedAt
                      ? 'dernière vérification le ' + new Date(source.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
                      : 'vérification indisponible'}</span>)}
                    <button className="sp-button sp-button--secondary" type="button" disabled={failures.some(source => source.loading)}
                      onClick={() => { failures.forEach(source => source.refresh()); if (personUnavailable) setPersonRevision(value => value + 1); }}>
                      Réessayer</button>
                  </div>}
                  {activePharmacyNotifications.length ? <section aria-label="Inventaire Pharmacie" className="topbar-notification-group">
                    <h4>Pharmacie</h4>
                    {activePharmacyNotifications.map((notification) => {
                      const days = notification.days_until_expiry;
                      const details = notification.kind === 'stock' ? 'Stock à renouveler'
                        : days === null ? ''
                        : days < 0 ? `Échéance dépassée de ${Math.abs(days)} jour(s)`
                        : days === 0 ? 'Échéance aujourd’hui' : `Échéance dans ${days} jours`;
                      return <Link key={notification.id} onClick={() => setIsNotificationsOpen(false)} to={pharmacyNotificationHref(notification)}>
                        <span><strong>{notification.vessel_name}</strong>{notification.expires_on ? <small>{formatPharmacyDate(notification.expires_on)}</small> : null}</span>
                        <p>{notification.title}</p><em>{details} <ChevronRight size={14} /></em>
                      </Link>;
                    })}
                  </section> : null}
                  {canReceiveDisciplinary && disciplinaryNotifications.length ? <section aria-label="Sanctions disciplinaires" className="topbar-notification-group"><h4>Sanctions disciplinaires</h4>{disciplinaryNotifications.map((notification) => <Link key={notification.id} onClick={() => openDisciplinaryNotification(notification)} to={`/modules/disciplinary?case=${notification.case_id}&tab=letter`}><span><strong>{notification.title}</strong><small>{formatServiceNoteDate(notification.created_at)}</small></span><em>Ouvrir le courrier <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {leaveNotifications.length ? <section aria-label="Demandes de congés" className="topbar-notification-group"><h4>Demandes de congés</h4>{leaveNotifications.map((notification) => <Link key={notification.id} onClick={() => openLeaveNotification(notification)} to="/modules/planning"><span><strong>{notification.title}</strong><small>{formatServiceNoteDate(notification.createdAt)}</small></span><p>{notification.body}</p><em>Voir le planning <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {serviceNoteNotifications.length ? <section aria-label="Notes de service" className="topbar-notification-group"><h4>Notes de service</h4>{serviceNoteNotifications.map((notification) => <Link key={notification.noteId} to={`/modules/serviceNotes?note=${notification.noteId}`}><span><strong>{notification.chronologyCode}</strong><small>{formatServiceNoteDate(notification.publishedAt)}</small></span><p>{notification.subject}</p><em>Lire et signer <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {hrDocumentNotifications.length ? <section aria-label="Documents RH et brevets" className="topbar-notification-group"><h4>RH / Brevets · échéance à 40 jours</h4>{hrDocumentNotifications.map((notification) => <Link key={notification.documentId} to="/modules/humanResources"><span><strong>Document personnel</strong><small>{formatHrDocumentExpiryDate(notification.expiresOn)}</small></span><p>{notification.title}</p><em>{notification.daysUntilExpiry === 0 ? 'Expire aujourd’hui' : notification.daysUntilExpiry === 1 ? 'Expire demain' : `Expire dans ${notification.daysUntilExpiry} jours`} <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {annualReviewNotifications.length ? <section aria-label="Entretiens professionnels et d’évaluation" className="topbar-notification-group"><h4>Entretien Professionnel et d’Evaluation</h4>{annualReviewNotifications.map((notification) => <Link key={`${notification.reviewId}-${notification.kind}`} to={`/annual-review/${notification.reviewId}`}><span><strong>{notification.title}</strong></span><p>{notification.detail}</p><em>{notification.kind === 'invitation' ? 'Répondre à l’invitation' : notification.kind === 'counter_proposal' ? 'Traiter le nouveau créneau' : 'Lire et signer'} <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {actionPlanNotifications.length ? <section aria-label="Plan d'action" className="topbar-notification-group"><h4>Plan d&apos;action</h4>{actionPlanNotifications.map((notification) => <Link key={notification.id} onClick={() => openActionPlanNotification(notification)} to={`/modules/actionPlan?action=${notification.actionItemId}`}><span><strong>{notification.title}</strong><small>{new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(notification.createdAt))}</small></span><p>{notification.body}</p><em>Ouvrir la fiche <ChevronRight size={14} /></em></Link>)}</section> : null}
                  {!notificationCount && !incompleteNotifications && <p className="topbar-notification-empty">{loadingNotifications
                    ? 'Vérification en cours…' : <><Check aria-hidden="true" size={18} /> Vous êtes à jour.</>}</p>}
                </div>
                <nav aria-label="Raccourcis notifications" className="topbar-notification-footer"><Link to="/modules/serviceNotes">Notes de service</Link>{activeVisibleModules.some((module) => module.key === 'actionPlan') ? <Link to="/modules/actionPlan">Plan d&apos;action</Link> : null}{activeVisibleModules.some((module) => module.key === 'annualReviews') ? <Link to="/modules/annualReviews">Entretiens</Link> : null}<Link to="/modules/humanResources">Mes documents RH</Link></nav>
              </div> : null}
            </div>
            <MailShortcutHeader
              email={previewMode ? undefined : session?.user.email}
              unreadCount={gmailCounter.unreadCount}
              onOpen={() => { setIsNotificationsOpen(false); setIsUserMenuOpen(false); }}
            />
            <Link
              aria-label="Manuel d’utilisation"
              aria-current={isManualPage ? 'page' : undefined}
              className="topbar-icon-button topbar-shortcut-link"
              onClick={() => { setIsNotificationsOpen(false); setIsUserMenuOpen(false); }}
              title="Manuel d’utilisation"
              to="/manual"
            >
              <CircleHelp aria-hidden="true" size={19} />
            </Link>
            {adminModule && (
              <NavLink
                aria-label={adminModule.label}
                className="topbar-icon-button topbar-shortcut-link topbar-admin-link"
                onClick={() => { setIsNotificationsOpen(false); setIsUserMenuOpen(false); }}
                title={adminModule.label}
                to={`/modules/${adminModule.key}`}
              >
                <Settings aria-hidden="true" size={20} />
              </NavLink>
            )}
            <div className="user-menu" ref={userMenu}>
              <button
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
                aria-label={`${userDisplayName} ${primaryRoleLabel}`}
                className="user-menu-trigger"
                ref={userMenuTrigger}
                onClick={() => { setIsNotificationsOpen(false); setIsUserMenuOpen((isOpen) => !isOpen); }}
                type="button"
              >
                <UserAvatar initials={getInitials(userDisplayName)} photoUrl={userPhotoUrl} />
                <span className="user-identity">
                  <strong>{userDisplayName}</strong>
                  <small>{primaryRoleLabel}</small>
                </span>
                <ChevronDown aria-hidden="true" size={15} />
              </button>
              {isUserMenuOpen ? (
                <div className="user-menu-popover" role="menu" aria-label="Mon compte" onKeyDown={handleUserMenuKey}>
                  <span>{userEmail}</span>
                  <div className="user-menu-preference" role="group" aria-label="Menu par défaut" aria-busy={menu.saving}>
                    <strong>Menu par défaut</strong>
                    {MENU_MODES.map(({ mode, label, Icon }) => (
                      <button key={mode} type="button" role="menuitemradio" aria-checked={menu.mode === mode}
                        aria-disabled={menu.saving || undefined} onClick={() => void menu.choose(mode)}>
                        <Icon aria-hidden="true" size={17} />
                        {label}
                        {menu.mode === mode && <Check className="user-menu-check" aria-hidden="true" size={17} />}
                      </button>
                    ))}
                    {menu.saving && <small role="status">Enregistrement…</small>}
                    {menu.error && <small role="alert">{menu.error}</small>}
                  </div>
                  <button className="personal-calendar-menu-button" onClick={() => { setIsPersonalCalendarOpen(true); setIsUserMenuOpen(false); }} role="menuitem" type="button">
                    <CalendarDays aria-hidden="true" size={16} />
                    Ajouter mon planning (.ics)
                  </button>
                  {previewMode ? (
                    <span className="preview-mode-menu-note">Aucune donnée de production n’est utilisée.</span>
                  ) : (
                    <>
                      {gmailCounter.available ? <>
                        <button disabled={!gmailCounter.canActivate} onClick={gmailCounter.action} role="menuitem" type="button">
                          <Mail aria-hidden="true" size={16} />
                          {gmailCounter.actionLabel}
                        </button>
                        <p className="gmail-counter-status" role="status">{gmailCounter.message}</p>
                      </> : null}
                      <button disabled={isSigningOut} onClick={() => void handleSignOut()} role="menuitem" type="button">
                        <LogOut aria-hidden="true" size={16} />
                        {isSigningOut ? 'Déconnexion en cours…' : 'Deconnexion'}
                      </button>
                      {signOutError ? <p className="form-error" role="alert">{signOutError}</p> : null}
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <PersonalPlanningCalendar client={client} isOpen={isPersonalCalendarOpen} key={sessionUserId || 'preview'} onClose={() => setIsPersonalCalendarOpen(false)} previewMode={previewMode} />
        <main className="content-area">
          {isRequestedModuleDenied ? (
            <div className="auth-loading">Acces refuse pour ce module.</div>
          ) : (
            <Outlet context={{ userId: session?.user.id, roles, client, previewMode, currentPerson, pharmacyAlerts, visibleModules, setLiftingNavigationBlocked, liftingVesselId, setLiftingVesselId } satisfies AppShellOutletContext} />
          )}
        </main>
      </div>
    </div>
  );
}
