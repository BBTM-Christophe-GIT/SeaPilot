import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarCheck, ShieldCheck, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { buildCollectivePreview, createCollectivePreviewAbsences } from './planningCollectivePreview';
import {
  collectiveDateError, collectiveStatuses, requestCollectiveStatus, summarizeCollectiveStatus,
  type PlanningCollectiveInput, type PlanningCollectiveRange,
} from './planningCollectiveStatus';
import { formatPlanningDate } from './planningDates';
import { planningErrorMessage } from './planningErrors';
import { planningAbsenceTypeLabel, type PlanningAbsenceRecord } from './planningP12';
import type { PlanningOverview } from './planningQueries';
import './planningCollectiveStatus.css';

interface Props {
  client: SupabaseClient;
  initialDate: string;
  overview: PlanningOverview;
  previewAbsences?: PlanningAbsenceRecord[];
  onClose: () => void;
  onApplied: (message: string, startsOn: string, simulated?: PlanningAbsenceRecord[]) => void;
}

function dateSpan({ startsOn, endsOn }: Pick<PlanningCollectiveRange, 'startsOn' | 'endsOn'>) {
  const start = formatPlanningDate(startsOn);
  return startsOn === endsOn ? start : `${start} – ${formatPlanningDate(endsOn)}`;
}

function Periods({ ranges }: { ranges: PlanningCollectiveRange[] }) {
  if (!ranges.length) return <>—</>;
  return ranges.map(range => (
    <span key={range.startsOn}>
      {range.state === 'work' ? 'Travail · ' : range.state === 'occupied' ? 'Déjà réservé · ' : ''}
      {dateSpan(range)}
    </span>
  ));
}

