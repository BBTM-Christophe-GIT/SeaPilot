import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { enteredSfiCode, sfiFamily, validSfiCode } from './equipmentSfi';

type Catalogue = typeof import('./sfi/catalogue');
const pageSize = 40;

export function SfiPicker({ value, onChange, busy }: {
  value: string; onChange(value: string): void; busy: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>();
  const [open, setOpen] = useState(true);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);
  const [limit, setLimit] = useState(pageSize);
  const code = enteredSfiCode(value);
  const valid = validSfiCode(code);
  const label = valid ? catalogue?.labels[code] : undefined;
  const results = useMemo(() => catalogue?.findSfiCodes(filtering ? value : '', filtering ? undefined : code) ?? [],
    [catalogue, value, code, filtering]);
  const expanded = open && !busy && !!catalogue && results.length > 0;

  useEffect(() => {
    let mounted = true;
    void import('./sfi/catalogue').then(data => { if (mounted) setCatalogue(data); })
      .catch(() => { if (mounted) setCatalogue(null); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (expanded && active >= 0) list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active, expanded]);

  useEffect(() => {
    if (expanded) list.current?.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded]);

  function resetList() {
    if (list.current) list.current.scrollTop = 0;
    setActive(-1);
    setLimit(pageSize);
  }

  function choose(selected: string) {
    onChange(selected);
    setFiltering(false);
    resetList();
    input.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      resetList();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const next = event.key === 'ArrowDown' ? Math.min(active + 1, results.length - 1) : Math.max(0, active - 1);
      setActive(next);
      if (next >= limit) setLimit(limit + pageSize);
    } else if (event.key === 'Enter' && expanded && (active >= 0 || !valid)) {
      event.preventDefault();
      choose(results[Math.max(0, active)]);
    }
  }

  return <div className="home-sfi">
    <label htmlFor={id}>Code SFI</label>
    <div className="home-sfi__control">
      <Search size={16} aria-hidden />
      <input id={id} ref={input} role="combobox" autoFocus autoComplete="off" spellCheck={false}
        placeholder="Code ou mot-clé…" value={value} disabled={busy}
        aria-expanded={expanded} aria-autocomplete="list" aria-describedby={id + '-hint'}
        aria-controls={expanded ? id + '-list' : undefined}
        aria-activedescendant={expanded && active >= 0 ? id + '-' + active : undefined}
        onFocus={event => { event.currentTarget.select(); setOpen(true); }}
        onClick={() => setOpen(true)} onBlur={event => {
          // Collapsing the list on pointer-down would move the form buttons before the click.
          if (event.currentTarget.form?.contains(event.relatedTarget)) return;
          setOpen(false);
          resetList();
        }}
        onKeyDown={navigate} onChange={event => {
          onChange(event.target.value);
          setFiltering(true);
          resetList();
          setOpen(true);
        }} />
      <button type="button" disabled={busy} tabIndex={-1} aria-label={expanded ? 'Masquer les codes' : 'Afficher les codes'}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          input.current?.focus();
          resetList();
          setOpen(!expanded);
        }}><ChevronDown size={17} aria-hidden /></button>
    </div>
    {expanded && <div className="home-sfi__options" ref={list} id={id + '-list'} role="listbox" aria-label="Codes SFI"
      onScroll={event => {
        const el = event.currentTarget;
        if (limit < results.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 80) setLimit(limit + pageSize);
      }}>
      {results.slice(0, limit).map((item, index) => <div key={item} role="option" aria-selected={item === code}
        aria-label={item + ' ' + catalogue.labels[item]}
        aria-posinset={index + 1} aria-setsize={results.length} className={index === active ? 'is-active' : undefined}
        id={id + '-' + index} onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>
        <strong>{item}</strong><span>{catalogue.labels[item]}</span>
      </div>)}
    </div>}
    <small id={id + '-hint'} aria-live="polite">
      {catalogue === null ? 'Liste indisponible. Vous pouvez saisir le code manuellement.'
        : !catalogue ? 'Chargement des codes…'
        : label ? label
        : valid ? sfiFamily(code) + ' · Code personnalisé'
        : results.length ? results.length.toLocaleString('fr-FR') + (results.length === 1 ? ' code' : ' codes')
        : 'Aucun résultat. Essayez un autre mot ou saisissez un code comme 803.001.'}
    </small>
  </div>;
}
