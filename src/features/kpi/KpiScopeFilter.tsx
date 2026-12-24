import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, type Ref } from 'react';

export function ScopeFilter<Id extends number | string>({ label, summary, items, selected, onChange, summaryRef, required = false, disabled = false }: {
  label: string; summary: string; items: Array<{ id: Id; label: string }>; selected: Id[]; onChange(ids: Id[]): void;
  required?: boolean; disabled?: boolean; summaryRef?: Ref<HTMLElement>;
}) {
  const filter = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      if (filter.current?.open && !filter.current.contains(event.target as Node)) filter.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('focusin', close); };
  }, []);
  return <details className="kpi-scope-filter" ref={filter} onKeyDown={(event) => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}><summary ref={summaryRef} title={summary}><span>{label}</span><strong>{summary}</strong><ChevronDown size={14} /></summary>
    <fieldset aria-label={label === 'Pilotes' ? 'Filtrer par pilote' : `${label} des indicateurs et rapports QHSE`} disabled={disabled}>
      {!required && <label><input type="checkbox" checked={!selected.length} onChange={() => onChange([])} />{label === 'Pilotes' ? 'Tous les pilotes' : label === 'Navires' ? 'Tous les navires' : 'Tous les projets'}</label>}
      {items.map((item) => <div key={item.id} className="kpi-scope-choice"><label><input type="checkbox" checked={selected.includes(item.id)} disabled={required && selected.length === 1 && selected[0] === item.id}
        onChange={(event) => onChange(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />{item.label}</label>
        {required && <button type="button" className="kpi-only" aria-label={'Uniquement ' + item.label}
          onClick={() => { onChange([item.id]); if (filter.current) filter.current.open = false; }}>Uniquement</button>}
      </div>)}
      {!items.length && <p>Aucun choix accessible.</p>}
    </fieldset></details>;
}

export type PilotSelection = { selected: string[]; onChange(keys: string[]): void };

export function PilotFilter({ options, selected, onChange, summaryRef, disabled }: PilotSelection & {
  options: { key: string; label: string }[]; summaryRef?: Ref<HTMLElement>; disabled?: boolean;
}) {
  const items = options.map(({ key, label }) => ({ id: key, label }));
  // A pilot can lose their last task during editing. Keep the selection removable.
  for (const id of selected) {
    if (!items.some((item) => item.id === id)) items.push({ id, label: 'Pilote sans tâche' });
  }
  const summary = selected.length === 1 ? items.find(({ id }) => id === selected[0])!.label
    : selected.length ? selected.length + ' sélectionnés' : 'Tous les pilotes';
  return <ScopeFilter label="Pilotes" summary={summary} items={items} selected={selected}
    onChange={onChange} summaryRef={summaryRef} disabled={disabled} />;
}
