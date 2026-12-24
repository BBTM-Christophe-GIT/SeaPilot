import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionPlanData } from '../actionPlan/actionPlanQueries';
import { canViewCompanyPerformance } from '../home/processPerformanceScope';
import { authorizedBrevet } from './kpiMeasurements';
import { fetchQhsePolicySnapshot } from '../qhsePolicy/qhsePolicyQueries';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import type { AppShellOutletContext } from '../shell/AppShell';
import { defaultKpiOrganization, type KpiOrganization } from './kpiOrganization';
import { fetchKpiOrganization, saveKpiOrganization, type KpiOrganizationSnapshot } from './kpiOrganizationQueries';
import { buildKpiIndicatorValues } from './kpiIndicatorValues';
import { buildKpiProcessReport, filterProcessTasks } from './kpiProcessReport';
import { campaignPilots } from './kpiPilotReport';
import { useKpiMaturity } from './useKpiMaturity';
import { completeCurrentMaturity } from './kpiMaturity';
import { QHSE_REPORT_CATALOG, type QhseReportId } from './qhseReportCatalog';
import { fetchQhseReportSnapshot, type QhseReportSnapshot } from './qhseReportData';

interface ProcessSources {
  radar?: QhseReportSnapshot['radar'];
  brevet?: QhseReportSnapshot['brevet'];
  warnings: string[];
}
const hrChapters = new Set<QhseReportId>(['hr-brevets', 'training-plan', 'hr-management', 'hr-age-pyramid']);

