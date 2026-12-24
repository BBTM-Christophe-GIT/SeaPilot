import { Fragment, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { hiddenTasksLabel, kpiObjectiveIndicatorLines, kpiObjectiveLevelGroups, kpiProcessIndicatorIds, type KpiProcessReport } from './kpiProcessReport';
import type { QhseReportOptions } from './qhseReportData';

type PrintSettings = Pick<QhseReportOptions, 'kpiIndicatorIds' | 'kpiObjectiveComments'>;

export function KpiPrintDialog({ report, options, onClose, onApply }: {
  report: KpiProcessReport; options: QhseReportOptions; onClose: () => void; onApply: (value: PrintSettings) => void;
}) {
  const processes = report.processes.filter((process) => !options.kpiProcessIds || options.kpiProcessIds.includes(process.id));
  const [id, setId] = useState(processes[0]?.id);
  const process = processes.find((p) => p.id === id) ?? processes[0];
  const [selected, setSelected] = useState(() => options.kpiIndicatorIds ? new Set(options.kpiIndicatorIds) : kpiProcessIndicatorIds(report.processes));
  const [comments, setComments] = useState(options.kpiObjectiveComments ?? {});
  if (!process) return null;
  const included = kpiProcessIndicatorIds(processes, selected);
  const count = process.indicators.filter((item) => selected.has(item.id)).length;
  function select(ids: string[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }
  function apply() {
    onApply({ kpiIndicatorIds: [...selected], kpiObjectiveComments: Object.fromEntries(
      Object.entries(comments).filter(([, text]) => text.trim()),
    ) });
  }

  return <AppDialog size="xl" title="Indicateurs et commentaires" onClose={onClose} footer={<>
    <button type="button" className="sp-button sp-button--secondary" onClick={onClose}>Annuler</button>
    <button type="button" className="sp-button sp-button--primary" onClick={apply}>Appliquer au PDF</button>
  </>}>
    <div className="kpi-print">
      <label>Processus <select value={process.id} onChange={(e) => setId(e.target.value)}>
        {processes.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <p>{report.year} · {report.scope}. Les choix et les commentaires concernent les pages de processus de ce rapport. Le score reste calculé sur toutes les cibles actives.</p>
      <div className="kpi-print-columns" key={process.id}>
        <section>
          <h3>Objectifs de la direction</h3>
          {process.hiddenTaskCount ? <p>{hiddenTasksLabel(process.hiddenTaskCount, process.pilotFiltered)}</p>
            : !process.objectives.length && <p>Aucun objectif pour ce processus.</p>}
          {kpiObjectiveLevelGroups(process.objectives).map(({ level, label, objectives }) => <Fragment key={level?.index ?? 'other'}>
            {label && <h4>{label}</h4>}
            {objectives.map((item) => <label key={item.id}>{item.title}
              {kpiObjectiveIndicatorLines(item, included).map(({ id, text }) => <small key={id}>{text}</small>)}
              <textarea rows={3} placeholder="Commentaire facultatif" aria-label={'Commentaire · ' + item.title}
                value={comments[item.id] ?? ''} onChange={(e) => setComments({ ...comments, [item.id]: e.target.value })} />
            </label>)}
          </Fragment>)}
        </section>
        <section>
          <h3>Indicateurs · {count}/{process.indicators.length}</h3>
          <div className="kpi-print-controls">{[true, false].map((check) => <button type="button" key={String(check)}
            className="sp-button sp-button--secondary" onClick={() => select(process.indicators.map((item) => item.id), check)}>
            {check ? 'Tout cocher' : 'Tout décocher'}</button>)}</div>
          {process.indicators.map((item, index, list) => <div key={item.id}>
            {item.category && list[index - 1]?.category !== item.category && <h4>{item.category}</h4>}
            <label><input type="checkbox" checked={selected.has(item.id)} onChange={(e) => select([item.id], e.target.checked)} />
              <span>{item.label}</span><small>{item.value ?? '—'}</small>
            </label>
          </div>)}
        </section>
      </div>
    </div>
  </AppDialog>;
}
