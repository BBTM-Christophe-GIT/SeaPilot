import type { SupabaseClient } from '@supabase/supabase-js';
import { Euro, RotateCw, Save } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import {
  loadTrainingCosts, parseTrainingCost, saveTrainingCosts, TRAINING_COST_RULES,
  type TrainingCostKey, type TrainingCostSchedule,
} from './trainingCosts';
import './trainingCostsDialog.css';

interface TrainingCostsDialogProps {
  client: SupabaseClient;
  onClose: () => void;
  onSaved: () => void;
}

export function TrainingCostsDialog({ client, onClose, onSaved }: TrainingCostsDialogProps) {
  const id = useId();
  const [snapshot, setSnapshot] = useState<TrainingCostSchedule | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [invalidKey, setInvalidKey] = useState<TrainingCostKey | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let active = true;
    setSnapshot(null);
    setError('');
    setInvalidKey(null);
    loadTrainingCosts(client).then((result) => {
      if (active) setSnapshot(result);
    }).catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Impossible de charger les coûts.');
    });
    return () => { active = false; };
  }, [client, attempt]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function dismiss() {
    if (!saving.current) onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!snapshot || saving.current) return;

    const values = new FormData(event.currentTarget);
    const costs = { ...snapshot.costs };
    for (const { key } of TRAINING_COST_RULES) {
      const value = String(values.get(key) ?? '').trim();
      const cents = parseTrainingCost(value);
      if (cents === null && !(key === 'em2' && !value)) {
        setInvalidKey(key);
        const field = event.currentTarget.elements.namedItem(key);
        if (field instanceof HTMLInputElement) field.focus();
        return;
      }
      costs[key] = cents;
    }

    saving.current = true;
    setIsSaving(true);
    setError('');
    setInvalidKey(null);
    try {
      await saveTrainingCosts(client, costs, snapshot.revision);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’enregistrer les coûts.');
      return;
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
    onSaved();
    onClose();
  }

  return createPortal(
    <AppDialog
      title="Coûts des formations"
      icon={<Euro size={20} aria-hidden="true" />}
      description="Ces coûts unitaires en euros s’appliquent aux prochains plans de l’entreprise."
      isBusy={isSaving}
      onClose={dismiss}
      onSubmit={save}
      footer={(
        <div className="app-dialog__actions">
          <button className="sp-button sp-button--secondary" type="button" disabled={isSaving} onClick={dismiss}>
            Annuler
          </button>
          <button className="sp-button sp-button--primary is-primary" type="submit" disabled={!snapshot || isSaving}>
            <Save size={18} aria-hidden="true" />
            {isSaving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      )}
    >
      {!snapshot && !error ? <p role="status">Chargement des coûts…</p> : null}
      {snapshot ? (
        <fieldset key={snapshot.revision} className="hr-training-costs" aria-label="Coûts unitaires" disabled={isSaving}>
          {TRAINING_COST_RULES.map(({ key, code, label }) => {
            const cents = snapshot.costs[key];
            const invalid = invalidKey === key;
            const inputId = `${id}-${key}`;
            return (
              <div className="hr-training-costs__row" key={key}>
                <label htmlFor={inputId}>
                  <strong>{code}</strong>
                  <span id={`${inputId}-detail`}>
                    {label.startsWith(`${code} - `) ? label.slice(code.length + 3) : label.replace('niveau ', 'niveau\u00a0')}
                    {key === 'em2' ? ' · Facultatif' : ''}
                  </span>
                </label>
                <div className="hr-training-costs__amount">
                  <input
                    id={inputId}
                    name={key}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    defaultValue={cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',')}
                    placeholder={key === 'em2' ? 'Non chiffré' : undefined}
                    aria-label={`Coût unitaire ${code} en euros`}
                    aria-required={key !== 'em2'}
                    aria-invalid={invalid || undefined}
                    aria-describedby={invalid ? `${inputId}-detail ${inputId}-error` : `${inputId}-detail`}
                    onChange={() => { if (invalid) setInvalidKey(null); }}
                  />
                  <span aria-hidden="true">€</span>
                </div>
                {invalid ? (
                  <p id={`${inputId}-error`} role="alert">
                    Saisissez un montant de 0 à 999 999,99 € avec deux décimales au maximum.
                  </p>
                ) : null}
              </div>
            );
          })}
        </fieldset>
      ) : null}
      {error ? (
        <div className="hr-training-costs__error">
          <p role="alert" ref={errorRef} tabIndex={-1}>{error}</p>
          <button className="sp-button sp-button--secondary" type="button" onClick={() => setAttempt((n) => n + 1)}>
            <RotateCw aria-hidden="true" size={16} /> Recharger les coûts
          </button>
        </div>
      ) : null}
    </AppDialog>,
    document.body,
  );
}
