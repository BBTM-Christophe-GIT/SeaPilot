import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionPlanData } from '../actionPlan/actionPlanQueries';
import { canViewCompanyPerformance, performanceVisibilityAllowed } from '../home/processPerformanceScope';
import { fetchHrVisibilityRules, getHrFunctionVisibilityKey, normalizeHrFunctionLabel } from '../humanResources/peopleQueries';
import { fetchQhsePolicySnapshot } from '../qhsePolicy/qhsePolicyQueries';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import type { AppShellOutletContext } from '../shell/AppShell';
import { defaultKpiOrganization, type KpiOrganization } from './kpiOrganization';
import { fetchKpiOrganization, saveKpiOrganization, type KpiOrganizationSnapshot } from './kpiOrganizationQueries';
import { buildKpiIndicatorValues } from './kpiIndicatorValues';
import { buildKpiProcessReport } from './kpiProcessReport';
import { QHSE_REPORT_CATALOG, type QhseReportId } from './qhseReportCatalog';
import { fetchQhseReportSnapshot, type QhseReportSnapshot } from './qhseReportData';

interface ProcessSources {
  radar?: QhseReportSnapshot['radar'];
  brevet?: QhseReportSnapshot['brevet'];
  warnings: string[];
}
const hrChapters = new Set<QhseReportId>(['hr-brevets', 'training-plan', 'hr-management', 'hr-age-pyramid']);

export function useKpiProcesses(client: SupabaseClient, snapshot: QhseReportSnapshot | null,
  context: AppShellOutletContext | undefined, cutoff: string, revision: number, data: ActionPlanData | null) {
  const roles = context?.roles;
  const personId = context?.currentPerson?.id ?? null;
  const modules = useMemo(() => context?.visibleModules?.map((module) => module.key), [context?.visibleModules]);
  const preview = context?.previewMode;
  const identity = JSON.stringify([context?.userId, roles, personId, modules, preview]);
  const canReadBrevets = Boolean(roles && canViewCompanyPerformance(roles) && modules?.includes('humanResources'));
  const canReadPolicy = Boolean(roles?.length && modules?.includes('qhsePolicy'));
  const organizationKey = JSON.stringify([identity, revision]);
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
      if (snapshot.hrVisibilityRules === null) throw new Error('Droits RH indisponibles.');
      const rules = snapshot.hrVisibilityRules ?? await fetchHrVisibilityRules(client);
      const people = snapshot.people.filter(({ functionLabel }) => normalizeHrFunctionLabel(functionLabel)
        && performanceVisibilityAllowed(rules, roles, 'function', getHrFunctionVisibilityKey(functionLabel)));
      const ids = new Set(people.map(({ id }) => id));
      const canReadDocuments = performanceVisibilityAllowed(rules, roles, 'section', 'documents');
      const canReadMedical = canReadDocuments && performanceVisibilityAllowed(rules, roles, 'document_type', 'medical_visit');
      return { people, canReadMedical, hrDocuments: !canReadDocuments ? undefined : snapshot.hrDocuments?.filter(({ personId, categoryKey }) =>
        (personId === null || ids.has(personId)) && performanceVisibilityAllowed(rules, roles, 'document_type', categoryKey)) };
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
    if (settings === undefined || !snapshot || !sources || !indicators || (canReadPolicy && policy === undefined)) return null;
    const warnings = [...sources.warnings];
    if (!settings) warnings.push('Organisation indisponible. Le classement par défaut est affiché en lecture seule.');
    if (canReadPolicy && !policy) warnings.push('Les objectifs de la politique sont indisponibles.');
    const kpiProcesses = buildKpiProcessReport(snapshot.scope, cutoff, policy ?? null, sources.radar, indicators, warnings, organization);
    // Historical chapters, cards and the Brevets export must use the same permitted roster.
    return {
      ...snapshot, kpiProcesses, brevet: sources.brevet, people: sources.brevet?.people ?? [],
      hrDocuments: sources.brevet?.hrDocuments,
      warnings: !sources.brevet ? [...snapshot.warnings, 'Ressources humaines indisponibles pour ce périmètre.']
        : sources.brevet.hrDocuments ? snapshot.warnings : [...snapshot.warnings, 'Documents RH indisponibles pour ce périmètre.'],
    };
  }, [snapshot, sources, indicators, policy, canReadPolicy, cutoff, organization, settings]);
  const catalog = useMemo(() => QHSE_REPORT_CATALOG.filter((report) =>
    (!hrChapters.has(report.id) || (canReadBrevets && (!sources || sources.brevet)))
    && (report.id !== 'training-plan' || !sources || sources.brevet?.hrDocuments)
    && (report.id !== 'home-radar' || roles?.length)), [canReadBrevets, roles, sources]);
  const getSnapshot = useCallback(async (ids: QhseReportId[]) => {
    if (!enriched || !loaders) throw new Error('Données du périmètre non disponibles.');
    if (ids.some((id) => hrChapters.has(id)) && !enriched.brevet) throw new Error('Accès aux indicateurs RH indisponible.');
    if (ids.includes('training-plan') && !enriched.brevet?.hrDocuments) throw new Error('Documents RH indisponibles.');
    return { ...enriched, radar: ids.includes('home-radar') ? await loaders.history() : undefined };
  }, [enriched, loaders]);
  return { enriched, catalog, getSnapshot, policy, identity, organization, canOrganize: Boolean(settings?.canEdit),
    saveOrganization, policyKey: JSON.stringify([policyKey, settings?.revision]), refreshPolicy: () => setPolicyRevision((value) => value + 1) };
}
