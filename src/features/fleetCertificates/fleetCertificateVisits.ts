import type { SupabaseClient } from '@supabase/supabase-js';
import { notifyFleetCertificateVisitChange } from './fleetCertificateVisitChanges';

export interface FleetServiceProviderSpecialty {
  id: number;
  name: string;
}

export interface FleetServiceProviderContact {
  id: number;
  name: string;
  role: string;
  email: string;
  phone: string;
}

export interface FleetServiceProvider {
  id: number;
  companyId: number;
  name: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  specialties: FleetServiceProviderSpecialty[];
  contacts: FleetServiceProviderContact[];
}

export interface FleetCertificateVisitAssignment {
  providerId: number;
  providerName: string;
  specialtyId: number;
  specialtyName: string;
  contactId: number | null;
  contactName: string;
  scheduledStart: string;
  scheduledEnd: string;
}

export interface FleetCertificateVisit {
  id: number;
  companyId: number;
  updatedAt: string;
  certificateId: number;
  vesselName: string;
  categoryLabel: string;
  documentTitle: string;
  scheduledStart: string;
  scheduledEnd: string;
  location: string;
  purpose: string;
  notes: string;
  status: 'planned' | 'confirmed' | 'completed' | 'cancelled';
  assignments: FleetCertificateVisitAssignment[];
}

interface ProviderRow {
  id: number;
  company_id: number;
  name: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  company_email: string | null;
  specialties: Array<{ id: number; name: string; active: boolean }>;
  contacts: Array<{
    id: number;
    full_name: string;
    role_label: string | null;
    email: string | null;
    phone: string | null;
    active: boolean;
  }>;
}

interface VisitRow {
  id: number;
  company_id: number;
  updated_at: string;
  certificate_id: number;
  scheduled_start: string;
  scheduled_end: string | null;
  location: string;
  purpose: string;
  notes: string;
  status: FleetCertificateVisit['status'];
  certificate: {
    vessel_name: string | null;
    category_label: string | null;
    document_title: string | null;
  } | Array<{
    vessel_name: string | null;
    category_label: string | null;
    document_title: string | null;
  }>;
  assignments: Array<{
    provider_id: number;
    specialty_id: number;
    contact_id: number | null;
    scheduled_start: string;
    scheduled_end: string;
    provider: { id: number; name: string } | Array<{ id: number; name: string }>;
    specialty: { id: number; name: string } | Array<{ id: number; name: string }>;
    contact: { id: number; full_name: string } | Array<{ id: number; full_name: string }> | null;
  }>;
}

function first<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] || null : value;
}

export async function fetchFleetServiceProviders(client: SupabaseClient): Promise<FleetServiceProvider[]> {
  const { data, error } = await client
    .from('service_providers')
    .select(`
      id, company_id, name, address, city, phone, company_email,
      specialties:service_provider_specialties(id, name, active),
      contacts:service_provider_contacts(id, full_name, role_label, email, phone, active)
    `)
    .eq('active', true)
    .is('merged_into_provider_id', null)
    .order('name');
  if (error) throw new Error(`Impossible de charger les prestataires. ${error.message || ''}`.trim());

  return ((data || []) as ProviderRow[]).map((provider) => ({
    id: provider.id,
    companyId: provider.company_id,
    name: provider.name,
    address: provider.address || '',
    city: provider.city || '',
    phone: provider.phone || '',
    email: provider.company_email || '',
    specialties: (provider.specialties || [])
      .filter((item) => item.active)
      .map((item) => ({ id: item.id, name: item.name }))
      .sort((left, right) => left.name.localeCompare(right.name, 'fr')),
    contacts: (provider.contacts || [])
      .filter((item) => item.active)
      .map((item) => ({
        id: item.id,
        name: item.full_name,
        role: item.role_label || '',
        email: item.email || '',
        phone: item.phone || '',
      }))
      .sort((left, right) => left.name.localeCompare(right.name, 'fr')),
  }));
}

