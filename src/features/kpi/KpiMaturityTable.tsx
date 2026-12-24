import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { memo } from 'react';
import { qhsePolicyOwnerLabel, qhsePolicyIndicatorIds, qhsePolicyIndicatorLabel, type QhsePolicyObjective } from '../qhsePolicy/qhsePolicyModel';
import { qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import { maturityLevelIndex, type KpiMaturityLevel, type KpiMaturityTask } from './kpiMaturity';

const secondary = 'sp-button sp-button--secondary';

export function RowActions({ label, onUp, onDown, onRemove, onEdit }: {
  label: string; onUp?: () => void; onDown?: () => void; onRemove?: () => void; onEdit?: () => void;
}) {
  return <div className="kpi-maturity-actions">
    {onEdit && <button className={secondary} type="button" aria-label={'Modifier ' + label} title="Modifier" onClick={onEdit}>
      <Pencil size={16} aria-hidden="true" />
    </button>}
    <button className={secondary} type="button" aria-label={'Monter ' + label} title="Monter" disabled={!onUp} onClick={onUp}>
      <ArrowUp size={16} aria-hidden="true" />
    </button>
    <button className={secondary} type="button" aria-label={'Descendre ' + label} title="Descendre" disabled={!onDown} onClick={onDown}>
      <ArrowDown size={16} aria-hidden="true" />
    </button>
    {onRemove && <button className={secondary} type="button" aria-label={'Supprimer ' + label} title="Supprimer" onClick={onRemove}>
      <Trash2 size={16} aria-hidden="true" />
    </button>}
  </div>;
}

export function LevelChecks({ item, level, canEdit, onChange, inline = false, autoDone = false }: {
  autoDone?: boolean;
  inline?: boolean;
  item: KpiMaturityTask; level: KpiMaturityLevel; canEdit: boolean; onChange: (patch: Partial<KpiMaturityTask>) => void;
}) {
  const Cell = inline ? 'div' : 'td';
  return <Cell className="kpi-maturity-level">
    <strong>{level.label}</strong>
    <div className="kpi-maturity-pair">
      {(['goals', 'done'] as const).map((field) => {
        const label = field === 'goals' ? 'Objectif' : 'Réalisé';
        const automatic = autoDone && field === 'done' && item.goals.includes(level.id);
        const checked = automatic || item[field].includes(level.id);
        return <label key={field}>
          <span>{label}</span>
          <input type="checkbox" checked={checked} disabled={!canEdit || automatic || (!inline && !item.task.trim() && !checked)}
            title={automatic ? 'Niveau validé automatiquement à 100 %' : undefined}
            aria-label={[label, level.label, item.task || item.category || 'Nouvelle tâche'].join(' · ')}
            onChange={(event) => {
              const input = event.currentTarget;
              const rowId = input.closest('tr')?.id;
              const filter = input.closest('fieldset')?.querySelector<HTMLInputElement>('.kpi-task-filter input');
              onChange({ [field]: checked ? item[field].filter((id) => id !== level.id) : [...item[field], level.id] });
              // A row can move to another level, or disappear when its last target is completed.
              if (rowId) requestAnimationFrame(() => {
                if (input.isConnected) return;
                const cell = document.getElementById(rowId)?.querySelector<HTMLInputElement>('[data-goal="' + level.id + '"]');
                if (!cell && document.activeElement === document.body) filter?.focus();
                cell?.focus({ preventScroll: true });
                cell?.scrollIntoView?.({ block: 'nearest' });
              });
            }}
            data-goal={field === 'goals' ? level.id : undefined} />
        </label>;
      })}
    </div>
  </Cell>;
}

interface TableProps {
  baseId: string;
  levels: KpiMaturityLevel[];
  tasks: KpiMaturityTask[];
  processNames: Map<string, string>;
  objectives: Map<string, QhsePolicyObjective>;
  progressByTask: Map<string, number | null>;
  axes: Map<string, string>;
  canEdit: boolean;
  currentCampaign: boolean;
  editing: string;
  onPilotFocus: (id: string) => void;
  onUpdate: (item: KpiMaturityTask, patch: Partial<KpiMaturityTask>) => void;
  onEdit: (id: string) => void;
  onMove: (item: KpiMaturityTask, other: KpiMaturityTask) => void;
  onRemove: (item: KpiMaturityTask, label: string) => void;
}

type RowProps = Omit<TableProps, 'processNames' | 'objectives' | 'progressByTask' | 'axes' | 'tasks' | 'editing'> & {
  item: KpiMaturityTask;
  progress: number | null;
  objective?: QhsePolicyObjective;
  axis?: string;
  processName: string;
  isEditing: boolean;
  previous?: KpiMaturityTask;
  next?: KpiMaturityTask;
};

// The full matrix can have hundreds of rows. Typing in one pilot field only updates that row and its neighbours.
const TaskRow = memo(function TaskRow({ item, baseId, levels, canEdit, processName, isEditing, previous, next, objective, axis, progress,
  onUpdate, onEdit, onMove, onRemove, onPilotFocus, currentCampaign }: RowProps) {
  const label = objective?.title || item.task || (item.category ? 'Catégorie à compléter · ' + item.category : 'Nouvelle tâche');
  return <tr id={baseId + '-row-' + item.id} className={isEditing ? 'is-editing' : ''}>
    <th scope="row">
      <small>{[processName, item.section, item.category].filter(Boolean).join(' · ')}</small>
      <strong>{label}</strong>
      {objective && <small className="kpi-maturity-status">
        {objective.archived || !axis ? 'Objectif archivé' : <>
          {axis} · {progress === null ? 'Progression indisponible' : qhsePolicyPercent(progress)}
          {qhsePolicyIndicatorIds(objective).map((id) => <span key={id}><br />{qhsePolicyIndicatorLabel(id)}</span>)}
        </>}
      </small>}
      {!objective && progress !== null && <small className="kpi-maturity-status">Niveaux réalisés · {qhsePolicyPercent(progress)}</small>}
    </th>
    <td className="kpi-maturity-pilot"><span>Pilote</span>{canEdit && !item.objectiveId
      ? <input aria-label={'Pilote de ' + label} value={item.pilot} list={baseId + '-pilots'}
        onFocus={() => onPilotFocus(item.id)} onBlur={() => onPilotFocus('')}
        placeholder="À préciser" onChange={(event) => onUpdate(item, { pilot: event.target.value })} />
      : (objective ? qhsePolicyOwnerLabel(objective) : item.pilot) || 'Non attribué'}</td>
    {levels.map((level) => <LevelChecks key={level.id} item={item} level={level} canEdit={canEdit}
      autoDone={currentCampaign && objective?.progress === 100 && progress === 100} onChange={(patch) => onUpdate(item, patch)} />)}
    {canEdit && <td><RowActions label={label} onEdit={() => onEdit(item.id)}
      onUp={previous && (() => onMove(item, previous))}
      onDown={next && (() => onMove(item, next))}
      onRemove={() => onRemove(item, label)} /></td>}
  </tr>;
});

export function KpiMaturityTable({ levels, tasks, processNames, editing, objectives, axes, progressByTask, ...props }: TableProps) {
  const groups = new Map<string, KpiMaturityTask[]>(levels.map(({ id }) => [id, []]));
  groups.set('', []);
  for (const task of tasks) {
    // Each task appears once, at its first target in validation order. All cells remain editable.
    const first = levels[maturityLevelIndex(levels, task)];
    groups.get(first?.id ?? '')!.push(task);
  }
  return <div className={'kpi-maturity-table' + (levels.length > 3 ? ' is-wide' : '')}>
    <table aria-label="Matrice de maturité">
      <thead><tr>
        <th scope="col">Tâche · Objectif de la politique</th><th scope="col" className="kpi-maturity-pilot">Pilote</th>
        {levels.map((level) => <th scope="col" key={level.id}>{level.label}
          <div className="kpi-maturity-pair"><span>Objectif</span><span>Réalisé</span></div>
        </th>)}
        {props.canEdit && <th className="kpi-maturity-commands" scope="col">Actions</th>}
      </tr></thead>
      {[...levels, { id: '', label: 'Sans niveau' }].map(({ id, label }) => {
        const rows = groups.get(id)!;
        if (!rows.length) return null;
        return <tbody key={id} aria-label={label}>
          <tr className="kpi-maturity-group">
            <th scope="rowgroup" colSpan={levels.length + (props.canEdit ? 3 : 2)}>
              {label} <span>· {rows.length} ligne{rows.length > 1 ? 's' : ''}</span>
            </th>
          </tr>
          {rows.map((item, index) => {
            const objective = item.objectiveId ? objectives.get(item.objectiveId) : undefined;
            return <TaskRow key={item.id} {...props} levels={levels} item={item}
            objective={objective} axis={objective && axes.get(objective.processId)} progress={progressByTask.get(item.id) ?? null}
            processName={processNames.get(item.processId) ?? 'Processus à réaffecter'}
            previous={rows[index - 1]} next={rows[index + 1]} isEditing={editing === item.id} />;
          })}
        </tbody>;
      })}
    </table>
  </div>;
}
