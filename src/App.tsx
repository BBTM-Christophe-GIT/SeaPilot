import { lazy, Suspense } from 'react';
import { matchPath, Navigate, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { ActionPlanPage } from './features/actionPlan/ActionPlanPage';
import { AdminPage } from './features/admin/AdminPage';
import { LoginPage } from './features/auth/LoginPage';
import { PasswordUpdatePage } from './features/auth/PasswordUpdatePage';
import { RequireAuth } from './features/auth/RequireAuth';
import { DprPage } from './features/dpr/DprPage';
import { FleetCertificatesRoute } from './features/fleetCertificates/FleetCertificatesRoute';
import { HumanResourcesRoute } from './features/humanResources/HumanResourcesPage';
import { ModulePage } from './features/modules/ModulePage';
import { APP_MODULES, TOWING_PLAN_ROUTE } from './features/permissions/moduleAccess';
import { isSeaPilotPreviewDeployment } from './features/preview/previewMode';
import { previewQuoteSupabaseClient, previewSupabaseClient } from './features/preview/previewSupabaseClient';
import { ProceduresPage } from './features/procedures/ProceduresPage';
import { ProjectsPage } from './features/projects/ProjectsPage';
import { PurchaseRequestsPage } from './features/purchaseRequests/PurchaseRequestsPage';
import { QhseDocumentsPage } from './features/qhseDocuments/QhseDocumentsPage';
import { ServiceProvidersPage } from './features/serviceProviders/ServiceProvidersPage';
import { ServiceNotesPage } from './features/serviceNotes/ServiceNotesPage';
import { AppShell } from './features/shell/AppShell';
import type { RoleKey } from './features/permissions/roles';
import { LIFTING_SECTIONS } from './features/lifting/liftingSections';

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

function ProjectsRoute({ previewMode }: { previewMode: boolean }) {
  const isQuoteRoute = useMatch('/modules/projects/devis');
  const navigate = useNavigate();
  return (
    <ProjectsPage
      client={previewMode && isQuoteRoute ? previewQuoteSupabaseClient : undefined}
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
  // This route always requires a real session, including on a public preview deployment.
  const isTowingPlan = useMatch(TOWING_PLAN_ROUTE.path) !== null;
  const loginFrom = useLocation().state?.from?.pathname;
  const isTowingPlanLogin = typeof loginFrom === 'string' && matchPath(TOWING_PLAN_ROUTE.path, loginFrom);
  const previewMode = !isTowingPlan && (previewModeOverride ?? isSeaPilotPreviewDeployment());
  const previewRoles: RoleKey[] | undefined = previewMode ? ['admin'] : undefined;

  return (
    <Routes>
      <Route path="/login" element={previewMode && !isTowingPlanLogin ? <Navigate to="/modules/planning" replace /> : <LoginPage />} />
      <Route
        path="/auth/update-password"
        element={previewMode ? <Navigate to="/modules/planning" replace /> : <PasswordUpdatePage />}
      />
      <Route element={<RequireAuth allowPreview={previewMode} />}>
        <Route
          element={
            <AppShell
              key={previewMode ? 'preview' : 'authenticated'}
              client={previewMode ? previewSupabaseClient : undefined}
              previewMode={previewMode}
              rolesOverride={previewRoles}
            />
          }
        >
          <Route index element={<Suspense fallback={<div className="admin-state" role="status">Chargement de votre accueil…</div>}><HomePage /></Suspense>} />
          <Route path="manual/:moduleKey?" element={<Suspense fallback={<div className="admin-state" role="status">Chargement du manuel…</div>}><UserManualPage /></Suspense>} />
          {LIFTING_SECTIONS.map((section) => <Route key={section.key} path={`modules/lifting/${section.path}`} element={<Suspense fallback={<div className="admin-state" role="status">Chargement du registre de levage…</div>}><LiftingPage section={section.key} /></Suspense>} />)}
          <Route path="modules/projects/devis?" element={<ProjectsRoute previewMode={previewMode} />} />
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
                  <AdminPage client={previewMode ? previewSupabaseClient : undefined} previewMode={previewMode} />
                ) : module.key === 'workPermits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des permis de travaux…</div>}><WorkPermitsPage /></Suspense>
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
                  <ActionPlanPage />
                ) : module.key === 'internalAudits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des audits ISM internes…</div>}><InternalAuditsPage /></Suspense>
                ) : module.key === 'ovid' || module.key === 'ecmid' || module.key === 'externalIsmAudits' || module.key === 'clientAudits' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du dossier d’audit…</div>}><DocumentaryAuditsPage key={module.key} kind={module.key === 'externalIsmAudits' ? 'external_ism' : module.key === 'clientAudits' ? 'client' : module.key} /></Suspense>
                ) : module.key === 'portCalls' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des demandes d’escale…</div>}><PortCallsPage /></Suspense>
                ) : module.key === 'seaOperations' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des opérations en mer…</div>}><SeaOperationsPage /></Suspense>
                ) : module.key === 'dpr' ? (
                  <DprPage />
                ) : module.key === 'certificates' ? (
                  <FleetCertificatesRoute />
                ) : module.key === 'planning' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du planning…</div>}><PlanningPage /></Suspense>
                ) : module.key === 'fleet' ? (
                  <LegacyFleetRoute />
                ) : module.key === 'humanResources' ? (
                  <HumanResourcesRoute />
                ) : module.key === 'organigramme' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement de l’organigramme…</div>}><OrganigrammePage /></Suspense>
                ) : module.key === 'annualReviews' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des entretiens…</div>}><AnnualReviewsPage /></Suspense>
                ) : module.key === 'disciplinary' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des dossiers disciplinaires…</div>}><DisciplinaryPage /></Suspense>
                ) : module.key === 'workingTime' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement du suivi du temps de travail…</div>}><WorkingTimePage /></Suspense>
                ) : module.key === 'procedures' ? (
                  <ProceduresPage />
                ) : module.key === 'serviceNotes' ? (
                  <ServiceNotesPage />
                ) : module.key === 'billingElements' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des éléments de facturation…</div>}><BillingElementsPage /></Suspense>
                ) : module.key === 'purchaseRequests' ? (
                  <PurchaseRequestsPage />
                ) : module.key === 'expenseNotes' ? (
                  <Suspense fallback={<div className="admin-state" role="status">Chargement des notes de frais…</div>}><ExpenseNotesPage /></Suspense>
                ) : module.key === 'serviceProviders' ? (
                  <ServiceProvidersPage />
                ) : module.key === 'lifting' ? (
                  <Navigate to="/modules/lifting/apparaux" replace />
                ) : module.key === 'qhse' ? (
                  <QhseDocumentsPage />
                ) : (
                  <ModulePage module={module} />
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
