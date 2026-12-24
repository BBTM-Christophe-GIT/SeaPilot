import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronDown, FileDown, Link2, ListChecks, Pencil, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { qhsePolicyOwnerLabel, type QhsePolicyObjective, type QhsePolicyObjectiveDraft, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { ObjectiveEditor } from '../qhsePolicy/QhsePolicyPage';
import { qhsePolicyDate, qhsePolicyError, qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import { saveQhsePolicyObjective } from '../qhsePolicy/qhsePolicyQueries';
import { formatKpiTarget, kpiAttainment } from './kpiProcessScores';
import type { KpiOrganization } from './kpiOrganization';
import { hiddenTasksLabel, kpiObjectiveIndicatorLines, kpiObjectiveLevelGroups, type KpiProcess, type KpiProcessReport } from './kpiProcessReport';
import { KpiMaturityGauge } from './KpiMaturityGauge';
import { KpiTaskFilter, type TaskFilter } from './KpiTaskFilter';

const count = (n: number, label: string) => `${n} ${label}${n > 1 ? 's' : ''}`;

interface Editor {
  processId: string;
  taskId?: string;
  objective?: QhsePolicyObjective;
  initialIndicatorId?: string;
}

function TargetDetail({ item }: { item: KpiProcess['indicators'][number] }) {
  if (item.target == null || item.weight == null || !item.direction) return <small>Sans cible</small>;
  const rule = { target: item.target, direction: item.direction, weight: item.weight };
  const achievement = kpiAttainment(item.numericValue, rule);
  return <small className="kpi-target-detail">Cible {formatKpiTarget(item.id, rule)} · Poids {item.weight.toLocaleString('fr-FR')}
    {achievement !== null && ' · Atteinte ' + qhsePolicyPercent(achievement)}
  </small>;
}

function ProcessCard({ process, canEdit, onEdit, expanded, onToggle, policy, onOpenTask, onOpenProcess }: {
  process: KpiProcess; canEdit: boolean; onEdit: (editor: Editor) => void;
  expanded: boolean; onToggle: () => void; policy?: QhsePolicySnapshot | null;
  onOpenTask?: (id: string) => void;
  onOpenProcess?: (id: string) => void;
}) {
  const panelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const { label, score, indicators, objectives, maturity, hiddenTaskCount = 0 } = process;
  const objectiveCount = hiddenTaskCount
    ? count(objectives.length, 'objectif') + ' sur ' + (objectives.length + hiddenTaskCount)
    : count(objectives.length, 'objectif');
  const total = indicators.length;
  const groups = new Map<string, typeof indicators>();
  for (const item of indicators) {
    const category = item.category ?? 'Autres indicateurs';
    const list = groups.get(category) ?? [];
    list.push(item);
    groups.set(category, list);
  }
  function renderObjective(item: KpiProcess['objectives'][number]) {
    const objective = policy?.objectives.find(({ id }) => id === item.id);
    const links = kpiObjectiveIndicatorLines(item);
    const { taskId } = item;
    const details = taskId && objective && [
      objective.ownerLabel && (objective.additionalOwners?.length ? 'Pilotes · ' : 'Pilote · ') + qhsePolicyOwnerLabel(objective),
      objective.dueOn && 'Échéance le ' + qhsePolicyDate(objective.dueOn),
    ].filter(Boolean).join(' · ');
    return <article key={item.id} className="kpi-objective">
      <div><strong>{item.title}</strong><b>{qhsePolicyPercent(item.progress)}</b></div>
      {details && <p>{details}</p>}
      {links.length ? <ul className="kpi-objective-links" aria-label="Indicateurs liés">
        {links.map(({ id, text }) => <li key={id}><Link2 size={16} aria-hidden="true" /> {text}</li>)}
      </ul> : <p>Aucun indicateur lié</p>}
      {taskId && onOpenTask && <button className="sp-button sp-button--secondary" type="button"
        aria-label={(canEdit ? 'Modifier la tâche · ' : 'Ouvrir dans la matrice · ') + item.title} onClick={() => onOpenTask(taskId)}>
        {canEdit ? <><Pencil size={16} aria-hidden="true" />Modifier la tâche</>
          : <><ListChecks size={16} aria-hidden="true" />Ouvrir dans la matrice</>}
      </button>}
      {canEdit && objective && !(taskId && onOpenTask) && <button className="sp-button sp-button--secondary" type="button"
        aria-label={`Modifier l’objectif et ${links.length > 1 ? 'ses indicateurs' : 'son indicateur'} · ${item.title}`}
        onClick={() => onEdit({ processId: process.id, objective, taskId })}>
        <Pencil size={15} aria-hidden="true" />{links.length > 1 ? 'Modifier les liens' : links.length ? 'Modifier le lien' : 'Lier un indicateur'}
      </button>}
    </article>;
  }
  function toggleDetails() {
    onToggle();
    requestAnimationFrame(() => {
      const button = toggle.current;
      if (!button) return;
      const bounds = button.getBoundingClientRect();
      if (bounds.top < 60 || (!expanded && bounds.bottom + 220 > window.innerHeight)) {
        button.scrollIntoView?.({ block: 'start' });
      }
    });
  }
  return <article className={`sp-panel kpi-process-card${expanded ? ' is-expanded' : ''}`}>
    <h3>
      <button type="button" className="kpi-process-toggle" ref={toggle} aria-expanded={expanded} aria-controls={panelId} onClick={toggleDetails}
        aria-label={[label, score !== null && qhsePolicyPercent(score), process.scoreLabel,
          objectiveCount, count(total, 'indicateur'), 'Maturité ' + (maturity?.current?.label ?? maturity?.label ?? 'indisponible'),
          maturity?.current && qhsePolicyPercent(maturity.current.percent),
          maturity?.current && `${maturity.current.done} sur ${maturity.current.total}`].filter(Boolean).join(' · ')}>
        <KpiMaturityGauge maturity={maturity} />
        <span className="kpi-process-summary">
          <span className="kpi-process-name"><strong>{label}</strong>
            <small>{policy && objectiveCount + ' · '}{count(total, 'indicateur')}</small>
          </span>
          <span className="kpi-process-score"><b>{score === null ? '—' : qhsePolicyPercent(score)}</b><small>{process.scoreLabel}</small></span>
          <ChevronDown className="kpi-process-chevron" size={18} aria-hidden="true" />
          <span className={`kpi-process-meter${score === 100 ? ' is-complete' : ''}`} aria-hidden="true">
            {score !== null && <span style={{ width: score + '%' }} />}
          </span>
          {policy && !expanded && <span className="kpi-process-objective-title">
            {objectives.length ? <>
              <span>{objectives[0].title}{objectives.length > 1 && ` (+${objectives.length - 1})`}</span>
            </> : hiddenTaskCount ? hiddenTasksLabel(hiddenTaskCount, process.pilotFiltered) : 'Aucun objectif défini'}
          </span>}
        </span>
      </button>
    </h3>
    <div hidden={!expanded} id={panelId}>
      {expanded && <div className="kpi-process-detail">
        <section>
          <div className="kpi-objective-header">
            <h4>Objectifs de la politique</h4>
            {onOpenProcess && (hiddenTaskCount > 0 || objectives.some((item) => item.taskId)) && <button type="button"
              className="sp-button sp-button--secondary" aria-label={'Suivi et PDF · ' + label} onClick={() => onOpenProcess(process.id)}>
              <FileDown size={16} aria-hidden="true" />Suivi et PDF
            </button>}
          </div>
          {hiddenTaskCount > 0 && <p>{hiddenTasksLabel(hiddenTaskCount, process.pilotFiltered)}</p>}
          {!objectives.length && !hiddenTaskCount && <p>{policy ? 'Aucun objectif affecté à cette date.' : 'Objectifs indisponibles pour ce périmètre.'}</p>}
          {kpiObjectiveLevelGroups(objectives).map(({ level, label: heading, objectives: items }) => {
            // Map the midpoint of each configured level to one of the gauge's three sectors.
            const band = level && level.index >= 0 && maturity
              ? 1 + Math.floor((level.index + .5) * 3 / maturity.levelCount) : undefined;
            return <div key={level ? 'level:' + level.id : 'policy'} className="kpi-objective-group" data-maturity-band={band}>
              {heading && <div className="kpi-objective-heading">
                <h5>{heading}</h5><span>{count(items.length, level ? 'tâche' : 'objectif')}</span>
              </div>}
              {items.map(renderObjective)}
            </div>;
          })}
          {canEdit && <button type="button" className="sp-button sp-button--secondary"
            onClick={() => onEdit({ processId: process.id })}>
            <Plus size={16} aria-hidden="true" />Ajouter un objectif
          </button>}
        </section>
        <section>
          <h4>Indicateurs du processus</h4>
          {!indicators.length && <p>Aucun indicateur disponible pour ce processus.</p>}
          {Array.from(groups, ([id, list]) => <div className="kpi-indicator-group" key={id}>
            <h5>{id}</h5>
            <dl>{list.map((item) => <div key={item.id}>
              <dt>{item.label}<TargetDetail item={item} />{item.detail && <small>{item.detail}</small>}</dt>
              <dd>{item.value ?? '—'}</dd>
              {canEdit && <button className="sp-button sp-button--secondary" type="button"
                aria-label={`Créer un objectif lié à ${item.label}`} title="Créer un objectif lié à cet indicateur"
                onClick={() => onEdit({ processId: process.id, initialIndicatorId: item.id })}>
                <Plus size={16} aria-hidden="true" />
              </button>}
            </div>)}</dl>
          </div>)}
        </section>
      </div>}
    </div>
  </article>;
}

export function KpiProcessCards({ client, report, policy, onSaved, currentYear, organization, saveOrganization, onOpenTask, onOpenProcess, taskFilter }: {
  taskFilter?: TaskFilter;
  organization: KpiOrganization; saveOrganization?: (config: KpiOrganization) => Promise<void>;
  client: SupabaseClient; report?: KpiProcessReport; policy?: QhsePolicySnapshot | null;
  onSaved: () => void; currentYear: number;
  onOpenTask?: (id: string) => void;
  onOpenProcess?: (id: string) => void;
}) {
  const [params] = useSearchParams();
  const requested = params.get('process');
  const [expanded, setExpanded] = useState<string[]>(() => requested ? [requested] : []);
  const initialTarget = useRef<HTMLDivElement>(null);
  const targetAvailable = !!requested && report?.processes.some((item) => item.id === requested);
  const focused = useRef(false);
  useEffect(() => {
    if (!targetAvailable || focused.current || !initialTarget.current) return;
    const frame = requestAnimationFrame(() => {
      const button = initialTarget.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]');
      if (!button) return;
      focused.current = true;
      button.focus({ preventScroll: true });
      button.scrollIntoView?.({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [targetAvailable]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  if (!report) return <p className="kpi-process-loading" role="status">Chargement des processus et des objectifs…</p>;
  const axes = policy?.processes.filter((axis) => !axis.archived) ?? [];
  const canEdit = Boolean(saveOrganization && policy?.canEdit && axes.length && report.year === currentYear);
  const target = organization.processes.find(({ id }) => id === editor?.processId);
  const presetAxis = axes.find((axis) => axis.name.toLocaleLowerCase() === target?.label.toLocaleLowerCase())
    ?? axes.find((axis) => axis.iconKey === target?.id)
    ?? (axes.length === 1 ? axes[0] : undefined);
  async function save(draft: QhsePolicyObjectiveDraft) {
    if (!canEdit || !editor || !saveOrganization || saving) return;
    setSaving(true);
    setError('');
    try {
      const id = await saveQhsePolicyObjective(client, draft);
      const processId = editor.processId;
      let message = 'Objectif enregistré.';
      if (!editor.taskId && organization.objectiveProcesses[id] !== processId) {
        try {
          await saveOrganization({ ...organization, objectiveProcesses: { ...organization.objectiveProcesses, [id]: processId } });
        } catch {
          message = 'Objectif enregistré. Son affectation a échoué. Actualisez puis ouvrez Organiser pour le rattacher au processus.';
        }
      }
      setEditor(null);
      setExpanded((ids) => ids.includes(processId) ? ids : [...ids, processId]);
      setSaved(message);
      onSaved();
    } catch (reason) {
      setError(qhsePolicyError(reason, 'Impossible d’enregistrer cet objectif.'));
    } finally { setSaving(false); }
  }
  function cards(items: KpiProcess[]) {
    return <div className="kpi-process-grid" ref={initialTarget}>{items.map((item) =>
      <ProcessCard key={item.id} process={item} policy={policy} onOpenTask={onOpenTask} onOpenProcess={onOpenProcess}
        canEdit={canEdit} onEdit={(value) => { setError(''); setSaved(''); setEditor(value); }}
        expanded={expanded.includes(item.id)} onToggle={() => setExpanded((ids) =>
          ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])} />
    )}</div>;
  }
  return <section className="kpi-processes" aria-label="Scores des processus">
    <header>
      <h2>Processus · {report.year}</h2>
      {taskFilter && <KpiTaskFilter {...taskFilter} />}
      {policy && <Link to={params.get('preview') === '1' ? '/modules/qhsePolicy?preview=1' : '/modules/qhsePolicy'}>Voir la politique</Link>}
    </header>
    {saved && <p role="status">{saved}</p>}
    {report.warnings.map((message) => <p key={message} className="kpi-process-warning">{message}</p>)}
    {policy && !axes.length && <p>Pour ajouter un objectif, créez un axe stratégique dans la politique.</p>}
    {cards(report.processes)}
    {editor && canEdit && <ObjectiveEditor client={client} processes={axes} objective={editor.objective}
      processId={editor.objective?.processId ?? presetAxis?.id ?? ''} kpiProcessLabel={target?.label} organization={organization} initialIndicatorId={editor.initialIndicatorId}
      saving={saving} error={error} onSave={(draft) => void save(draft)} onClose={() => setEditor(null)} />}
  </section>;
}
