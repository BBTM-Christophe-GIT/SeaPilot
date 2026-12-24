import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BookOpen, ChartColumn, ChevronDown, Database, FileText, ListChecks, RefreshCw, Settings2, Target } from 'lucide-react';
import { KpiMaturityDialog } from './KpiMaturityDialog';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { fetchActionPlanData, type ActionPlanData } from '../actionPlan/actionPlanQueries';
import type { AppShellOutletContext } from '../shell/AppShell';
import { canViewCompanyPerformance } from '../home/processPerformanceScope';
import { useKpiProcesses } from './useKpiProcesses';
import { KpiOrganizationDialog } from './KpiOrganizationDialog';
import { KpiProcessCards } from './KpiProcessCards';
import { fetchQhseReportProjectOptions, fetchQhseReportSnapshot, type QhseReportScope, type QhseReportProjectOption, type QhseReportSnapshot } from './qhseReportData';
import { QhseReportComposer } from './QhseReportComposer';
import { KpiOverview } from './KpiOverview';
import { buildKpiOverview } from './kpiOverviewData';
import { KpiDefinitions, KpiDialog } from './KpiDialog';
import { consumptionCutoff } from './qhseConsumption';
import { SocialGovernancePanel } from './SocialGovernancePanel';
import './kpiReports.css';
import './kpiProcesses.css';