export function useKpiProcesses(client: SupabaseClient, snapshot: QhseReportSnapshot | null,
  context: AppShellOutletContext | undefined, cutoff: string, revision: number, data: ActionPlanData | null, year: number, hideCompleted = false) {
  const roles = context?.roles;
  const personId = context?.currentPerson?.id ?? null;
  const modules = useMemo(() => context?.visibleModules?.map((module) => module.key), [context?.visibleModules]);
  const preview = context?.previewMode;
  const identity = JSON.stringify([context?.userId, roles, personId, modules, preview]);
  const canReadBrevets = Boolean(roles && canViewCompanyPerformance(roles) && modules?.includes('humanResources'));
  const canReadPolicy = Boolean(roles?.length && modules?.includes('qhsePolicy'));
  const organizationKey = JSON.stringify([identity, revision]);
  const { maturity: storedMaturity, saveMaturity } = useKpiMaturity(client, organizationKey, year);
  const [organizationState, setOrganizationState] = useState<{
    client: SupabaseClient; key: string; snapshot: KpiOrganizationSnapshot | null;
  } | null>(null);
  const settings = organizationState?.client === client && organizationState.key === organizationKey
    ? organizationState.snapshot : undefined;
  const organization = useMemo(() => settings?.config ?? defaultKpiOrganization(), [settings]);
  useEffect(() => {
    let active = true;
    void fetchKpiOrganization(client).catch(() => null).then((snapshot) => {
      if (active) setOrganizationState({ client, key: organizationKey, snapshot });
    });
    return () => { active = false; };
  }, [client, organizationKey]);
  const saveOrganization = useCallback(async (config: KpiOrganization) => {
    if (!settings?.canEdit) throw new Error('Modification des processus indisponible.');
    const revision = await saveKpiOrganization(client, config, settings.revision);
    setOrganizationState((current) => current?.snapshot === settings
      ? { ...current, snapshot: { ...settings, config, revision } } : current);
  }, [settings, client]);
  const [policyRevision, setPolicyRevision] = useState(0);
  const policyKey = JSON.stringify([identity, revision, policyRevision]);
  const [policyState, setPolicyState] = useState<{ client: SupabaseClient; key: string; data: QhsePolicySnapshot | null } | null>(null);
  const policy = policyState?.client === client && policyState.key === policyKey ? policyState.data : undefined;
  const maturity = useMemo(() => {
    if (!storedMaturity || !policy || year !== Number(cutoff.slice(0, 4))) return storedMaturity;
    const config = completeCurrentMaturity(storedMaturity.config, policy);
    return config === storedMaturity.config ? storedMaturity : { ...storedMaturity, config };
  }, [storedMaturity, policy, year, cutoff]);
  useEffect(() => {
    if (!canReadPolicy) return;
    let active = true;
    void fetchQhsePolicySnapshot(client).catch(() => null).then((data) => {
      if (active) setPolicyState({ client, key: policyKey, data });
    });
    return () => { active = false; };
  }, [client, policyKey, canReadPolicy]);

  // A filter change invalidates both the card readings and the optional PDF sources.
  // The monthly history remains lazy, even when the annual cards are open.
  const loaders = useMemo(() => {
    if (!snapshot) return null;
    let source: Promise<QhseReportSnapshot> | undefined;
    let monthly: Promise<QhseReportSnapshot['radar']> | undefined;
    const radar = async (period: 'monthly' | 'closing') => {
      if (!roles?.length) return;
      const { scope } = snapshot;
      // The home dashboard is scoped by vessel, never by project.
      if (scope.projectIds?.length && data) {
        source ??= fetchQhseReportSnapshot(client,
          { ...scope, projectId: null, projectIds: [], projectName: '', projectNames: [] },
          { actions: data.actions, actionTypes: data.actionTypes, hseDashboard: data.hseDashboard }, { includeHr: false })
          .catch((error) => { source = undefined; throw error; });
      }
      const [{ fetchRadarReport }, input] = await Promise.all([import('./qhseRadarReport'), source ?? snapshot]);
      return fetchRadarReport(client, input, roles, personId, modules, !preview, period);
    };
    const brevet = async () => {
      if (!canReadBrevets || !roles) return;
      return authorizedBrevet(client, snapshot, roles);
    };
    return {
      async cards(): Promise<ProcessSources> {
        const [scores, hr] = await Promise.allSettled([radar('closing'), brevet()]);
        const warnings = [];
        if (scores.status === 'rejected') warnings.push('Le radar de l’accueil est indisponible.');
        if (hr.status === 'rejected') warnings.push('Les données RH et Brevets sont indisponibles.');
        return {
          warnings,
          radar: scores.status === 'fulfilled' ? scores.value : undefined,
          brevet: hr.status === 'fulfilled' ? hr.value : undefined,
        };
      },
      history: () => monthly ??= radar('monthly').catch((error) => { monthly = undefined; throw error; }),
    };
  }, [snapshot, client, roles, personId, modules, preview, canReadBrevets, data]);
  const [loaded, setLoaded] = useState<{ loaders: typeof loaders; sources: ProcessSources } | null>(null);
  const sources = loaders && loaded?.loaders === loaders ? loaded.sources : null;
  useEffect(() => {
    if (!loaders) return;
    let active = true;
    void loaders.cards().then((sources) => { if (active) setLoaded({ loaders, sources }); });
    return () => { active = false; };
  }, [loaders]);

  const indicators = useMemo(() => snapshot && sources
    ? buildKpiIndicatorValues({ ...snapshot, radar: sources.radar, brevet: sources.brevet }, { asOfDate: cutoff })
    : null, [snapshot, sources, cutoff]);
  const enriched = useMemo(() => {
    if (settings === undefined || maturity === undefined || !snapshot || !sources || !indicators || (canReadPolicy && policy === undefined)) return null;
    const warnings = [...sources.warnings];
    if (!settings) warnings.push('Organisation indisponible. Le classement par défaut est affiché en lecture seule.');
    if (canReadPolicy && !policy) warnings.push('Les objectifs de la politique sont indisponibles.');
    if (!maturity) warnings.push('La matrice de maturité est indisponible pour ce périmètre.');
    const kpiProcesses = buildKpiProcessReport(snapshot.scope, cutoff, policy ?? null, sources.radar, indicators, warnings, organization, maturity?.config);
    // Historical chapters, cards and the Brevets export must use the same permitted roster.
    return {
      ...snapshot, kpiProcesses, brevet: sources.brevet, people: sources.brevet?.people ?? [],
      hrDocuments: sources.brevet?.hrDocuments,
      warnings: !sources.brevet ? [...snapshot.warnings, 'Ressources humaines indisponibles pour ce périmètre.']
        : sources.brevet.hrDocuments ? snapshot.warnings : [...snapshot.warnings, 'Documents RH indisponibles pour ce périmètre.'],
    };
  }, [snapshot, sources, indicators, policy, canReadPolicy, cutoff, organization, settings, maturity]);
  const catalog = useMemo(() => QHSE_REPORT_CATALOG.filter((report) =>
    (!hrChapters.has(report.id) || (canReadBrevets && (!sources || sources.brevet)))
    && (report.id !== 'training-plan' || !sources || sources.brevet?.hrDocuments)
    && (report.id !== 'home-radar' || roles?.length)), [canReadBrevets, roles, sources]);
  const getProcessHistory = useMemo(() => {
    let pending: Promise<Record<string, (number | null)[]>> | undefined;
    return (radar: QhseReportSnapshot['radar']) => {
      if (!enriched) throw new Error('Aucun historique disponible.');
      return pending ??= import('./kpiIndicatorHistory').then(({ buildKpiIndicatorHistory }) =>
        buildKpiIndicatorHistory({ ...enriched, radar }, { asOfDate: cutoff }))
        .catch((error) => { pending = undefined; throw error; });
    };
  }, [enriched, cutoff]);
  // The filter only uses assignments in the accessible campaign, never the HR directory.
  const [pilotChoice, setPilotChoice] = useState<{ identity: string; year: number; keys: string[] }>();
  const pilots = useMemo(() => settings && maturity && policy ? campaignPilots(maturity.config, policy) : null,
    [settings, maturity, policy]);
  const selected = pilotChoice?.identity === identity && pilotChoice.year === year ? pilotChoice.keys : undefined;
  const pilotFilter = pilots ? {
    options: pilots.options, selected: selected ?? [],
    onChange: (keys: string[]) => setPilotChoice({ identity, year, keys }),
  } : undefined;
  // Organization, indicators and maturity scores always use the complete campaign.
  const display = useMemo(() => {
    if (!enriched) return null;
    let taskIds: Set<string> | undefined;
    if (pilots && selected?.length) {
      const keys = new Set(selected);
      taskIds = new Set<string>();
      for (const [id, owners] of pilots.keysByTask) {
        if (owners.some((owner) => keys.has(owner))) taskIds.add(id);
      }
    }
    return hideCompleted || taskIds
      ? { ...enriched, kpiProcesses: filterProcessTasks(enriched.kpiProcesses, hideCompleted, taskIds) }
      : enriched;
  }, [enriched, hideCompleted, pilots, selected]);
  const getSnapshot = useCallback(async (ids: QhseReportId[]) => {
    if (!display || !loaders) throw new Error('Données du périmètre non disponibles.');
    if (ids.some((id) => hrChapters.has(id)) && !display.brevet) throw new Error('Accès aux indicateurs RH indisponible.');
    if (ids.includes('training-plan') && !display.brevet?.hrDocuments) throw new Error('Documents RH indisponibles.');
    const withProcesses = ids.includes('kpi-processes');
    const radar = ids.includes('home-radar') || withProcesses ? await loaders.history() : undefined;
    if (!withProcesses) return { ...display, radar };
    const history = await getProcessHistory(radar);
    const kpiProcesses = { ...display.kpiProcesses, processes: display.kpiProcesses.processes.map((process) => ({
      ...process, indicators: process.indicators.map((item) => ({ ...item, history: history[item.id] })),
    })) };
    return { ...display, kpiProcesses, radar };
  }, [display, loaders, getProcessHistory]);
  return { enriched, display, pilotFilter, catalog, getSnapshot, policy, identity, organization, canOrganize: Boolean(settings?.canEdit),
    maturity: settings && maturity, saveMaturity, saveOrganization, policyKey: JSON.stringify([policyKey, settings?.revision, maturity?.revision]),
    refreshPolicy: () => setPolicyRevision((value) => value + 1) };
}