export function PlanningCollectiveStatusDialog({ client, initialDate, overview, previewAbsences, onClose, onApplied }: Props) {
  const [input, setInput] = useState<PlanningCollectiveInput>({
    startsOn: initialDate, endsOn: initialDate, absenceType: 'leave', reason: '',
  });
  const [ranges, setRanges] = useState<PlanningCollectiveRange[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const summary = useMemo(() => ranges && summarizeCollectiveStatus(ranges, overview.people), [ranges, overview.people]);
  const dateError = collectiveDateError(input);
  const status = planningAbsenceTypeLabel(input.absenceType);
  const recipients = summary && `${summary.affected} salarié${summary.affected > 1 ? 's' : ''}`;

  // AppDialog records the trigger for focus restoration in its mount effect.
  useEffect(() => {
    const content = panel.current?.parentElement;
    if (content) content.scrollTop = 0;
    panel.current?.focus({ preventScroll: true });
  }, [ranges, error]);

  async function checkOrApply() {
    if (busy || dateError || summary?.affected === 0) return;
    setBusy(true);
    setError('');
    try {
      const result = previewAbsences
        ? buildCollectivePreview(overview, previewAbsences, input)
        : await requestCollectiveStatus(client, input, ranges);
      if (!ranges || !summary) {
        setRanges(result);
        return;
      }
      if (previewAbsences && JSON.stringify(result) !== JSON.stringify(ranges)) {
        throw new Error('Le planning a changé. Vérifiez à nouveau les disponibilités avant de confirmer.');
      }
      const simulated = previewAbsences && createCollectivePreviewAbsences(result, input, previewAbsences);
      onApplied(`${simulated ? 'Simulation · ' : ''}${status} · ${dateSpan(input)}. Statut appliqué à ${recipients}.`, input.startsOn, simulated);
    } catch (failure) {
      setError(planningErrorMessage(failure, 'Impossible de traiter le statut collectif.'));
      setRanges(null);
    } finally {
      setBusy(false);
    }
  }

  return <AppDialog
    title="Statut collectif"
    eyebrow={previewAbsences ? 'Simulation · Toute la société' : 'Planning · Toute la société'}
    icon={<UsersRound aria-hidden="true" size={22} />}
    size={summary ? 'lg' : 'md'}
    isBusy={busy}
    onClose={onClose}
    footer={<div className="app-dialog__actions">
      {summary
        ? <button className="is-secondary" disabled={busy} onClick={() => setRanges(null)} type="button">Modifier</button>
        : <button className="is-secondary" disabled={busy} onClick={onClose} type="button">Annuler</button>}
      {summary?.affected === 0
        ? <button className="is-primary" onClick={onClose} type="button">Fermer</button>
        : <button key={summary ? 'apply' : 'preview'} className="is-primary" disabled={busy || !!dateError} onClick={() => void checkOrApply()} type="button">
          {summary ? (busy ? 'Application…' : `Appliquer à ${recipients}`) : (busy ? 'Vérification…' : 'Voir l’aperçu')}
        </button>}
    </div>}
  >
    <div className="planning-collective" ref={panel} tabIndex={-1}>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!summary ? <>
        <p>Tous les salariés actifs sous contrat sont inclus, même si le planning est filtré. Les jours de travail, les statuts existants et les demandes en attente sont préservés.</p>
        <div className="planning-collective__fields">
          <label>Statut
            <select disabled={busy} value={input.absenceType} onChange={event => setInput({ ...input, absenceType: event.target.value as PlanningCollectiveInput['absenceType'] })}>
              {collectiveStatuses.map(type => <option key={type} value={type}>{planningAbsenceTypeLabel(type)}</option>)}
            </select>
          </label>
          <label>Du
            <input disabled={busy} required type="date" value={input.startsOn} onChange={event => {
              const startsOn = event.target.value;
              setInput({ ...input, startsOn, endsOn: startsOn > input.endsOn || input.startsOn === input.endsOn ? startsOn : input.endsOn });
            }} />
          </label>
          <label>Au inclus
            <input disabled={busy} required min={input.startsOn} type="date" value={input.endsOn} onChange={event => setInput({ ...input, endsOn: event.target.value })} />
          </label>
        </div>
        {dateError && <p className="form-error" role="alert">{dateError}</p>}
        <label>Motif (facultatif)
          <input disabled={busy} type="text" maxLength={1000} placeholder="Ex. Congés annuels de la société" value={input.reason} onChange={event => setInput({ ...input, reason: event.target.value })} />
        </label>
      </> : <>
        <div className="planning-collective__period">
          <strong>{status} · {dateSpan(input)}</strong>
          {input.reason.trim() && <span>{input.reason.trim()}</span>}
        </div>
        <div className="planning-collective__counts" role="status">
          <div><UsersRound aria-hidden="true" /><strong>{summary.affected} / {summary.rows.length}</strong><span>Salariés concernés</span></div>
          <div><CalendarCheck aria-hidden="true" /><strong>{summary.days.available}</strong><span>Journées à affecter</span></div>
          <div><ShieldCheck aria-hidden="true" /><strong>{summary.days.work + summary.days.occupied}</strong><span>Journées préservées</span></div>
        </div>
        <p>{!summary.affected
          ? (summary.rows.length ? 'Aucune journée disponible sur cette période.' : 'Aucun salarié sous contrat sur cette période.')
          : previewAbsences ? 'Seules les données de démonstration seront modifiées, jusqu’au rechargement de la page.'
            : 'La confirmation valide immédiatement ces périodes. Les compteurs suivent les règles habituelles du statut choisi.'}</p>
        {summary.rows.length > 0 && <table aria-label="Détail par salarié">
          <thead><tr><th>Salarié</th><th>{status} à appliquer</th><th>Jours préservés</th></tr></thead>
          <tbody>{summary.rows.map(row => <tr key={row.id}>
            <th scope="row">{row.name}</th>
            <td data-label={status}><Periods ranges={row.changes} /></td>
            <td data-label="Préservés"><Periods ranges={row.preserved} /></td>
          </tr>)}</tbody>
        </table>}
      </>}
    </div>
  </AppDialog>;
}