function ScopeFilter({ label, summary, items, selected, onChange, required = false, disabled = false }: {
  label: string; summary: string; items: Array<{ id: number; label: string }>; selected: number[]; onChange(ids: number[]): void; required?: boolean; disabled?: boolean;
}) {
  const filter = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      if (filter.current?.open && !filter.current.contains(event.target as Node)) filter.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('focusin', close); };
  }, []);
  return <details className="kpi-scope-filter" ref={filter} onKeyDown={(event) => {
    if (event.key === 'Escape') {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}><summary><span>{label}</span><strong>{summary}</strong><ChevronDown size={14} /></summary>
    <fieldset aria-label={`${label} des indicateurs et rapports QHSE`} disabled={disabled}>
      {!required && <label><input type="checkbox" checked={!selected.length} onChange={() => onChange([])} />{label === 'Navires' ? 'Tous les navires' : 'Tous les projets'}</label>}
      {items.map((item) => <div key={item.id} className="kpi-scope-choice"><label><input type="checkbox" checked={selected.includes(item.id)} disabled={required && selected.length === 1 && selected[0] === item.id}
        onChange={(event) => onChange(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />{item.label}</label>
        {required && <button type="button" className="kpi-only" aria-label={'Uniquement ' + item.label}
          onClick={() => { onChange([item.id]); if (filter.current) filter.current.open = false; }}>Uniquement</button>}
      </div>)}
      {!items.length && <p>Aucun choix accessible.</p>}
    </fieldset></details>;
}

export function KpiPage({ client }: { client?: SupabaseClient }) {
  const context = useOutletContext<AppShellOutletContext | undefined>();
  const effectiveClient = client || context?.client || supabase;
  const cutoff = consumptionCutoff();
  const currentYear = Number(cutoff.slice(0, 4));
  const analysis = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const jump = (section: HTMLDivElement | null) => {
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
  };
  const [data, setData] = useState<ActionPlanData | null>(null);
  const [projects, setProjects] = useState<QhseReportProjectOption[]>([]);
  const [years, setYears] = useState<number[]>([currentYear]);
  const [search] = useSearchParams();
  const [vessels, setVessels] = useState<number[]>(() => {
    const id = Number(search.get('vessel'));
    return Number.isSafeInteger(id) && id > 0 ? [id] : [];
  });
  const [projectIds, setProjectIds] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const [baseLoading, setBaseLoading] = useState(true);
  const [baseError, setBaseError] = useState('');
  const [projectError, setProjectError] = useState('');
  const [snapshotState, setSnapshotState] = useState<{ key: string; client: SupabaseClient; snapshot: QhseReportSnapshot; loadedAt: string } | null>(null);
  const [snapshotError, setSnapshotError] = useState<{ key: string; text: string } | null>(null);
  const [dialog, setDialog] = useState<'definitions' | 'quality' | 'organization' | 'targets' | 'maturity' | null>(null);
  const [selectedTask, setSelectedTask] = useState('');
  const [selectedProcess, setSelectedProcess] = useState('');
  const [hideCompleted, setHideCompleted] = useState(false);
  const taskFilter = { hideCompleted, setHideCompleted };
  const roles = context?.roles;
  const includeHr = Boolean(roles && canViewCompanyPerformance(roles)
    && context?.visibleModules?.some((module) => module.key === 'humanResources'));
  const access = JSON.stringify([context?.userId, context?.roles, context?.currentPerson?.id, context?.visibleModules?.map((item) => item.key)]);

  useEffect(() => {
    let active = true;
    setBaseLoading(true); setBaseError(''); setProjectError(''); setData(null);
    void Promise.all([fetchActionPlanData(effectiveClient), fetchQhseReportProjectOptions(effectiveClient).catch(() => {
      if (active) setProjectError('La liste des projets est indisponible. Actualisez pour réessayer.');
      return [] as QhseReportProjectOption[];
    })]).then(([nextData, nextProjects]) => { if (active) { setData(nextData); setProjects(nextProjects); } })
      .catch(() => { if (active) setBaseError('Impossible de charger les indicateurs QHSE. Vos droits ou la connexion sont à vérifier.'); })
      .finally(() => { if (active) setBaseLoading(false); });
    return () => { active = false; };
  }, [effectiveClient, revision, access]);

  const vesselOptions = useMemo(() => [...(data?.vessels ?? [])].sort(compareFleetAssets)
    .map((v) => ({ id: v.id, label: v.name })), [data]);
  const invalidVessel = Boolean(data && vessels.some((id) => !vesselOptions.some((v) => v.id === id)));
  const scope = useMemo<QhseReportScope>(() => {
    const period = [...years].sort((a, b) => a - b);
    const vesselNames = data?.vessels.filter((v) => vessels.includes(v.id)).map((v) => v.name) || [];
    const projectNames = projects.filter((p) => projectIds.includes(p.id)).map((p) => p.label);
    return { year: period.at(-1) || currentYear, years: period, cutoffDate: cutoff,
      vesselId: vessels.length === 1 ? vessels[0] : null, vesselIds: [...vessels].sort((a, b) => a - b), vesselName: vesselNames.length === 1 ? vesselNames[0] : '', vesselNames,
      projectId: projectIds.length === 1 ? projectIds[0] : null, projectIds: [...projectIds].sort((a, b) => a - b), projectName: projectNames.length === 1 ? projectNames[0] : '', projectNames };
  }, [years, vessels, projectIds, data, projects, currentYear, cutoff]);
  const scopeKey = `${access}:${revision}:${JSON.stringify(scope)}`;
  useEffect(() => {
    if (!data || baseLoading || invalidVessel) return;
    let active = true;
    // Coalesce multi-select clicks; stale responses cannot publish into a new scope.
    const timer = window.setTimeout(() => {
      void fetchQhseReportSnapshot(effectiveClient, scope, { actions: data.actions, actionTypes: data.actionTypes, hseDashboard: data.hseDashboard }, includeHr ? { includeHr, hrRoles: roles } : { includeHr })
        .then((snapshot) => { if (active) { setSnapshotState({ key: scopeKey, client: effectiveClient, snapshot, loadedAt: new Date().toISOString() }); setSnapshotError(null); } })
        .catch(() => { if (active) setSnapshotError({ key: scopeKey, text: 'Impossible de lire les données du périmètre. Actualisez pour réessayer.' }); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [effectiveClient, data, baseLoading, scope, scopeKey, includeHr, roles, invalidVessel]);
  const snapshot = !baseLoading && snapshotState?.client === effectiveClient && snapshotState.key === scopeKey ? snapshotState.snapshot : null;
  const error = baseError || (invalidVessel ? 'Navire inaccessible. Sélectionnez un autre périmètre.' : '') || (snapshotError?.key === scopeKey ? snapshotError.text : '');
  const loading = !error && (baseLoading || !snapshot);
  const options = useMemo(() => ({ asOfDate: cutoff }), [cutoff]);
  const processes = useKpiProcesses(effectiveClient, snapshot, context, cutoff, revision, data, scope.year, hideCompleted);
  const overview = useMemo(() => processes.enriched ? buildKpiOverview(processes.enriched, options) : null, [processes.enriched, options]);
  const yearOptions = useMemo(() => [...new Set([
    ...Array.from({ length: 6 }, (_, index) => currentYear - index),
    ...(data?.actions || []).map((a) => Number(a.openedOn.slice(0, 4))).filter((y) => y > 2000 && y <= currentYear),
  ])].sort((a, b) => b - a).map((id) => ({ id, label: String(id) })), [data, currentYear]);

  return <section className="kpi-page">
    <header className="sp-module-header kpi-page-head"><div><h1>Pilotage QHSE</h1>
      <p>Scores par processus, objectifs et indicateurs de l’année {scope.year}.</p></div></header>
    <ModuleRibbon ariaLabel="Commandes KPI" singleRow>
      <ModuleRibbonGroup label="Pilotage">
        <ModuleRibbonCommand icon={<RefreshCw />} label="Actualiser" disabled={baseLoading} onClick={() => setRevision((r) => r + 1)} />
        {processes.canOrganize && <ModuleRibbonCommand icon={<Settings2 />} label="Organiser" onClick={() => setDialog('organization')} />}
        {processes.canOrganize && <ModuleRibbonCommand icon={<Target />} label="Cibles et poids" onClick={() => setDialog('targets')} />}
        <ModuleRibbonCommand icon={<ListChecks />} label="Maturité" disabled={!processes.maturity} onClick={() => setDialog('maturity')} />
        <ModuleRibbonCommand icon={<ChartColumn />} label="Analyses" onClick={() => jump(analysis.current)} />
        <ModuleRibbonCommand icon={<FileText />} label="Rapport PDF" onClick={() => jump(composer.current)} />
      </ModuleRibbonGroup>
      <ModuleRibbonGroup label="Références">
        <ModuleRibbonCommand icon={<BookOpen />} label="Définitions" onClick={() => setDialog('definitions')} />
        <ModuleRibbonCommand icon={<Database />} label="Qualité des données" onClick={() => setDialog('quality')} />
      </ModuleRibbonGroup>
    </ModuleRibbon>
    <section className="sp-filters kpi-filters" aria-label="Périmètre partagé de la synthèse et des rapports">
      <ScopeFilter label="Années" summary={[...years].sort().join(', ')} items={yearOptions} selected={years} onChange={setYears} required />
      <ScopeFilter label="Navires" summary={scope.vesselName || (vessels.length ? `${vessels.length} sélectionné(s)` : 'Tous les navires')} items={vesselOptions} selected={vessels} onChange={setVessels} disabled={baseLoading} />
      <ScopeFilter label="Projets" summary={projectIds.length ? `${projectIds.length} sélectionné(s)` : 'Tous les projets'} items={projects} selected={projectIds} onChange={setProjectIds} disabled={baseLoading || Boolean(projectError)} />
      <span className="kpi-freshness"><strong>{context?.previewMode ? 'Préversion · démonstration' : 'Source : Supabase'}</strong>{snapshot && snapshotState ? `Actualisé à ${new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(snapshotState.loadedAt))} · arrêté au ${cutoff.split('-').reverse().join('/')}` : loading ? 'Lecture des données…' : 'Données non disponibles'}</span>
    </section>
    {(error || projectError) && <div className="kpi-error" role="alert">{error || projectError}<button className="kpi-button" onClick={() => setRevision((r) => r + 1)}>Réessayer</button></div>}
    {!error && <KpiProcessCards key={`cards:${processes.identity}`} client={effectiveClient} report={processes.display?.kpiProcesses}
      taskFilter={processes.maturity && processes.policy ? taskFilter : undefined}
      organization={processes.organization} saveOrganization={processes.canOrganize ? processes.saveOrganization : undefined}
      onOpenTask={(id) => { setSelectedTask(id); setDialog('maturity'); }}
      onOpenProcess={processes.maturity ? (id) => { setSelectedProcess(id); setDialog('maturity'); } : undefined}
      policy={processes.policy} onSaved={processes.refreshPolicy} currentYear={currentYear} />}
    <div className="kpi-section" tabIndex={-1} ref={analysis}>
      <h2>Analyses et tendances</h2>
      <KpiOverview snapshot={processes.enriched} options={options} loading={!error && !processes.enriched} onQuality={() => setDialog('quality')} />
      <SocialGovernancePanel client={effectiveClient} loading={loading} onSaved={() => setRevision((value) => value + 1)} snapshot={snapshot} year={scope.year} />
    </div>
    <div className="kpi-section" tabIndex={-1} ref={composer}>
      <section className="sp-filters kpi-filters kpi-export-scope" aria-label="Périmètre du rapport PDF">
        <strong>Rapport PDF</strong>
        <label>Année <select aria-label="Année du rapport" value={years.length === 1 ? years[0] : ''}
          onChange={(event) => setYears([Number(event.target.value)])}>
          {years.length > 1 && <option value="" disabled>{[...years].sort().join(', ')}</option>}
          {yearOptions.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
        </select></label>
        <label>Navire <select aria-label="Navire du rapport" value={vessels.length > 1 ? 'multi' : vessels[0] ?? ''}
          disabled={baseLoading} onChange={(event) => setVessels(event.target.value ? [Number(event.target.value)] : [])}>
          <option value="">Tous les navires</option>
          {vessels.length > 1 && <option disabled value="multi">{vessels.length} navires sélectionnés</option>}
          {vesselOptions.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
        </select></label>
        <span>Filtres partagés avec les cartes{scope.projectNames?.length ? ' · ' + scope.projectNames.join(', ') : ''}{hideCompleted && ' · Tâches à 100 % masquées'}</span>
      </section>
      <QhseReportComposer key={processes.identity} reports={processes.catalog} options={options}
        scopeKey={JSON.stringify([scope, processes.policyKey])} disabled={!processes.enriched || loading || Boolean(error)}
        getSnapshot={processes.getSnapshot} snapshot={processes.display} />
    </div>
    {dialog === 'maturity' && processes.maturity && <KpiMaturityDialog key={JSON.stringify([processes.identity, scope.year])}
      client={effectiveClient} vessels={data?.vessels ?? []}
      initialTask={selectedTask} initialProcess={selectedProcess} taskFilter={taskFilter} policy={processes.policy} onPolicySaved={processes.refreshPolicy}
      year={scope.year} cutoff={cutoff} config={processes.maturity.config} canEdit={processes.maturity.canEdit} organization={processes.organization}
      onClose={() => { setSelectedTask(''); setSelectedProcess(''); setDialog(null); }} onSave={processes.saveMaturity} />}
    {(dialog === 'organization' || dialog === 'targets') && processes.canOrganize && <KpiOrganizationDialog key={`dialog:${processes.identity}`}
      editTargets={dialog === 'targets'} report={processes.enriched?.kpiProcesses}
      organization={processes.organization} policy={processes.policy} onClose={() => setDialog(null)} onSave={processes.saveOrganization} />}
    {(dialog === 'quality' || dialog === 'definitions') && <KpiDialog title={dialog === 'definitions' ? 'Définitions et formules' : 'Qualité et couverture des données'} onClose={() => setDialog(null)}>
      {dialog === 'definitions' ? <KpiDefinitions /> : <>
        <p>Les indicateurs et les PDF partagent les mêmes filtres. Pour les années passées, les cartes laissent vides les situations sans historique. Les échéances connues restent visibles dans les calendriers.</p>
        {processes.enriched?.kpiProcesses.warnings.map((warning) => <p key={warning}>{warning}</p>)}
        {overview?.warnings.length ? <ul>{overview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : <p>{snapshot ? 'Aucune erreur de lecture signalée. Cela ne certifie pas l’exhaustivité des déclarations.' : 'Les données de ce périmètre ne sont pas encore disponibles.'}</p>}
        <p>Une donnée absente est affichée « — », jamais remplacée par zéro. Les filtres navire/projet ne ventilent pas les historiques entreprise. Les personnes du périmètre sont identifiées par les affectations du registre d’exposition.</p>
      </>}
    </KpiDialog>}
  </section>;
}
