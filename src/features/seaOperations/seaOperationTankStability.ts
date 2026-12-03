import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchFleetCertificates, FLEET_CERTIFICATE_BUCKET, type FleetCertificateRecord } from '../fleetCertificates/fleetCertificateQueries';
import type { FleetFuelTank } from './seaOperationFleetFuelQuery';
import { tankStabilitySources, type TankStabilityPage } from './seaOperationTankStabilitySources';

function normalizedName(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

function matchesTank(reference: TankStabilityPage, tank: FleetFuelTank) {
  if (reference.capacityLiters !== tank.capacityLiters) return false;
  if (reference.code) {
    const suffix = /(?:^|[^A-Z0-9])(\d{2})[\s-]*([PS])$/i.exec(tank.name.trim());
    const code = tank.soundingCode ?? (suffix ? `${suffix[1]}${suffix[2].toUpperCase()}` : undefined);
    return reference.code === code;
  }
  const name = normalizedName(tank.name);
  return reference.aliases?.some(alias => normalizedName(alias) === name) ?? false;
}

export function resolveTankStabilityReference(
  certificates: readonly FleetCertificateRecord[], vesselId: number, tank: FleetFuelTank,
  sources = tankStabilitySources,
) {
  const matches = sources.flatMap(source => {
    const certificate = certificates.find(row => row.id === source.certificateId && row.vesselId === vesselId
      && row.storageBucket === FLEET_CERTIFICATE_BUCKET && row.storagePath);
    if (!certificate) return [];
    return source.tanks.filter(reference => matchesTank(reference, tank))
      .map(reference => ({ certificate, reference }));
  });
  return matches.length === 1 ? matches[0] : null;
}

export async function fetchTankStabilityPage(client: SupabaseClient, vesselId: number, tank: FleetFuelTank, signal: AbortSignal) {
  const certificates = await fetchFleetCertificates(client, vesselId);
  signal.throwIfAborted();
  const match = resolveTankStabilityReference(certificates, vesselId, tank);
  if (!match) return null;

  const { certificate, reference } = match;
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session?.access_token || !session.user?.id) throw new Error('Reconnectez-vous pour consulter le dossier de stabilité.');
  const response = await fetch('/api/documents', {
    method: 'POST', signal, cache: 'no-store', redirect: 'error',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'tank-stability-page', certificateId: certificate.id, page: reference.page }),
  });
  if ([401, 403].includes(response.status)) {
    throw new Error('Votre profil ne permet pas de consulter ce dossier de stabilité.');
  }
  if (response.status === 409) {
    throw new Error('Le dossier de stabilité a changé. La page associée doit être vérifiée avant de pouvoir l’afficher.');
  }
  if (!response.ok || response.headers.get('Content-Type') !== 'application/pdf') {
    throw new Error('La page du dossier de stabilité est indisponible pour cette cuve.');
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== reference.bytes) throw new Error('Le téléchargement de la page est incomplet.');
  const current = await client.auth.getSession();
  if (current.error || current.data.session?.user.id !== session.user.id) throw new Error('Le compte a changé pendant la consultation.');
  signal.throwIfAborted();
  return { bytes, label: reference.label ?? String(reference.page), sourceName: certificate.fileName || certificate.documentTitle };
}