export async function fetchFleetCertificateVisits(client: SupabaseClient, visitId?: number): Promise<FleetCertificateVisit[]> {
  const query = client
    .from('fleet_certificate_visits')
    .select(`
      id, company_id, updated_at, certificate_id, scheduled_start, scheduled_end, location, purpose, notes, status,
      certificate:fleet_certificates!fleet_certificate_visits_certificate_id_fkey!inner(
        vessel_name, category_label, document_title
      ),
      assignments:fleet_certificate_visit_providers(
        provider_id, specialty_id, contact_id, scheduled_start, scheduled_end,
        provider:service_providers!fleet_certificate_visit_providers_provider_id_fkey(id, name),
        specialty:service_provider_specialties!fleet_certificate_visit_providers_specialty_id_fkey(id, name),
        contact:service_provider_contacts!fleet_certificate_visit_providers_contact_id_fkey(id, full_name)
      )
    `)
    .neq('status', 'cancelled');
  if (visitId !== undefined) query.eq('id', visitId);
  const { data, error } = await query.order('scheduled_start');
  if (error) throw new Error(`Impossible de charger le calendrier des visites. ${error.message || ''}`.trim());

  return ((data || []) as unknown as VisitRow[]).map((visit) => {
    const certificate = first(visit.certificate);
    return {
      id: visit.id,
      companyId: visit.company_id,
      updatedAt: visit.updated_at,
      certificateId: visit.certificate_id,
      vesselName: certificate?.vessel_name || 'Navire non renseigné',
      categoryLabel: certificate?.category_label || 'Sans catégorie',
      documentTitle: certificate?.document_title || 'Document sans titre',
      scheduledStart: visit.scheduled_start,
      scheduledEnd: visit.scheduled_end || '',
      location: visit.location,
      purpose: visit.purpose,
      notes: visit.notes,
      status: visit.status,
      assignments: (visit.assignments || []).map((assignment) => {
        const provider = first(assignment.provider);
        const specialty = first(assignment.specialty);
        const contact = first(assignment.contact);
        return {
          providerId: assignment.provider_id,
          providerName: provider?.name || 'Prestataire',
          specialtyId: assignment.specialty_id,
          specialtyName: specialty?.name || 'Spécialité non renseignée',
          contactId: assignment.contact_id,
          contactName: contact?.full_name || '',
          scheduledStart: assignment.scheduled_start,
          scheduledEnd: assignment.scheduled_end,
        };
      }),
    };
  });
}

export interface SaveFleetCertificateVisitInput {
  certificateId: number;
  scheduledStart: string;
  scheduledEnd: string;
  location: string;
  purpose: string;
  notes: string;
  assignments: Array<{
    providerId: number;
    specialtyId: number;
    contactId: number | null;
    scheduledStart: string;
    scheduledEnd: string;
  }>;
}

export function canEditFleetCertificateVisit(visit: Pick<FleetCertificateVisit, 'status'>) {
  return visit.status === 'planned' || visit.status === 'confirmed';
}

function visitParameters(input: SaveFleetCertificateVisitInput) {
  if (!input.assignments.length) throw new Error('Ajoutez au moins un prestataire.');
  if (input.assignments.length > 10) throw new Error('Une visite est limitée à 10 prestataires.');
  const pairs = new Set(input.assignments.map(item => `${item.providerId}:${item.specialtyId}`));
  if (pairs.size !== input.assignments.length) throw new Error('Ce prestataire est déjà prévu pour cette spécialité.');
  const assignmentDates = input.assignments.flatMap((assignment) => [
    new Date(assignment.scheduledStart),
    new Date(assignment.scheduledEnd),
  ]);
  if (assignmentDates.some((date) => Number.isNaN(date.getTime()))) {
    throw new Error('La date de visite est invalide.');
  }
  if (input.assignments.some((assignment) => (
    new Date(assignment.scheduledEnd) < new Date(assignment.scheduledStart)
  ))) throw new Error('La fin de visite doit être postérieure au début.');
  const start = new Date(Math.min(...assignmentDates.map((date) => date.getTime())));
  const end = new Date(Math.max(...assignmentDates.map((date) => date.getTime())));

  return {
    p_certificate_id: input.certificateId,
    p_scheduled_start: start.toISOString(),
    p_scheduled_end: end.toISOString(),
    p_location: input.location.trim(),
    p_purpose: input.purpose.trim(),
    p_notes: input.notes.trim(),
    p_assignments: input.assignments.map((assignment) => ({
      ...assignment,
      scheduledStart: new Date(assignment.scheduledStart).toISOString(),
      scheduledEnd: new Date(assignment.scheduledEnd).toISOString(),
    })),
  };
}

