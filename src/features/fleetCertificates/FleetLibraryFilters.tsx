import { Building2, Filter, Search, Ship, SlidersHorizontal, Warehouse } from 'lucide-react';
import { useId, useState } from 'react';
import type { FleetNavigatorLibrary } from '../fleet/FleetPage';

const kinds = [
  { key: 'vessel', label: 'Navires', icon: Ship },
  { key: 'office', label: 'Bureaux', icon: Building2 },
  { key: 'quay', label: 'Quais', icon: Warehouse },
] as const;
const filters = [
  { key: 'all', label: 'Tous' },
  { key: 'expired', label: 'Échus' },
  { key: 'upcoming', label: 'À venir' },
  { key: 'actions', label: 'Avec actions' },
] as const;

export type FleetLibraryStatus = typeof filters[number]['key'];

interface Props {
  registry?: FleetNavigatorLibrary;
  search: string;
  status: FleetLibraryStatus;
  onSearch: (term: string) => void;
  onStatus: (status: FleetLibraryStatus) => void;
  onClearScope: () => void;
}

export function FleetLibraryFilters({ registry, search, status, onSearch, onStatus, onClearScope }: Props) {
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();
  const kindLabel = kinds.find(kind => kind.key === registry?.kind)?.label;
  return <div className={registry ? 'fcx-library-controls fcx-combined-filters' : 'fcx-library-controls'}>
    <label>
      <Search size={16} aria-hidden="true" />
      <input type={registry ? 'search' : 'text'} value={search} onChange={event => onSearch(event.target.value)}
        aria-label={registry ? 'Rechercher un navire ou un document' : 'Rechercher dans la bibliothèque documentaire'}
        placeholder={registry ? 'Navire, document, référence…' : 'Rechercher un certificat, un navire…'} />
    </label>
    {registry && <button className="sp-button sp-button--secondary fcx-kinds-toggle" type="button"
      aria-label="Filtrer les actifs" aria-expanded={expanded} aria-controls={expanded ? controlsId : undefined} onClick={() => setExpanded(!expanded)}>
      <SlidersHorizontal size={15} aria-hidden="true" />{kindLabel}{registry.includeArchived ? ' + retirés' : ''}
    </button>}
    {registry && expanded && <section className="fcx-kind-options" id={controlsId}>
      <nav className="fleet-kind-tabs" aria-label="Types d’actifs">
        {kinds.map(({ key, label, icon: Icon }) => <button key={key} type="button" aria-pressed={registry.kind === key}
          className={registry.kind === key ? 'is-active' : ''} onClick={() => registry.chooseKind(key)}>
          <Icon size={15} aria-hidden="true" />{label}
        </button>)}
      </nav>
      <label className="fcx-select-all"><input type="checkbox" checked={registry.includeArchived}
        onChange={event => {
          registry.setIncludeArchived(event.target.checked);
          if (!event.target.checked) onClearScope();
        }} />Afficher les éléments retirés</label>
    </section>}
    <div role="group" aria-label="Filtrer la bibliothèque">
      {!registry && <Filter size={16} aria-hidden="true" />}
      {filters.map(({ key, label }) => <button key={key} type="button" aria-pressed={status === key}
        className={status === key ? 'active' : ''} onClick={() => onStatus(key)}>{label}</button>)}
    </div>
  </div>;
}
