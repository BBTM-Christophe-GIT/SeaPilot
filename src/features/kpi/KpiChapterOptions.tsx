import { BREVET_REPORT_CHOICES } from './qhseBrevetReport';
import type { QhseReportOptions } from './qhseReportData';
import type { RadarReport } from './qhseRadarReport';

interface Props {
  value: QhseReportOptions;
  disabled: boolean;
  onChange(options: QhseReportOptions): void;
}

export function BrevetOptions({ value, disabled, onChange, canReadMedical = true }: Props & { canReadMedical?: boolean }) {
  const choices = BREVET_REPORT_CHOICES.filter(({ id }) => canReadMedical || id !== 'conformite');
  const ids = value.brevetIds?.filter((id) => choices.some((item) => item.id === id)) ?? choices.map(({ id }) => id);
  return <fieldset className="kpi-chapter-settings" disabled={disabled}>
    <legend>Diagrammes à inclure sur une page</legend>
    {choices.map(({ id, label }) => <label key={id}>
      <input type="checkbox" checked={ids.includes(id)} disabled={ids.length === 1 && ids.includes(id)}
        onChange={(event) => onChange({ ...value, brevetIds: event.target.checked ? [...ids, id] : ids.filter((item) => item !== id) })} />
      {label}
    </label>)}
    <label className="kpi-comment">Commentaire général (facultatif)
      <textarea rows={3} maxLength={600} value={value.brevetComment ?? ''}
        onChange={(event) => onChange({ ...value, brevetComment: event.target.value })} />
    </label>
    <small>Les effectifs et les échéances reflètent la situation du jour. L’évolution suit les années choisies.</small>
  </fieldset>;
}

export function RadarOptions({ value, disabled, onChange, radar, included }: Props & { radar?: RadarReport; included: boolean }) {
  const comments = value.radarComments ?? {};
  return <fieldset className="kpi-chapter-settings" disabled={disabled}>
    <legend>Une page par année</legend>
    <label>Évolution mensuelle
      <select value={value.radarChart ?? 'bar'} onChange={(event) => onChange({ ...value, radarChart: event.target.value === 'bar' ? 'bar' : 'line' })}>
        <option value="bar">Histogrammes</option><option value="line">Courbes</option>
      </select>
    </label>
    <small>La dernière année sélectionnée reprend les processus KPI. Les autres années et les graphiques mensuels présentent les axes techniques, tous projets confondus.</small>
    {!included ? <p>Cochez le radar pour personnaliser ses chapitres.</p> : !radar ? <p>Lecture des chapitres…</p> :
      radar.years.map((year) => <details key={year.year} open={radar.years.length === 1 || undefined}>
        <summary>{year.year} · Commentaires facultatifs</summary>
        {[{ key: 'radar', label: 'Radar' }, ...year.axes].map(({ key, label }, index) => {
          const id = year.year + ':' + key;
          return <label className="kpi-comment" key={id}>{index + 1}. {label}
            <textarea rows={2} maxLength={index === 0 ? 240 : 120} value={comments[id] ?? ''}
              placeholder="Sans commentaire" onChange={(event) => onChange({ ...value, radarComments: { ...comments, [id]: event.target.value } })} />
          </label>;
        })}
      </details>)}
  </fieldset>;
}
