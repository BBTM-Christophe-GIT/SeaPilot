import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { FileText, RefreshCw } from 'lucide-react';
import {
  fetchFleetCertificateVersions, FLEET_CERTIFICATE_VERSION_LABELS,
  type FleetCertificateRecord, type FleetCertificateVersion,
} from './fleetCertificateQueries';
import './fleetCertificateVersions.css';

function errorMessage(error: unknown): string {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message) : 'Impossible de charger les versions du document. Réessayez.';
}

function dateLabel(date: string): string {
  return date ? date.split('-').reverse().join('/') : 'Non renseignée';
}

export function FleetCertificateVersionsPanel({ certificate, client, onPreview }: {
  certificate: FleetCertificateRecord;
  client: SupabaseClient;
  onPreview: (version: FleetCertificateVersion) => void;
}) {
  const [loaded, setLoaded] = useState<{ certificateId: number; versions: FleetCertificateVersion[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    fetchFleetCertificateVersions(client, certificate.id)
      .then((versions) => { if (!cancelled) setLoaded({ certificateId: certificate.id, versions }); })
      .catch((caught) => { if (!cancelled) setError(errorMessage(caught)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [certificate.id, certificate.updatedAt, client, retry]);

  const versions = loaded?.certificateId === certificate.id ? loaded.versions : [];
  return <section aria-label="Versions du document" className="fcx-document-versions">
    <h3>Versions du document</h3>
    {loading ? <p role="status">Chargement des versions…</p> : null}
    {error ? <div role="alert"><p>{error}</p><button className="fcx-secondary" onClick={() => setRetry((current) => current + 1)} type="button"><RefreshCw size={14} /> Réessayer</button></div> : null}
    {!loading && !error && !versions.length ? <p>Aucune version déposée.</p> : null}
    {versions.length ? <ul>{versions.map((version) => <li key={version.id}>
      <div><FileText size={16} /><span><strong>v{version.versionNo} · {FLEET_CERTIFICATE_VERSION_LABELS[version.status]}</strong><small>{version.normalizedFileName || version.originalFileName}</small><small>Émission : {dateLabel(version.issuedOn)} · Échéance : {dateLabel(version.expiresOn)}</small></span></div>
      <div className="fcx-version-actions">
        <button aria-label={`Afficher la version v${version.versionNo}`} className="fcx-secondary" disabled={!version.storageBucket || !version.storagePath} onClick={() => onPreview(version)} type="button">Afficher</button>
      </div>
    </li>)}</ul> : null}
  </section>;
}
