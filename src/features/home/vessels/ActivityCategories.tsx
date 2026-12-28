import { Bell, ChevronRight, ClipboardCheck, Fuel } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { layers, type Activity } from './vesselActivity';

// Lifting accessories and towing lines share a permission and a 3D filter,
// but an inspection of lifting gear is not an alarm on a winch.
export const categoryLabels = { ...layers, liftingGear: 'Accessoires de levage' };
export type Category = keyof typeof categoryLabels;
type Severity = Exclude<Activity['tone'], 'info'>;
type Group = { rows: Activity[]; danger: number; warning: number; info: number };
export type ResourceFilter = { category: Category; tone: Severity };

export function activityCategory(item: Activity): Category {
  return item.layer === 'winch' && item.to.startsWith('/modules/lifting/apparaux') ? 'liftingGear' : item.layer;
}

// Count the authorized, filtered activities once, before pagination or 3D placement.
export function groupActivities(items: Activity[]) {
  const groups = new Map<Category, Group>();
  for (const item of items) {
    const category = activityCategory(item);
    let group = groups.get(category);
    if (!group) {
      group = { rows: [], danger: 0, warning: 0, info: 0 };
      groups.set(category, group);
    }
    group.rows.push(item);
    group[item.tone]++;
  }
  return groups;
}

export function alertCount(count: number, tone?: Severity) {
  const color = tone === 'danger' ? ' rouge' : tone === 'warning' ? ' orange' : '';
  return count + (count > 1 ? ' alertes' : ' alerte') + color + (count > 1 && tone === 'danger' ? 's' : '');
}

function Badge({ tone, count }: { tone: Severity; count: number }) {
  return <span className={'hv-alarm is-' + tone} aria-hidden="true"><Bell size={13} />{count}</span>;
}

export function AlertBadges({ danger, warning }: Pick<Group, 'danger' | 'warning'>) {
  return <>
    {danger > 0 && <Badge tone="danger" count={danger} />}
    {warning > 0 && <Badge tone="warning" count={warning} />}
  </>;
}

type RenderRows = (rows: Activity[]) => ReactNode;

export function ActivityCategories({ groups, expanded, onToggle, renderRows }: {
  groups: Map<Category, Group>;
  expanded?: Category | null;
  onToggle: (category: Category | null) => void;
  renderRows: RenderRows;
}) {
  return Array.from(groups, ([category, group]) => {
    const open = expanded === undefined ? groups.size === 1 : expanded === category;
    const { danger, warning, info } = group;
    const total = danger + warning;
    const InfoIcon = category === 'permits' ? ClipboardCheck : Fuel;
    const count = [
      danger && warning && alertCount(total), danger && alertCount(danger, 'danger'), warning && alertCount(warning, 'warning'),
      info && (category === 'permits' ? info + ' permis' : info + (info === 1 ? ' soute sans alerte' : ' soutes sans alerte')),
    ].filter(Boolean).join(' · ');
    return <Fragment key={category}>
      <button type="button" className="hv-category" aria-expanded={open}
        aria-label={categoryLabels[category] + ' · ' + count} onClick={() => onToggle(open ? null : category)}>
        <ChevronRight size={16} aria-hidden="true" />
        <span>{categoryLabels[category]}{danger > 0 && warning > 0 && <small>{alertCount(total)}</small>}</span>
        <AlertBadges danger={danger} warning={warning} />
        {info > 0 && <span className="hv-alarm is-info"><InfoIcon size={14} />{info}</span>}
      </button>
      {open && renderRows(group.rows)}
    </Fragment>;
  });
}

export function ResourceRow({ category, group, filter, onFilter, renderRows, children, locate }: {
  category: Category;
  group?: Group;
  filter?: ResourceFilter;
  onFilter: (filter?: ResourceFilter) => void;
  renderRows: RenderRows;
  children: ReactNode;
  locate?: ReactNode;
}) {
  const active = filter?.category === category ? filter.tone : undefined;
  return <>
    <div className="hv-resource">
      {children}
      {group && (['danger', 'warning'] as const).map(tone => group[tone] > 0 && (
        <button type="button" key={tone} className="hv-resource-count" aria-expanded={active === tone}
          aria-label={categoryLabels[category] + ' · ' + alertCount(group[tone], tone)}
          title={alertCount(group[tone], tone)} onClick={() => onFilter(active === tone ? undefined : { category, tone })}>
          <Badge tone={tone} count={group[tone]} />
        </button>
      ))}
      {locate}
    </div>
    {active && group && renderRows(group.rows.filter(item => item.tone === active))}
  </>;
}
