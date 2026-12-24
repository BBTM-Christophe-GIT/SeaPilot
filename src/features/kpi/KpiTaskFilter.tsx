export type TaskFilter = { hideCompleted: boolean; setHideCompleted: (checked: boolean) => void };

export function KpiTaskFilter({ hideCompleted, setHideCompleted }: TaskFilter) {
  return <label className="kpi-task-filter">
    <input type="checkbox" checked={hideCompleted} onChange={(event) => setHideCompleted(event.target.checked)} />
    Masquer les tâches à 100 %
  </label>;
}
