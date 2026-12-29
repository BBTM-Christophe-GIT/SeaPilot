import { Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { enteredSfiCode, sfiFamily, validSfiCode } from './equipmentSfi';
import { SfiPicker } from './SfiPicker';
import { useSfiCatalogue } from './useSfiCatalogue';

interface Props {
  automatic?: string;
  manual?: string;
  busy: boolean;
  onEdit(): void;
  onSave(code: string | null): Promise<boolean>;
}

export function EquipmentSfiField({ automatic, manual, busy, onSave, onEdit }: Props) {
  const [draft, setDraft] = useState<string>();
  const action = useRef<HTMLButtonElement>(null);
  const current = manual ?? automatic;
  const detailed = current && current.length > 2;
  const catalogue = useSfiCatalogue(draft !== undefined || !!detailed);
  const code = enteredSfiCode(draft ?? '');
  const valid = validSfiCode(code);
  const cancel = () => {
    setDraft(undefined);
    requestAnimationFrame(() => action.current?.focus());
  };
  const save = async (value: string | null) => {
    if (!busy && await onSave(value)) cancel();
  };

  if (draft === undefined) return <>
    {detailed && <strong aria-live="polite">
      {current} {catalogue === null ? '· Libellé indisponible' : catalogue && <span>{catalogue.labels[current] ?? 'Code personnalisé'}</span>}
    </strong>}
    <div className="home-equipment__sfi">
      <small>{current ? sfiFamily(current) : 'À classer'}</small>
      <button ref={action} type="button" className="hv-text" disabled={busy}
        onClick={() => { onEdit(); setDraft(current ?? ''); }}>
        <Pencil size={14} aria-hidden />{current ? 'Modifier le code SFI' : 'Attribuer un code SFI'}
      </button>
    </div>
  </>;

  return <form className="home-equipment__edit" onSubmit={event => {
    event.preventDefault();
    if (valid && code !== current) void save(code);
  }} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    event.preventDefault();
    if (!busy) cancel();
  }}>
    <SfiPicker catalogue={catalogue} value={draft} onChange={setDraft} busy={busy} />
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
