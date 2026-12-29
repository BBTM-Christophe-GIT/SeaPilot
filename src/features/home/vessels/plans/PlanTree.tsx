import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { VesselPlan } from './vesselPlanQueries';

export const uncategorized = 'Sans catégorie';
const page = 40;
const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });

export function compareCategories(a: string, b: string) {
  return Number(a === uncategorized) - Number(b === uncategorized) || collator.compare(a, b);
}

interface Props {
  plans: VesselPlan[];
  renderPlan(plan: VesselPlan): ReactNode;
}

function PlanBranch({ category, plans, renderPlan, open, onToggle }: Props & {
  category: string; open: boolean; onToggle(): void;
}) {
  const [limit, setLimit] = useState(page);
  return <li>
    <button className="hv-category" type="button" aria-expanded={open} onClick={onToggle}>
      <ChevronRight size={16} aria-hidden />
      <span>{category}</span><small>{plans.length}</small>
    </button>
    {open && <ul aria-label={category} className="hv-plan-list">
      {plans.slice(0, limit).map(plan => <li key={plan.plan_key}>{renderPlan(plan)}</li>)}
      {plans.length > limit && <li><button type="button" className="hv-text"
        onClick={() => setLimit(value => value + page)}>Afficher plus de plans ({plans.length - limit})</button></li>}
    </ul>}
  </li>;
}

export function PlanTree({ plans, renderPlan, readOnly, addButton }: Props & { readOnly: boolean; addButton: ReactNode }) {
  const [folded, setFolded] = useState<string[]>([]);
  const groups = new Map<string, VesselPlan[]>();
  for (const plan of plans) {
    const branch = groups.get(plan.category);
    if (branch) branch.push(plan);
    else groups.set(plan.category, [plan]);
  }
  const categories = [...groups.keys()].sort(compareCategories);
  const closed = categories.every(name => folded.includes(name));
  return <>
    <div className="hv-plan-summary">
      <span>{plans.length} plan{plans.length > 1 ? 's' : ''}{readOnly && ' · Lecture seule'}</span>
      {categories.length > 1 && <button className="hv-text" type="button"
        onClick={() => setFolded(closed ? [] : categories)}>{closed ? 'Tout déplier' : 'Tout replier'}</button>}
      {addButton}
    </div>
    {!plans.length ? <p>Aucun plan pour cette sélection.</p> : <ul className="hv-plan-tree" aria-label="Plans par catégorie">
      {categories.map(category => {
        const open = !folded.includes(category);
        return <PlanBranch key={category} category={category} plans={groups.get(category)!} renderPlan={renderPlan}
          open={open} onToggle={() => setFolded(open ? [...folded, category] : folded.filter(name => name !== category))} />;
      })}
    </ul>}
  </>;
}
