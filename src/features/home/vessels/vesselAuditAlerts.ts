import type { SupabaseClient } from '@supabase/supabase-js';
import { fleetCatalogName } from '../../fleet/fleetDisplay';
import { addPlanningDays, isPlanningDate } from '../../planning/planningDates';
import type { ManagerHomeViewer } from '../managerHomeData';
import type { HomeVessel } from './crew/roster';
import { allowed, type Activity } from './vesselActivity';

type AuditKind = 'ecmid' | 'ovid';
export interface VesselAuditAlert extends Activity {
  layer: AuditKind | 'certificates';
  vesselId: number;
}
interface Audit {
  id: string; kind: AuditKind; vessel_id: number; title: string; planned_on: string | null; audited_on: string | null;
  findings: { id: string; description: string; status: string; due_on: string | null }[];
}
interface Prescription {
  id: number; certificate_id: number; finding_type: string; title: string; treatment_due_on: string | null; status: string;
  certificate: { vessel_id: number; is_active_fleet: boolean };
}

async function pages<T>(read: (start: number, end: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await read(start, start + 499);
    if (error || !Array.isArray(data)) throw new Error('Échéances indisponibles.');
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

// The demo modules use their own site IDs and the preview client does not join tables.
async function previewAudits(kinds: AuditKind[], fleet: HomeVessel[]): Promise<Audit[]> {
  const { createDocumentaryAuditPreviewData } = await import('../../documentaryAudits/documentaryAuditPreview');
  return kinds.flatMap(kind => {
    const { audits, sites, findings } = createDocumentaryAuditPreviewData(kind);
    return audits.flatMap(audit => {
      const site = sites.find(row => row.id === audit.siteId);
      const vessel = site && fleet.find(row => fleetCatalogName(row.name) === fleetCatalogName(site.name));
      return vessel ? [{ id: audit.id, kind, vessel_id: vessel.id, title: audit.title,
        planned_on: audit.plannedOn, audited_on: audit.auditedOn,
        findings: findings.filter(row => row.auditId === audit.id).map(row => ({ ...row, due_on: row.dueOn })) }] : [];
    });
  });
}

export async function fetchVesselAuditAlerts(client: SupabaseClient, viewer: ManagerHomeViewer, fleet: HomeVessel[],
  today: string, preview = false) {
  const auditAlerts: VesselAuditAlert[] = [];
  const missing: string[] = [];
  const ids = fleet.map(vessel => vessel.id);
  if (!ids.length || !viewer.roles.length) return { auditAlerts, missing };
  const kinds = (['ecmid', 'ovid'] as const).filter(kind => allowed(viewer, kind));
  // Match the manager home deadline colors, using the vessel day's Paris date.
  const warning = addPlanningDays(today, 30);
  const danger = addPlanningDays(today, 3);
  function add(vesselId: number, layer: VesselAuditAlert['layer'], id: string, to: string,
    title: string, label: string, due: string | null) {
    if (!ids.includes(vesselId) || !isPlanningDate(due) || due > warning) return;
    const detail = [label, due < today ? 'En retard' : 'Échéance', due.split('-').reverse().join('/')].join(' · ');
    auditAlerts.push({ id, vesselId, layer, title, detail, to, tone: due <= danger ? 'danger' : 'warning' });
  }

  async function loadAudits() {
    // A performed audit may still have outstanding findings. An outer embed
    // also keeps upcoming audits with no findings, respecting both RLS policies.
    const rows = preview ? await previewAudits(kinds, fleet) : await pages<Audit>((start, end) =>
      client.from('documentary_audits')
        .select('id,kind,vessel_id,title,planned_on,audited_on,findings:documentary_audit_findings(id,description,due_on,status)')
        .in('vessel_id', ids).in('kind', kinds).in('findings.status', ['open', 'in_progress']).lte('findings.due_on', warning)
        .order('id').range(start, end));
    for (const audit of rows) {
      if (!kinds.includes(audit.kind)) continue;
      const to = '/modules/' + audit.kind + '?audit=' + encodeURIComponent(audit.id);
      if (!audit.audited_on) add(audit.vessel_id, audit.kind, 'audit-' + audit.kind + '-' + audit.id,
        to, audit.title, 'Audit planifié', audit.planned_on);
      for (const finding of audit.findings) {
        if (finding.status !== 'open' && finding.status !== 'in_progress') continue;
        add(audit.vessel_id, audit.kind, 'finding-' + audit.kind + '-' + finding.id, to,
          finding.description, 'Constat · ' + audit.title, finding.due_on);
      }
    }
  }

  async function loadPrescriptions() {
    const rows = await pages<Prescription>((start, end) => client.from('fleet_certificate_findings')
      .select('id,certificate_id,finding_type,title,status,treatment_due_on,certificate:fleet_certificates!inner(vessel_id,is_active_fleet)')
      .in('certificate.vessel_id', ids).eq('finding_type', 'prescription').neq('status', 'closed')
      .lte('treatment_due_on', warning).order('id').range(start, end));
    const demoCertificates = preview ? await pages<Prescription['certificate'] & { id: number }>((start, end) =>
      client.from('fleet_certificates').select('id,vessel_id,is_active_fleet').in('vessel_id', ids)
        .order('id').range(start, end)) : [];
    for (const row of rows) {
      const certificate = row.certificate ?? demoCertificates.find(value => value.id === row.certificate_id);
      if (!certificate || certificate.is_active_fleet === false || row.finding_type !== 'prescription' || row.status === 'closed') continue;
      add(certificate.vessel_id, 'certificates', 'prescription-' + row.id,
        '/modules/certificates?vessel=' + certificate.vessel_id + '&certificate=' + row.certificate_id,
        row.title, 'Prescription', row.treatment_due_on);
    }
  }

  await Promise.all([
    kinds.length && loadAudits().catch(() => missing.push('audits ' + kinds.map(kind => kind === 'ecmid' ? 'eCMID' : 'OVID').join(' et '))),
    allowed(viewer, 'certificates') && loadPrescriptions().catch(() => missing.push('prescriptions')),
  ]);
  return { auditAlerts, missing };
}
