import type { SupabaseClient } from '@supabase/supabase-js';
import { planningDateFromTimestamp } from './planningDates';
import { throwPlanningDataError } from './planningErrors';
import { normalizePlanningText } from './planningModel';
import type { PlanningVessel } from './planningQueries';

type Relation<T> = T | T[] | null;
interface ScheduleRow {
  scheduled_start: string;
  scheduled_end: string | null;
}
export interface CertificateVisitRow extends ScheduleRow {
  id: number;
  certificate_id: number;
  updated_at: string;
  status: string;
  location: string | null;
  certificate: Relation<{
    vessel_id: number | null;
    vessel_name: string;
    document_title: string | null;
    title: string;
    is_active_fleet: boolean | null;
  }>;
  assignments: (ScheduleRow & {
    provider: Relation<{ name: string; phone?: string | null; company_email?: string | null }>;
    contact_id?: number | null;
    contact?: Relation<{ full_name: string | null; phone: string | null; email: string | null }>;
  })[] | null;
}

export interface PlanningCertificateVisit {
  key: string;
  visitId: number;
  updatedAt: string;
  certificateId: number;
  vesselId: number;
  vesselName: string;
  documentTitle: string;
  location: string;
  startsOn: string;
  endsOn: string;
  appointments: {
    start: string; end: string; provider: string;
    contactName: string; contactPhone: string; contactEmail: string;
  }[];
}

const PAGE_SIZE = 1000;

// An inner join applies the certificate's vessel access rules to the appointment.
export async function fetchPlanningCertificateVisits(client: SupabaseClient): Promise<CertificateVisitRow[]> {
  const rows: CertificateVisitRow[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await client.from('fleet_certificate_visits')
      .select(`
        id, certificate_id, updated_at, scheduled_start, scheduled_end, location, status,
        certificate:fleet_certificates!fleet_certificate_visits_certificate_id_fkey!inner(
          vessel_id, vessel_name, document_title, title, is_active_fleet
        ),
        assignments:fleet_certificate_visit_providers(
          scheduled_start, scheduled_end, contact_id,
          provider:service_providers!fleet_certificate_visit_providers_provider_id_fkey(name, phone, company_email),
          contact:service_provider_contacts!fleet_certificate_visit_providers_contact_id_fkey(full_name, phone, email)
        )
      `)
      .in('status', ['planned', 'confirmed'])
      .order('id').range(start, start + PAGE_SIZE - 1);
    if (error) throwPlanningDataError('load-certificate-visits', 'Impossible de charger les visites des certificats.', error);
    const page = (data ?? []) as unknown as CertificateVisitRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function first<T>(value: Relation<T>): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function validSchedule(row: ScheduleRow): boolean {
  return Date.parse(row.scheduled_end || row.scheduled_start) >= Date.parse(row.scheduled_start);
}

// Contacts have a single free-text field. Preserve compound surnames and accept
// the explicit "NOM, Prénom" and "NOM Prénom" spellings as well as "Prénom NOM".
export function contactDisplayName(value?: string | null): string {
  const name = value?.trim().replace(/\s+/g, ' ') || '';
  if (!/[ ,]/.test(name)) return name;
  const [family, given] = name.split(/\s*,\s*/);
  const parts = name.split(' ');
  const givenStart = parts.findIndex((part) => /\p{Ll}/u.test(part));
  const familyStart = parts.findIndex((part) => !/\p{Ll}/u.test(part));
  const split = Math.max(1, familyStart);
  const firstName = given || (givenStart > 0 ? parts.slice(givenStart) : parts.slice(0, split)).join(' ');
  const lastName = given ? family : (givenStart > 0 ? parts.slice(0, givenStart) : parts.slice(split)).join(' ');
  const formatted = firstName.toLocaleLowerCase('fr').replace(/(^|[\s'’‑-])\p{L}/gu, (letter) => letter.toLocaleUpperCase('fr'));
  return `${formatted} ${lastName.toLocaleUpperCase('fr')}`;
}

export function planningCertificateVisits(rows: CertificateVisitRow[], vessels: PlanningVessel[], preview: boolean): PlanningCertificateVisit[] {
  const active = vessels.filter((vessel) => vessel.active);
  return rows.flatMap((row) => {
    const certificate = first(row.certificate);
    if (!certificate || certificate.is_active_fleet === false || !['planned', 'confirmed'].includes(row.status)) return [];

    // Older certificates may only carry a vessel name. Never substitute a different ID.
    const { vessel_id: id, vessel_name: name } = certificate;
    const matches = active.filter((vessel) => id != null ? vessel.id === id
      : name && normalizePlanningText(vessel.name) === normalizePlanningText(name));
    const vessel = matches.length === 1 ? matches[0] : preview && id && name ? { id, name } : null;
    if (!vessel) return [];

    const slots = (row.assignments ?? []).filter(validSchedule)
      .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));
    if (!slots.length && validSchedule(row)) slots.push({ ...row, provider: null });

    // Several providers on one day share a marker. Gaps between appointments stay free.
    const visits: PlanningCertificateVisit[] = [];
    for (const slot of slots) {
      const start = slot.scheduled_start;
      const end = slot.scheduled_end || start;
      const startsOn = planningDateFromTimestamp(start);
      const endsOn = planningDateFromTimestamp(end);
      const provider = first(slot.provider);
      const contact = first(slot.contact ?? null);
      // A selected but inaccessible contact is distinct from a general appointment.
      const general = slot.contact_id === null && !contact ? provider : null;
      const contactPhone = (contact?.phone ?? general?.phone)?.trim() || '';
      const contactEmail = (contact?.email ?? general?.company_email)?.trim() || '';
      const appointment = {
        start, end, provider: provider?.name || '', contactPhone, contactEmail,
        contactName: general && (contactPhone || contactEmail) ? 'Contact général' : contactDisplayName(contact?.full_name),
      };
      const previous = visits.at(-1);
      if (previous && previous.endsOn >= startsOn) {
        if (endsOn > previous.endsOn) previous.endsOn = endsOn;
        previous.appointments.push(appointment);
      } else {
        visits.push({
          key: `certificate-visit-${row.id}-${startsOn}`, visitId: row.id, updatedAt: row.updated_at, certificateId: row.certificate_id,
          vesselId: vessel.id, vesselName: vessel.name, documentTitle: certificate.document_title || certificate.title || 'Certificat',
          location: row.location || '', startsOn, endsOn, appointments: [appointment],
        });
      }
    }
    return visits;
  });
}
