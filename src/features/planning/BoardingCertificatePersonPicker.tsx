import { ChevronDown, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { normalizePlanningText } from './planningModel';
import type { CertificatePerson } from './boardingCertificatePeople';

interface PersonPickerProps {
  people: CertificatePerson[];
  selected?: CertificatePerson;
  onChange: (id: number | null) => void;
  disabled: boolean;
}

export function BoardingCertificatePersonPicker({ people, selected, onChange, disabled }: PersonPickerProps) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const keywords = query.split(/\s+/).map(normalizePlanningText).filter(Boolean);
  const matches = people.filter(person => keywords.every(word => person.searchText.includes(word)));
  const active = matches[index];

  useLayoutEffect(() => {
    if (open) list.current?.children[index]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, index, query]);

  function show() {
    setOpen(true);
    setIndex(Math.max(0, matches.findIndex(person => person.id === selected?.id)));
  }

  function choose(person: CertificatePerson) {
    onChange(person.id);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className="boarding-person">
      <label htmlFor={id}>Marin</label>
      <div className="boarding-person-control">
        <Search aria-hidden="true" size={16} />
        <input
          aria-activedescendant={open && active ? id + '-' + active.id : undefined}
          aria-autocomplete="list"
          aria-controls={id + '-list'}
          aria-expanded={open}
          autoComplete="off"
          disabled={disabled}
          id={id}
          onBlur={() => setOpen(false)}
          onChange={event => {
            if (selected) onChange(null);
            setQuery(event.target.value);
            setIndex(0);
            setOpen(true);
          }}
          onClick={event => {
            if (!open) show();
            if (selected) event.currentTarget.select();
          }}
          onFocus={event => {
            show();
            event.currentTarget.select();
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              setQuery('');
            } else if (event.key === 'Enter' && open) {
              event.preventDefault();
              if (active) choose(active);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!open) return show();
              const next = Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
              setIndex(next);
            }
          }}
          placeholder="Nom, prénom ou numéro de marin"
          required
          role="combobox"
          type="text"
          value={selected?.label ?? query}
        />
        <ChevronDown aria-hidden="true" size={16} />
      </div>
      {open ? (
        <ul aria-label="Marins" id={id + '-list'} ref={list} role="listbox">
          {matches.map(person => (
            <li
              aria-selected={person.id === selected?.id}
              className={person === active ? 'is-active' : undefined}
              id={id + '-' + person.id}
              key={person.id}
              onClick={() => choose(person)}
              onMouseDown={event => event.preventDefault()}
              role="option"
            >{person.label}</li>
          ))}
          {!matches.length ? <li role="presentation"><span role="status">Aucun marin trouvé.</span></li> : null}
        </ul>
      ) : null}
    </div>
  );
}
