import type { SupabaseClient } from '@supabase/supabase-js';
import { Anchor, Download, LifeBuoy, Pencil, Ship, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { normalizeFleetName } from './fleetDisplay';
import { TOWING_PLAN_ROUTE } from '../permissions/moduleAccess';
import { loadTowingAssets } from '../towingPlan/towingPlanAssets';
import { groupPlans, type VersionSummary } from '../towingPlan/towingPlanGroups';
import type { FleetVessel } from './fleetQueries';
import { downloadVesselGearPdf, downloadVesselProfile, fetchVesselGearForm, type VesselGearForm } from './vesselGear';
import { VesselGearEditor, type GearPanel } from './VesselGearEditor';
import './vesselGear.css';

function Card({ title, icon: Icon, onEdit, children }: {
  title: string; icon: LucideIcon; onEdit?: () => void; children: ReactNode;
}) {
  const titleId = useId();
  return <section className="fleet-detail-section vessel-gear-card" aria-labelledby={titleId}>
    <div className="vessel-gear-heading">
      <h3 id={titleId}><Icon aria-hidden="true" size={16} />{title}</h3>
      {onEdit && <button className="sp-button sp-button--secondary" type="button" aria-label={`Modifier · ${title}`}
        aria-haspopup="dialog" onClick={onEdit}><Pencil aria-hidden="true" size={14} />Modifier</button>}
    </div>
    {children}
  </section>;
}

function VesselPlans({ client, id }: { client: SupabaseClient; id: number }) {
  const [plans, setPlans] = useState<{ preferred: VersionSummary; name: string }[]>([]);
  useEffect(() => {
    let active = true;
    async function read() {
      const versions: VersionSummary[] = [];
      const pageSize = 100;
      for (let start = 0; ; start += pageSize) {
        const { data, error } = await client.from('towing_plan_versions')
          .select('id,plan_id,plan_name,title,version,saved_at,is_default,deleted_at')
          .eq('vessel_id', id).is('deleted_at', null)
          .order('saved_at', { ascending: false }).order('id', { ascending: false })
          .range(start, start + pageSize - 1);
        if (!active || error || !data) return;
        versions.push(...data);
        if (data.length < pageSize) break;
      }
      setPlans(groupPlans(versions));
    }
    void read().catch(() => { /* Keep the link to the complete history available on a network failure. */ });
    return () => { active = false; };
  }, [client, id]);
  const url = TOWING_PLAN_ROUTE.path + '?navire=' + id;
  return <div className="vessel-gear-plans">
    <a href={url}>Plans de remorquage</a>
    {plans.map(({ preferred: row, name }) => <a key={row.plan_id} href={url + '&plan=' + encodeURIComponent(row.plan_id)}>
      {name} · V{String(row.version).padStart(2, '0')}
      {row.is_default && <strong> · Par défaut</strong>}
    </a>)}
  </div>;
}

export function VesselGearCards({ client, vessel, canManage, compact = false, towingPlans = false }: {
  client: SupabaseClient; vessel: Pick<FleetVessel, 'id' | 'name'>; canManage: boolean; compact?: boolean; towingPlans?: boolean;
}) {
  const [form, setForm] = useState<VesselGearForm | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [panel, setPanel] = useState<GearPanel | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [fileError, setFileError] = useState('');
  useEffect(() => {
    let active = true;
    setLoadError(false);
    void fetchVesselGearForm(client, vessel.id)
      .then(data => { if (active) setForm(data); })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [client, vessel.id, revision]);

  if (loadError) return <div className="fleet-detail-section vessel-gear-heading">
    <p role="status">Apparaux et LSA indisponibles.</p>
    <button className="sp-button sp-button--secondary" type="button" onClick={() => setRevision(previous => previous + 1)}>Réessayer</button>
  </div>;
  if (!form) return null;
  const isTug = ['SUROIT', 'LE ROZEL', 'LANDEMER'].includes(normalizeFleetName(vessel.name));
  const winches = form.entries.filter(row => row.kind === 'winch');
  const capstan = form.entries.find(row => row.kind === 'capstan');
  const crane = form.entries.find(row => row.kind === 'crane');
  const edit = (key: GearPanel) => canManage ? () => { setFileError(''); setPanel(key); } : undefined;

  async function download(path: string, label: string, pdf: boolean) {
    setDownloading(true);
    setFileError('');
    try {
      let file: Blob;
      if (path === 'original.png' && towingPlans && canManage) {
        const { drawing } = await loadTowingAssets(client, vessel.id);
        if (!drawing) throw new Error('Dessin d’origine indisponible.');
        file = new Blob([new Uint8Array(drawing)], { type: 'image/png' });
      } else {
        file = pdf ? await downloadVesselGearPdf(client, vessel.id, path)
          : new Blob([await downloadVesselProfile(client, vessel.id, path)]);
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = `${vessel.name} - ${label}.${pdf ? 'pdf' : /\.png$/i.test(path) ? 'png' : 'jpg'}`;
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      link.click();
    } catch {
      setFileError(`Téléchargement impossible pour « ${label} ». Réessayez.`);
    } finally { setDownloading(false); }
  }
  function fileButton(path: string | undefined, label: string, pdf = false) {
    return path && <button type="button" className="sp-button sp-button--secondary" disabled={downloading}
      aria-label={`Télécharger · ${label}`} onClick={() => void download(path, label, pdf)}>
      <Download size={15} aria-hidden="true" />{label}
    </button>;
  }
  return <>
    {(!compact || form.entries.length > 0) && <Card icon={Anchor} title="Apparaux de levage" onEdit={edit('gear')}>
      {form.entries.length === 0 ? <p>Aucun appareil renseigné.</p> : <dl className="fleet-detail-grid">
        {[...winches, capstan, crane].map((row, index) => {
          if (!row) return null;
          const name = row.kind === 'winch' ? `Treuil ${index + 1}` : row.kind === 'capstan' ? 'Cabestan' : 'Grue';
          const load = row.swlTonnes == null ? 'CMU non renseignée' : `CMU ${String(row.swlTonnes).replace('.', ',')} t`;
          const chart = row.kind === 'crane' ? form.loadChartPath : undefined;
          return <div className="is-wide" key={row.id}><dt>{name}</dt>
            <dd>{[row.brand, row.model, load].filter(Boolean).join(' · ')}</dd>
            {(row.manualPath || chart) && <dd className="vessel-gear-actions">
              {fileButton(row.manualPath, `Manuel · ${name}`, true)}
              {fileButton(chart, 'Load Chart de la grue', true)}
            </dd>}
          </div>;
        })}
      </dl>}
    </Card>}
    {(!compact || form.davit || form.davitManualPath) && <Card icon={LifeBuoy} title="LSA" onEdit={edit('lsa')}>
      <dl className="fleet-detail-grid"><div className="is-wide"><dt>Bossoir</dt><dd>{form.davit || '—'}</dd></div></dl>
      {fileButton(form.davitManualPath, 'Manuel · Bossoir', true)}
    </Card>}
    {isTug && (!compact || form.profilePath || form.planPath) && <Card icon={Ship} title="Dessins du navire" onEdit={edit('drawings')}>
      <div className="vessel-gear-actions">
        {fileButton(form.profilePath, 'Vue de profil')}
        {fileButton(form.planPath ?? (towingPlans && canManage ? 'original.png' : undefined), 'Vue en plan')}
      </div>
      {canManage && towingPlans && !form.planPath && <p>La vue en plan d’origine est utilisée.</p>}
      {canManage && !form.profilePath && <p>Vue de profil à ajouter.</p>}
      {!canManage && !form.profilePath && !form.planPath && <p>Aucun dessin personnalisé.</p>}
      {canManage && towingPlans && <VesselPlans client={client} id={vessel.id}/>}
    </Card>}
    {fileError && <p className="form-error" role="alert">{fileError}</p>}
    {panel && canManage && <VesselGearEditor key={panel} client={client} vessel={vessel} panel={panel} initial={form}
      onClose={() => setPanel(null)} onSaved={saved => { setForm(saved); setPanel(null); }} />}
  </>;
}
