import { CalendarRange, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AppDialog } from '../../components/AppDialog';
import {
  collectiveBandError, type PlanningCollectiveBand, type PlanningCollectiveInput,
} from './planningCollectiveStatus';
import { daysBetween, formatPlanningDate, isPlanningDate } from './planningDates';
import { planningErrorMessage } from './planningErrors';
import './planningCollectiveStatus.css';

interface Props {
  initialDate: string;
  selected?: PlanningCollectiveBand;
  preview: boolean;
  bands: PlanningCollectiveBand[];
  onClose: () => void;
  onSave: (input: PlanningCollectiveInput, current?: PlanningCollectiveBand) => Promise<void>;
  onRemove: (current: PlanningCollectiveBand) => Promise<void>;
}

function dates({ startsOn, endsOn }: PlanningCollectiveInput) {
  return startsOn === endsOn ? formatPlanningDate(startsOn)
    : `${formatPlanningDate(startsOn)} – ${formatPlanningDate(endsOn)}`;
}

export function PlanningCollectiveStatusDialog({ initialDate, selected, preview, bands, onSave, onRemove, onClose }: Props) {
  const blank = { startsOn: initialDate, endsOn: initialDate, label: '' };
  const [current, setCurrent] = useState(selected);
  const [input, setInput] = useState<PlanningCollectiveInput>(selected ?? blank);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const validation = collectiveBandError(input, bands, current?.id);
  const length = isPlanningDate(input.startsOn) && isPlanningDate(input.endsOn)
    ? daysBetween(input.startsOn, input.endsOn) + 1 : 0;

  function edit(band?: PlanningCollectiveBand) {
    setCurrent(band);
    setInput(band ?? blank);
    setFailure('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (!deleting && validation)) return;
    setBusy(true);
    setFailure('');
    try {
      if (deleting && current) await onRemove(current);
      else await onSave(input, current);
    } catch (error) {
      setFailure(planningErrorMessage(error, 'Impossible de modifier la bande.'));
    } finally {
      setBusy(false);
    }
  }

  return <AppDialog
    title={deleting ? 'Supprimer la bande ?' : 'Statut collectif'}
    eyebrow={preview ? 'Simulation · Toute la société' : 'Planning · Toute la société'}
    icon={<CalendarRange aria-hidden="true" size={22} />}
    isBusy={busy}
    onClose={onClose}
    onSubmit={submit}
    footer={<div className="app-dialog__actions">
      <button className="is-secondary" disabled={busy} onClick={() => deleting ? setDeleting(false) : onClose()} type="button">Annuler</button>
      {deleting
        ? <button className="is-danger" disabled={busy} type="submit">Confirmer la suppression</button>
        : <button className="is-primary" disabled={busy || !!validation} type="submit">
          {current ? 'Enregistrer' : 'Ajouter la bande'}
        </button>}
    </div>}
  >
    <div className="planning-collective">
      {deleting && current ? <p>La bande <strong>« {current.label} »</strong> ({dates(current)}) sera retirée du planning de toute la société. Les affectations et les absences resteront inchangées.</p> : <>
        <label>Texte à afficher
          <input required disabled={busy} type="text" maxLength={100} placeholder="Ex. Fermeture annuelle de la société"
            value={input.label} onChange={event => setInput({ ...input, label: event.target.value })} />
        </label>
        <div className="planning-collective__dates">
          <label>Du
            <input disabled={busy} required type="date" value={input.startsOn} onChange={event => {
              const startsOn = event.target.value;
              setInput({ ...input, startsOn, endsOn: startsOn > input.endsOn || input.startsOn === input.endsOn ? startsOn : input.endsOn });
            }} />
          </label>
          <label>Au inclus
            <input disabled={busy} required min={input.startsOn} type="date" value={input.endsOn}
              onChange={event => setInput({ ...input, endsOn: event.target.value })} />
          </label>
        </div>
        {length > 0 && length <= 366 && <div className="planning-collective__sample">
          <strong>{input.label.trim() || 'Aperçu de la bande'}</strong>
          <span>{length} jour{length > 1 ? 's' : ''}</span>
        </div>}
        {validation && (input.label || input.startsOn !== initialDate || input.endsOn !== initialDate) && <p className="form-error" role="alert">{validation}</p>}
        <p>La bande s’affiche pour toute la société. Le travail planifié reste visible et modifiable. Aucun congé n’est décompté.</p>
        {current && <div className="planning-collective__manage">
          <button type="button" disabled={busy} onClick={() => edit()}><Plus aria-hidden="true" size={16} />Nouvelle bande</button>
          <button className="is-danger" type="button" disabled={busy} onClick={() => { setFailure(''); setDeleting(true); }}>
            <Trash2 aria-hidden="true" size={16} />Supprimer la bande
          </button>
        </div>}
        {bands.length > 0 && <div className="planning-collective__list">
          <strong>Bandes du planning</strong>
          <div>
            {bands.map(band => <button key={band.id} type="button" disabled={busy} aria-pressed={current?.id === band.id} onClick={() => edit(band)}>
              <span>{band.label}</span><small>{dates(band)}</small><Pencil aria-hidden="true" size={15} />
            </button>)}
          </div>
        </div>}
      </>}
      {failure && <p className="form-error" role="alert">{failure}</p>}
    </div>
  </AppDialog>;
}
