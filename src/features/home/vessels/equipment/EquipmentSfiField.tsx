import { Pencil } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { sfiFamily, validSfiCode } from './equipmentSfi';

interface Props {
  automatic?: string;
  manual?: string;
  busy: boolean;
  onSave(code: string | null): Promise<boolean>;
}

export function EquipmentSfiField({ automatic, manual, busy, onSave }: Props) {
  const [draft, setDraft] = useState<string>();
  const action = useRef<HTMLButtonElement>(null);
  const hint = useId();
  const current = manual ?? automatic;
  const code = draft?.trim() ?? '';
  const valid = validSfiCode(code);
  const cancel = () => {
    setDraft(undefined);
    requestAnimationFrame(() => action.current?.focus());
  };
  const save = async (value: string | null) => {
    if (!busy && await onSave(value)) cancel();
  };

  if (draft === undefined) return <div className="home-equipment__sfi">
    <small>{current ? sfiFamily(current) : 'À classer'}</small>
    <button ref={action} type="button" className="hv-text" disabled={busy}
      onClick={() => setDraft(current ?? '')}>
      <Pencil size={14} aria-hidden />{current ? 'Modifier le code SFI' : 'Attribuer un code SFI'}
    </button>
  </div>;

  return <form className="home-equipment__edit" onSubmit={event => {
    event.preventDefault();
    if (valid && code !== current) void save(code);
  }} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    event.preventDefault();
    if (!busy) cancel();
  }}>
    <label>Code SFI
      <input autoFocus autoComplete="off" spellCheck={false} placeholder="803.001" value={draft} disabled={busy}
        onFocus={event => event.currentTarget.select()} aria-describedby={hint} aria-invalid={!!code && !valid}
        onChange={event => setDraft(event.target.value)} />
    </label>
    <small id={hint} aria-live="polite">
      {valid ? sfiFamily(code) : 'Saisissez un code comme 80, 803, 803.001 ou 803.001.001.'}
    </small>
    <div className="home-equipment__sfi">
      <button type="submit" className="sp-button sp-button--primary" disabled={busy || !valid || code === current}>
        Enregistrer
      </button>
      <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={cancel}>Annuler</button>
    </div>
    {manual && <button type="button" className="hv-text" disabled={busy} onClick={() => void save(null)}>
      {automatic ? 'Revenir au code automatique ' + automatic : 'Remettre dans « À classer »'}
    </button>}
  </form>;
}