export async function saveFleetCertificateVisit(
  client: SupabaseClient,
  input: SaveFleetCertificateVisitInput,
): Promise<number> {
  const { data, error } = await client.rpc('save_fleet_certificate_visit', visitParameters(input));
  if (error) throw new Error(`Impossible de programmer la visite. ${error.message || ''}`.trim());
  notifyFleetCertificateVisitChange();
  return Number(data);
}

const editErrors: Record<string, string> = {
  FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED: 'Vous ne pouvez pas modifier cette visite.',
  FLEET_CERTIFICATE_VISIT_CONFLICT: 'Une autre personne a modifié cette visite. Fermez puis rouvrez la visite pour consulter les changements.',
  FLEET_CERTIFICATE_VISIT_NOT_EDITABLE: 'Cette visite est terminée ou annulée.',
  FLEET_CERTIFICATE_VISIT_INVALID: 'Vérifiez les informations de la visite.',
  FLEET_CERTIFICATE_VISIT_SCHEDULE_INVALID: 'Vérifiez les horaires de chaque intervention.',
  FLEET_CERTIFICATE_VISIT_PROVIDER_INVALID: 'Vérifiez le prestataire, la spécialité et le contact de chaque intervention.',
  FLEET_CERTIFICATE_VISIT_DUPLICATE_PROVIDER: 'Ce prestataire est déjà prévu pour cette spécialité.',
};

export async function updateFleetCertificateVisit(
  client: SupabaseClient,
  visit: FleetCertificateVisit,
  input: SaveFleetCertificateVisitInput,
): Promise<void> {
  if (!canEditFleetCertificateVisit(visit)) throw new Error(editErrors.FLEET_CERTIFICATE_VISIT_NOT_EDITABLE);
  if (!visit.updatedAt || visit.certificateId !== input.certificateId) throw new Error(editErrors.FLEET_CERTIFICATE_VISIT_CONFLICT);
  const { data, error } = await client.rpc('update_fleet_certificate_visit', {
    p_visit_id: visit.id,
    p_expected_updated_at: visit.updatedAt,
    ...visitParameters(input),
  });
  if (error || Number(data) !== visit.id) {
    throw new Error(editErrors[error?.message ?? ''] || 'Impossible de modifier la visite. Vérifiez les informations puis réessayez.');
  }
  notifyFleetCertificateVisitChange();
}

export async function cancelFleetCertificateVisit(client: SupabaseClient, visitId: number, updatedAt: string) {
  const stale = 'Cette visite a changé. Actualisez le calendrier avant de confirmer l’annulation.';
  if (!updatedAt) throw new Error(stale);
  const { data, error } = await client.rpc('cancel_fleet_certificate_visit', {
    p_visit_id: visitId, p_expected_updated_at: updatedAt,
  });
  if (error?.message === 'FLEET_CERTIFICATE_VISIT_CONFLICT') throw new Error(stale);
  if (error?.message === 'FLEET_CERTIFICATE_VISIT_NOT_EDITABLE') throw new Error(editErrors[error.message]);
  if (error?.message === 'FLEET_CERTIFICATE_VISIT_PERMISSION_DENIED') throw new Error('Vous ne pouvez pas annuler cette visite.');
  if (error || Number(data) !== visitId) throw new Error('Impossible d’annuler la visite. Réessayez.');
  notifyFleetCertificateVisitChange();
}
