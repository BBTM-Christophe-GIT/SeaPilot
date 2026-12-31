import { lazy, Suspense, useEffect } from 'react';
import { loadBeta, preloadBeta } from './features/home/vessels/loadBeta';
import { matchPath, Navigate, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { LoginPage } from './features/auth/LoginPage';
import { PasswordUpdatePage } from './features/auth/PasswordUpdatePage';
import { RequireAuth } from './features/auth/RequireAuth';
import { APP_MODULES, TOWING_PLAN_ROUTE } from './features/permissions/moduleAccess';
import { isSeaPilotPreviewDeployment } from './features/preview/previewMode';
import type { RoleKey } from './features/permissions/roles';
import { LIFTING_SECTIONS } from './features/lifting/liftingSections';

const ActionPlanPage = lazy(() => import('./features/actionPlan/ActionPlanPage').then((module) => ({ default: module.ActionPlanPage })));
const AdminPage = lazy(() => import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })));
const DprPage = lazy(() => import('./features/dpr/DprPage').then((module) => ({ default: module.DprPage })));
const FleetCertificatesRoute = lazy(() => import('./features/fleetCertificates/FleetCertificatesRoute').then((module) => ({ default: module.FleetCertificatesRoute })));
const HumanResourcesRoute = lazy(() => import('./features/humanResources/HumanResourcesPage').then((module) => ({ default: module.HumanResourcesRoute })));
const ModulePage = lazy(() => import('./features/modules/ModulePage').then((module) => ({ default: module.ModulePage })));
const TechnicalDocumentsPage = lazy(() => import('./features/technicalDocs/TechnicalDocumentsPage'));
const ProceduresPage = lazy(() => import('./features/procedures/ProceduresPage').then((module) => ({ default: module.ProceduresPage })));
const ProjectsPage = lazy(() => import('./features/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })));
const PurchaseRequestsPage = lazy(() => import('./features/purchaseRequests/PurchaseRequestsPage').then((module) => ({ default: module.PurchaseRequestsPage })));
const QhseDocumentsPage = lazy(() => import('./features/qhseDocuments/QhseDocumentsPage').then((module) => ({ default: module.QhseDocumentsPage })));
const ServiceProvidersPage = lazy(() => import('./features/serviceProviders/ServiceProvidersPage').then((module) => ({ default: module.ServiceProvidersPage })));
const ServiceNotesPage = lazy(() => import('./features/serviceNotes/ServiceNotesPage').then((module) => ({ default: module.ServiceNotesPage })));
const AppShell = lazy(() => import('./features/shell/AppShell').then((module) => ({ default: module.AppShell })));
const OrganigrammePage = lazy(() => import('./features/organigramme/OrganigrammePage').then((module) => ({ default: module.OrganigrammePage })));
const MaradPage = lazy(() => import('./features/marad/MaradPage').then((module) => ({ default: module.MaradPage })));
const UsefulLinksPage = lazy(() => import('./features/usefulLinks/UsefulLinksPage').then((module) => ({ default: module.UsefulLinksPage })));
const PharmacyPage = lazy(() => import('./features/pharmacy/PharmacyPage').then((module) => ({ default: module.PharmacyPage })));
const WorkingTimePage = lazy(() => import('./features/workingTime/WorkingTimePage').then((module) => ({ default: module.WorkingTimePage })));
const ExpenseNotesPage = lazy(() => import('./features/expenseNotes/ExpenseNotesPage').then((module) => ({ default: module.ExpenseNotesPage })));
const UserManualPage = lazy(() => import('./features/manual/UserManualPage').then((module) => ({ default: module.UserManualPage })));
const ChemicalsPage = lazy(() => import('./features/chemicals/ChemicalsPage').then((module) => ({ default: module.ChemicalsPage })));
const EmergencyExercisesPage = lazy(() => import('./features/emergencyExercises/EmergencyExercisesPage').then((module) => ({ default: module.EmergencyExercisesPage })));
const PlanningPage = lazy(() => import('./features/planning/PlanningPage').then((module) => ({ default: module.PlanningPage })));
const KpiPage = lazy(() => import('./features/kpi/KpiPage').then((module) => ({ default: module.KpiPage })));
const SeaPilotBetaPage = lazy(loadBeta);
const HomePage = lazy(() => import('./features/home/HomePage').then((module) => ({ default: module.HomePage })));
const WorkPermitsPage = lazy(() => import('./features/workPermits/WorkPermitsPage').then((module) => ({ default: module.WorkPermitsPage })));
const QhsePolicyPage = lazy(() => import('./features/qhsePolicy/QhsePolicyPage').then((module) => ({ default: module.QhsePolicyPage })));
const BillingElementsPage = lazy(() => import('./features/projects/BillingElementsPage').then((module) => ({ default: module.BillingElementsPage })));
const AnnualReviewsPage = lazy(() => import('./features/annualReviews/AnnualReviewsPage').then((module) => ({ default: module.AnnualReviewsPage })));
const DisciplinaryPage = lazy(() => import('./features/disciplinary/DisciplinaryPage').then((module) => ({ default: module.DisciplinaryPage })));
const LiftingPage = lazy(() => import('./features/lifting/LiftingPage').then((module) => ({ default: module.LiftingPage })));
const LsaPage = lazy(() => import('./features/lsa/LsaPage').then((module) => ({ default: module.LsaPage })));
const MedicalLogbookPage = lazy(() => import('./features/medicalLogbook/MedicalLogbookPage').then((module) => ({ default: module.MedicalLogbookPage })));
const RegulatoryLibraryPage = lazy(() => import('./features/regulatoryLibrary/RegulatoryLibraryPage').then((module) => ({ default: module.RegulatoryLibraryPage })));
const PortCallsPage = lazy(() => import('./features/portCalls/PortCallsPage').then((module) => ({ default: module.PortCallsPage })));
const SeaOperationsPage = lazy(() => import('./features/seaOperations/SeaOperationsPage').then((module) => ({ default: module.SeaOperationsPage })));
const TowingPlanPage = lazy(() => import('./features/towingPlan/TowingPlanPage').then((module) => ({ default: module.TowingPlanPage })));

const InternalAuditsPage = lazy(() => import('./features/internalAudits/InternalAuditsPage').then((module) => ({ default: module.InternalAuditsPage })));
const DocumentaryAuditsPage = lazy(() => import('./features/documentaryAudits/DocumentaryAuditsPage').then((module) => ({ default: module.DocumentaryAuditsPage })));

type PreviewClients = typeof import('./features/preview/previewSupabaseClient');
const PreviewRoutes = lazy(async () => {
  const clients = await import('./features/preview/previewSupabaseClient');
  return { default: () => <ApplicationRoutes preview={clients} /> };
});

function ProjectsRoute({ preview }: { preview?: PreviewClients }) {
  const isQuoteRoute = useMatch('/modules/projects/devis');
  const navigate = useNavigate();
  return (
    <ProjectsPage
      client={isQuoteRoute ? preview?.previewQuoteSupabaseClient : undefined}
      onCloseQuote={isQuoteRoute ? () => navigate('/modules/projects', { replace: true }) : undefined}
      onOpenQuote={isQuoteRoute ? undefined : () => navigate('/modules/projects/devis')}
    />
  );
}

function LegacyFleetRoute() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/modules/certificates', search, hash }} replace />;
}

interface AppProps {
  previewModeOverride?: boolean;
}

export default function App({ previewModeOverride }: AppProps) {
  const beta = !!useMatch('/seapilot-beta');
  useEffect(() => { if (beta) preloadBeta(); }, [beta]);
  // This route always requires a real session, including on a public preview deployment.
  const isTowingPlan = useMatch(TOWING_PLAN_ROUTE.path) !== null;
  const loginFrom = useLocation().state?.from?.pathname;
  const isTowingPlanLogin = typeof loginFrom === 'string' && matchPath(TOWING_PLAN_ROUTE.path, loginFrom);
  const isLogin = useMatch('/login') !== null;
  const previewMode = !isTowingPlan && !(isLogin && isTowingPlanLogin) && (previewModeOverride ?? isSeaPilotPreviewDeployment());
  return previewMode
    ? <Suspense fallback={<div className="auth-loading" role="status">Chargement de la démonstration…</div>}><PreviewRoutes /></Suspense>
    : <ApplicationRoutes />;
}

function ApplicationRoutes({ preview }: { preview?: PreviewClients }) {
  const previewMode = Boolean(preview);
  const previewRoles: RoleKey[] | undefined = previewMode ? ['admin'] : undefined;

  return (
    <Routes>
      <Route path="/login" element={previewMode ? <Navigate to="/modules/planning" replace /> : <LoginPage />} />
      <Route
        path="/auth/update-password"
        element={previewMode ? <Navigate to="/modules/planning" replace /> : <PasswordUpdatePage />}
      />
      <Route element={<RequireAuth allowPreview={previewMode} />}>
        <Route
          element={
            <Suspense fallback={<div className="auth-loading" role="status">Chargement de SeaPilot…</div>}>
              <AppShell
                key={previewMode ? 'preview' : 'authenticated'}
                client={preview?.previewSupabaseClient}
                previewMode={previewMode}
                rolesOverride={previewRoles}
              />
            </Suspense>
          }
        >
          <Route index element={<Suspense fallback={<div className="admin-state" role="status">Chargement de votre accueil…</div>}><HomePage /></Suspense>} />
          <Route path="seapilot-beta" element={<Suspense fallback={<div className="admin-state" role="status">Chargement des navires…</div>}><SeaPilotBetaPage /></Suspense>} />
          <Route path="manual/:moduleKey?" element={<Suspense fallback={<div className="admin-state" role="status">Chargement du manuel…</div>}><UserManualPage /></Suspense>} />
          {LIFTING_SECTIONS.map((section) => <Route key={section.key} path={`modules/lifting/${section.path}`} element={<Suspense fallback={<div className="admin-state" role="status">Chargement du registre de levage…</div>}><LiftingPage section={section.key} /></Suspense>} />)}
          <Route path="modules/projects/devis?" element={<Suspense fallback={<div className="admin-state" role="status">Chargement des projets…</div>}><ProjectsRoute preview={preview} /></Suspense>} />
          <Route path={TOWING_PLAN_ROUTE.path} element={<Suspense fallback={<div className="admin-state" role="status">Chargement du plan de remorquage…</div>}><TowingPlanPage /></Suspense>} />
          {APP_MODULES.filter((module) => module.key !== 'home' && module.key !== 'projects').map((module) => (
            <Route
              key={module.key}
              path={`modules/${module.key}`}
              element={
                module.key === 'regulatoryLibrary' || module.key === 'regulatorySafety' || module.key === 'regulatoryTransport' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de la bibliothèque réglementaire…</div>}><RegulatoryLibraryPage key={module.key} category={module.key === 'regulatorySafety' ? 'safety' : module.key === 'regulatoryTransport' ? 'transport' : undefined} /></Suspense>
                ) : module.key === 'marad' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de Marad…</div>}><MaradPage /></Suspense>
                ) : module.key === 'usefulLinks' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des liens utiles…</div>}><UsefulLinksPage /></Suspense>
                ) : module.key === 'pharmacy' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de l’inventaire pharmacie…</div>}><PharmacyPage /></Suspense>
                ) : module.key === 'admin' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de l’administration…</div>}><AdminPage client={preview?.previewSupabaseClient} previewMode={previewMode} /></Suspense>
                ) : module.key === 'workPermits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des évènements QHSE…</div>}><WorkPermitsPage /></Suspense>
                ) : module.key === 'qhsePolicy' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de la politique QHSE…</div>}><QhsePolicyPage /></Suspense>
                ) : module.key === 'kpi' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des indicateurs HSE…</div>}><KpiPage /></Suspense>
                ) : module.key === 'emergencyExercises' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du registre des exercices…</div>}><EmergencyExercisesPage /></Suspense>
                ) : module.key === 'lsa' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du registre LSA…</div>}><LsaPage /></Suspense>
                ) : module.key === 'medicalLogbook' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du registre médical…</div>}><MedicalLogbookPage /></Suspense>
                ) : module.key === 'chemicals' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des produits chimiques…</div>}><ChemicalsPage /></Suspense>
                ) : module.key === 'actionPlan' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du plan d’action…</div>}><ActionPlanPage /></Suspense>
                ) : module.key === 'internalAudits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des audits ISM internes…</div>}><InternalAuditsPage /></Suspense>
                ) : module.key === 'ovid' || module.key === 'ecmid' || module.key === 'externalIsmAudits' || module.key === 'clientAudits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du dossier d’audit…</div>}><DocumentaryAuditsPage key={module.key} kind={module.key === 'externalIsmAudits' ? 'external_ism' : module.key === 'clientAudits' ? 'client' : module.key} /></Suspense>
                ) : module.key === 'portCalls' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des demandes d’escale…</div>}><PortCallsPage /></Suspense>
                ) : module.key === 'seaOperations' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des opérations en mer…</div>}><SeaOperationsPage /></Suspense>
                ) : module.key === 'dpr' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des rapports journaliers…</div>}><DprPage /></Suspense>
                ) : module.key === 'certificates' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des certificats…</div>}><FleetCertificatesRoute /></Suspense>
                ) : module.key === 'planning' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du planning…</div>}><PlanningPage /></Suspense>
                ) : module.key === 'fleet' ? (
                  <LegacyFleetRoute />
                ) : module.key === 'humanResources' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des ressources humaines…</div>}><HumanResourcesRoute /></Suspense>
                ) : module.key === 'organigramme' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de l’organigramme…</div>}><OrganigrammePage /></Suspense>
                ) : module.key === 'annualReviews' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des entretiens…</div>}><AnnualReviewsPage /></Suspense>
                ) : module.key === 'disciplinary' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des dossiers disciplinaires…</div>}><DisciplinaryPage /></Suspense>
                ) : module.key === 'workingTime' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du suivi du temps de travail…</div>}><WorkingTimePage /></Suspense>
                ) : module.key === 'technicalDocuments' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des documents techniques…</div>}><TechnicalDocumentsPage /></Suspense>
                ) : module.key === 'procedures' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des procédures…</div>}><ProceduresPage /></Suspense>
                ) : module.key === 'serviceNotes' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des notes de service…</div>}><ServiceNotesPage /></Suspense>
                ) : module.key === 'billingElements' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des éléments de facturation…</div>}><BillingElementsPage /></Suspense>
                ) : module.key === 'purchaseRequests' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des demandes d’achat…</div>}><PurchaseRequestsPage /></Suspense>
                ) : module.key === 'expenseNotes' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des notes de frais…</div>}><ExpenseNotesPage /></Suspense>
                ) : module.key === 'serviceProviders' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des prestataires…</div>}><ServiceProvidersPage /></Suspense>
                ) : module.key === 'lifting' ? (
                  <Navigate to="/modules/lifting/apparaux" replace />
                ) : module.key === 'qhse' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des documents QHSE…</div>}><QhseDocumentsPage /></Suspense>
                ) : (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du module…</div>}><ModulePage module={module} /></Suspense>
                )
              }
            />
          ))}
          <Route path="annual-review/:reviewId" element={<Suspense fallback={<div className="admin-state" role="status">Chargement de l’entretien…</div>}><AnnualReviewsPage recipientRoute /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
