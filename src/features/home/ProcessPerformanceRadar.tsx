import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronDown, CircleHelp, Layers, MapPin, Radar, RefreshCw, Target, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { RoleKey } from '../permissions/roles';
import type { ModuleKey } from '../permissions/moduleAccess';
import { PERFORMANCE_TASK_STATE_LABELS, performanceToday, prioritizeProcesses, type ProcessPerformance, type ProcessPerformanceTask } from './processPerformance';
import { fetchProcessPerformanceDashboard, invalidateProcessPerformanceCache, type ProcessPerformanceDashboard, type ProcessPerformanceEntity } from './processPerformanceQueries';
import { PerformanceRadarGraphic, type RadarAxis } from './PerformanceRadarGraphic';
import { ProcessScopeSelect } from './ProcessScopeSelect';
import { ProcessCriterionBars } from './ProcessCriterionBars';
import { ExerciseCrewPresence } from './ExerciseCrewPresence';
import { summarizeProcessPerformance } from './processPerformanceSummary';
import { useHomeMaintenance, type MaintenanceNotice } from './homeMaintenance';
import { homeKpiCards, homeKpiDetail, useHomeKpi, useHomeMeasurements, type HomeKpi } from './homeKpi';
import './processPerformance.css';

interface ProcessPerformanceRadarProps {
  client: SupabaseClient;
  roles: RoleKey[];
  personId?: number | null;
  moduleKeys?: ModuleKey[];
  allowLiveMarad?: boolean;
  onMaintenance?: (notices: MaintenanceNotice[]) => void;
}

function tone(score: number | null): string { return score === null ? 'unknown' : score < 40 ? 'danger' : score < 75 ? 'warning' : 'success'; }
function scoreLabel(score: number | null): string { return score === null ? '—' : `${score.toLocaleString('fr-FR')} %`; }
function processScoreLabel(process: { key: string; score: number | null }): string { return process.key === 'maintenance' && process.score === null ? 'N/D' : scoreLabel(process.score); }
function shortDate(value: string): string {
  return value ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`)) : 'À préciser';
}
const NO_ENTITIES: ProcessPerformanceEntity[] = [];

function PerformanceTask({ task }: { task: ProcessPerformanceTask }) {
  return <Link className={`process-task is-${task.state}`} to={task.to}>
    <span className="process-task-marker" aria-hidden="true" />
    <span className="process-task-copy"><strong>{task.title}</strong><span>{task.context}</span>
      <small><CalendarDays size={12} />{task.scheduledEndOn && task.scheduledEndOn !== task.scheduledOn
        ? `Du ${shortDate(task.scheduledOn)} au ${shortDate(task.scheduledEndOn)}`
        : task.scheduledOn ? `Prévu le ${shortDate(task.scheduledOn)}` : `Échéance : ${shortDate(task.dueOn)}`}
        {task.location ? <><MapPin size={12} />{task.location}</> : null}</small></span>
    <span className="process-task-status">{PERFORMANCE_TASK_STATE_LABELS[task.state]}</span><ArrowUpRight aria-hidden="true" size={16} />
  </Link>;
}

const readTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'medium' });

export function ProcessPerformancePanel({ processes: companyProcesses, readAt, entities = NO_ENTITIES, scopeLabel, onRefresh, onRequestEntities, entitiesLoading = false, entitiesError = false, refreshing = false, today = performanceToday(), maradClient, kpi, onMaintenance }: {
  processes: ProcessPerformance[];
  readAt?: string;
  entities?: ProcessPerformanceEntity[];
  scopeLabel?: string;
  onRefresh?: () => void;
  onRequestEntities?: (ids?: number[]) => void;
  entitiesLoading?: boolean;
  entitiesError?: boolean;
  refreshing?: boolean;
  today?: string;
  maradClient?: SupabaseClient;
  onMaintenance?: ProcessPerformanceRadarProps['onMaintenance'];
  kpi?: HomeKpi | null;
}) {
  const headingId = useId();
  const [search] = useSearchParams();
  const detailId = useId();
  const graphicRef = useRef<HTMLDivElement>(null);
  const kpiDetailRef = useRef<HTMLDivElement>(null);
  const [technicalMode, setTechnicalMode] = useState(false);
  const [entityId, setEntityId] = useState('all');
  const [comparing, setComparing] = useState(false);
  const [backToUnits, setBackToUnits] = useState(false);
  const [selectedKey, setSelectedKey] = useState('');
  const [taskLimit, setTaskLimit] = useState(5);
  const entity = entities.find((item) => String(item.id) === entityId);
  const scopedProcesses = entity?.processes ?? companyProcesses;
  const maradScope = comparing || entitiesError ? [] : entityId === 'all' ? entities : entity ? [entity] : [];
  const vesselIds = (units: ProcessPerformanceEntity[]) => units.filter(({ assetKind }) => assetKind === 'vessel').map(({ id }) => id);
  const maintenance = useHomeMaintenance(maradClient, vesselIds(maradScope), vesselIds(entities), onMaintenance);
  const processes = scopedProcesses.filter((process) => process.key !== 'medicalLogbook');
  if (maradClient) processes.push(maintenance.process);
  const ranked = prioritizeProcesses(processes);
  const extra = useHomeMeasurements(kpi, entity?.id ?? null);
  const cards = kpi && !comparing && !technicalMode ? homeKpiCards(kpi, processes, extra?.values) : null;
  // Keep the configured order, including unrated and newly created processes.
  // Namespace their IDs separately from the dashboard's fixed technical keys.
  const rows = cards?.map((card) => ({
    key: `kpi:${card.id}`, label: card.label, score: card.score, summary: card.reading?.label ?? card.scoreLabel,
    scopeNote: undefined, unavailableSources: [],
  })) ?? ranked;
  const units = useMemo(() => entities.map((unit) => ({ ...unit, performance: summarizeProcessPerformance(unit.processes) })), [entities]);
  const aggregateLabel = scopeLabel || companyProcesses[0]?.scopeLabel || 'Périmètre compagnie';
  const activeScopeLabel = entity?.name || aggregateLabel;
  const focusedProcess = !cards ? processes.find((process) => process.key === selectedKey) : undefined;
  const selected = focusedProcess || ranked[0];
  const entityPending = entity?.processesLoaded === false;
  const unitsPending = comparing && entities.some((unit) => unit.processesLoaded === false);
  const loading = !entitiesError && Boolean(entityPending || unitsPending || entitiesLoading || (cards && !extra));
  const axes: RadarAxis[] = comparing
    ? units.map((unit) => ({ key: String(unit.id), label: unit.name, score: unit.processesLoaded === false ? null : unit.performance.score }))
    : cards ? cards.map(({ id, label, score, reading }) => ({ key: `kpi:${id}`, label, score, reading }))
    : processes.filter((process) => process.key === 'maintenance' || process.score !== null || processes.every((item) => item.score === null))
      .map((process) => ({ key: process.key, label: process.label, shortLabel: process.shortLabel, score: process.score, missingLabel: process.key === 'maintenance' ? 'N/D' : undefined }));
  const availableCount = rows.filter((process) => process.score !== null).length + (cards?.filter(card => card.reading).length ?? 0);
  const priority = rows.filter((row) => row.score !== null && row.score < 75).sort((a, b) => (a.score ?? 101) - (b.score ?? 101))[0];
  const selectedCard = cards?.find((card) => `kpi:${card.id}` === (selectedKey || priority?.key)) ?? cards?.[0];
  const kpiDetail = kpi && selectedCard ? homeKpiDetail(kpi, selectedCard.id, processes) : null;
  if (!kpi && !maradClient && !companyProcesses.some((process) => process.key !== 'medicalLogbook')) return null;

  function selectProcess(key: string) {
    setSelectedKey((current) => current === key ? '' : key);
    setTaskLimit(5);
    const target = cards && key !== selectedKey ? kpiDetailRef : graphicRef;
    window.requestAnimationFrame(() => target.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' }));
  }
  function showTechnical(enabled: boolean, key = '') {
    setTechnicalMode(enabled);
    setSelectedKey(key);
    setTaskLimit(5);
    window.requestAnimationFrame(() => graphicRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' }));
  }
  function chooseEntity(value: string, fromComparison = false) {
    setEntityId(value);
    setTechnicalMode(false);
    setSelectedKey('');
    setTaskLimit(5);
    setComparing(false);
    setBackToUnits(fromComparison);
    onRequestEntities?.(value === 'all' ? [] : [Number(value)]);
    if (fromComparison) window.requestAnimationFrame(() => graphicRef.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' }));
  }
  function showUnits() {
    const next = !comparing;
    setComparing(next);
    setTechnicalMode(false);
    setSelectedKey('');
    setTaskLimit(5);
    setBackToUnits(false);
    onRequestEntities?.(next ? undefined : entity ? [entity.id] : []);
  }
  function returnToUnits() {
    setComparing(true);
    setTechnicalMode(false);
    setSelectedKey('');
    setBackToUnits(false);
    onRequestEntities?.();
  }

  return <section aria-labelledby={headingId} className="process-performance-panel sp-panel" aria-busy={refreshing || loading}>
    <header className="process-performance-header"><div><span className="process-performance-eyebrow"><Radar size={15} />Pilotage des processus</span>
      <h2 id={headingId}>Où agir en priorité ?</h2>
      {readAt && <p>Dernière lecture le <time dateTime={readAt}>{readTime.format(new Date(readAt))}</time> (heure de Paris)</p>}
      <div className="process-performance-controls"><ProcessScopeSelect aggregateLabel={aggregateLabel} entities={entities} onChange={chooseEntity} value={entity ? String(entity.id) : 'all'} />
        {entities.length ? <button aria-pressed={comparing} className="process-compare-toggle" onClick={showUnits} type="button"><Layers size={14} />Comparer les unités</button> : null}
        {kpi && !comparing && (processes.length > 0 || technicalMode) ? <button className="process-compare-toggle" onClick={() => showTechnical(!technicalMode)} type="button">
          {technicalMode ? <><ArrowLeft size={14} />Retour aux processus KPI</> : <><Radar size={14} />Détails techniques</>}
        </button> : null}
      </div></div>
      <div className="process-performance-header-actions"><span>Campagne {today.slice(0, 4)}</span>{onRefresh ? <button aria-label="Actualiser la performance des processus" disabled={refreshing || loading} onClick={onRefresh} type="button"><RefreshCw className={refreshing ? 'is-spinning' : ''} size={16} /></button> : null}</div>
    </header>
    {cards && extra?.failed && <p className="process-unavailable" role="status">Mesures complémentaires indisponibles. Le score utilise les critères techniques accessibles.</p>}
    {cards && kpi?.warnings.length ? <p className="process-unavailable" role="status">{kpi.warnings.join(' ')}</p> : null}
    <div className="process-performance-overview"><div className="process-performance-map" ref={graphicRef}>
      <div className="process-radar-view-heading"><div><strong>{comparing ? 'Performance globale des unités' : focusedProcess ? `Composantes · ${focusedProcess.label}` : cards ? 'Processus KPI' : technicalMode ? 'Détails techniques' : 'Vue globale des processus'}</strong>
        <small>{comparing ? `${units.length} unités · cliquez sur une unité pour voir ses processus` : [activeScopeLabel, focusedProcess?.scopeNote].filter(Boolean).join(' · ')}</small></div>
        {focusedProcess ? <button onClick={() => { setSelectedKey(''); setTaskLimit(5); }} type="button"><ArrowLeft size={13} />Vue globale</button>
          : backToUnits && !comparing ? <button onClick={returnToUnits} type="button"><ArrowLeft size={13} />Toutes les unités</button> : null}
      </div>
      {entitiesError ? <p className="process-unavailable" role="alert">Les performances de cette sélection n’ont pas pu être chargées. Utilisez Actualiser pour réessayer.</p>
        : (comparing && unitsPending) || (!comparing && entityPending) ? <p className="process-selection-loading" role="status"><RefreshCw size={18} />Chargement des performances {comparing ? 'des unités' : 'de cette unité'}…</p>
          : focusedProcess ? <ProcessCriterionBars process={focusedProcess} />
            : axes.length ? <PerformanceRadarGraphic axes={axes} onSelect={comparing ? (key) => chooseEntity(key, true) : selectProcess} selectedKey={cards ? selectedKey : ''} title={comparing ? 'Performance globale des unités sur 100' : 'Performance des processus sur 100'} />
              : <p className="process-comparison-empty">Aucun processus applicable à ce périmètre.</p>}
      {comparing ? <p className="process-units-methodology">Chaque axe représente une unité. La note globale est la moyenne à poids égaux de ses processus techniques notés. Les processus non applicables sont exclus. Une source indisponible suspend la note.</p>
        : !focusedProcess && !entityPending ? <>
          <p className="process-radar-data-note">{availableCount}/{rows.length} processus renseignés{!cards && availableCount < rows.length ? ' · les processus non notés restent accessibles à droite.' : ''}</p>
          <div className={`process-priority-note ${priority ? `is-${tone(priority.score)}` : ''}`}><Target size={18} /><span>{priority ? <><strong>Priorité : {priority.label}</strong><small>Score le plus faible : {scoreLabel(priority.score)}. Sélectionnez un processus pour passer à l’action.</small></> : <><strong>{availableCount ? 'Gardez une longueur d’avance' : 'Données à compléter'}</strong><small>{availableCount ? 'Consultez les échéances et les actions déjà planifiées.' : 'Les données indisponibles ne sont pas notées comme conformes.'}</small></>}</span></div>
        </> : null}
    </div>
    <div className="process-performance-ranking" aria-label={comparing ? 'Sélectionner une unité' : 'Sélectionner un processus'} role="group">
      {comparing ? units.map((unit, index) => <button className={`process-ranking-row is-${tone(unit.performance.score)}`} key={unit.id} onClick={() => chooseEntity(String(unit.id), true)} type="button">
        <span className="process-ranking-number">{String(index + 1).padStart(2, '0')}</span><span className="process-ranking-copy"><strong>{unit.name}</strong><small>{unit.processesLoaded === false ? 'Calcul à la demande…' : `${unit.performance.ratedCount}/${unit.performance.totalCount} processus renseignés`}</small><span className="process-ranking-track"><i style={{ width: `${unit.performance.score ?? 0}%` }} /></span></span>
        <span className="process-ranking-score">{unit.processesLoaded === false ? '…' : scoreLabel(unit.performance.score)}<small>{unit.processesLoaded === false ? 'Chargement' : unit.performance.unavailableCount ? 'Données indisponibles' : 'Note globale'}</small></span>
      </button>) : rows.map((process, index) => <button aria-controls={detailId} aria-pressed={selectedKey === process.key} className={`process-ranking-row is-${tone(process.score)} ${selectedKey === process.key ? 'is-selected' : ''}`} key={process.key} onClick={() => selectProcess(process.key)} type="button">
        <span className="process-ranking-number">{String(index + 1).padStart(2, '0')}</span><span className="process-ranking-copy"><strong>{process.label}</strong>
          {process.scopeNote && <small className="process-ranking-scope">{process.scopeNote}</small>}
          <small>{process.unavailableSources.length ? 'Données indisponibles' : process.summary}</small>{!cards?.[index].reading && <span className="process-ranking-track"><i style={{ width: `${process.score ?? 0}%` }} /></span>}</span>
        {cards?.[index].reading ? <span className="process-ranking-score">{cards[index].reading.display}<small>DPR · cumul annuel</small></span>
          : <span className="process-ranking-score">{processScoreLabel(process)}<small>{process.score === null ? process.unavailableSources.length ? 'Indisponible' : 'Non noté' : process.score < 40 ? 'Prioritaire' : process.score < 75 ? 'À renforcer' : 'Sous contrôle'}</small></span>}
      </button>)}
    </div></div>
    {selectedCard && kpiDetail && !entityPending && !entitiesError ? <div className={`process-performance-detail is-${tone(selectedCard.score)}`} id={detailId} ref={kpiDetailRef}>
      <header>
        <div><span className="process-performance-eyebrow">{selectedCard.reading?.label ?? selectedCard.scoreLabel} · {activeScopeLabel}</span>
          <h3>{selectedCard.label} <span>{selectedCard.reading?.display ?? scoreLabel(selectedCard.score)}</span></h3>
          {selectedCard.reading ? <p>Cumul des DPR soumis ou validés en {today.slice(0, 4)}. Sans cible active, cette valeur reste hors du calcul des priorités.</p>
            : selectedCard.score === null ? <p>Aucune cible mesurable sur ce périmètre.</p> : null}
        </div>
        <Link className="process-open-module" to={`/modules/kpi?process=${encodeURIComponent(selectedCard.id)}${entity ? '&vessel=' + entity.id : ''}${search.get('preview') === '1' ? '&preview=1' : ''}`}>Voir les indicateurs KPI <ArrowUpRight size={16} /></Link>
      </header>
      {kpiDetail.objectives.length ? <div className="process-score-breakdown" aria-label="Objectifs de la politique">
        {kpiDetail.objectives.map((objective) => <div className="process-score-criterion" key={objective.id}>
          <div><strong>{objective.title}</strong><span>{scoreLabel(objective.progress)}</span></div>
          <progress aria-label={objective.title} max={100} value={objective.progress} />
        </div>)}
      </div> : null}
      {kpiDetail.sources.length ? <div className="process-score-breakdown" aria-label="Sources techniques">
        {kpiDetail.sources.map((source) => <div className="process-score-criterion" key={source.key}>
          <button type="button" className="process-compare-toggle" onClick={() => showTechnical(true, source.key)}>
            Actions · {source.label} <ArrowUpRight size={14} />
          </button>
          {source.criteria.map((criterion) => <p key={criterion.id}>{criterion.label} · {scoreLabel(criterion.score)}</p>)}
        </div>)}
      </div> : null}
    </div> : null}
    {!cards && !comparing && selected && !entityPending ? <div className={`process-performance-detail is-${tone(selected.score)}`} id={detailId}>
      <header><div><span className="process-performance-eyebrow">Comprendre le score · {[activeScopeLabel, selected.scopeNote].filter(Boolean).join(' · ')}</span><h3>{selected.label} <span>{processScoreLabel(selected)}</span></h3>{selected.key !== 'maintenance' ? <p>{selected.unavailableSources.length ? 'La lecture est incomplète ; les compteurs et les actions seront actualisés au chargement des sources.' : selected.summary}</p> : null}</div>
        {selected.key === 'lifting' ? <div className="process-register-links">
          <Link className="process-open-module" to="/modules/lifting/apparaux">Accessoires de levage <ArrowUpRight size={16} /></Link>
          <Link className="process-open-module" to="/modules/lifting/remorques">Remorques <ArrowUpRight size={16} /></Link>
        </div> : <Link className="process-open-module" to={selected.to}>Ouvrir le module <ArrowUpRight size={16} /></Link>}
      </header>
      {selected.unavailableSources.length ? <p className="process-unavailable" role="status"><TriangleAlert size={17} />Sources indisponibles : {selected.unavailableSources.join(', ')}. Le score sera calculé après leur chargement.</p> : null}
      {selected.key === 'maintenance' ? <>
        <div className="process-maintenance-controls" aria-busy={maintenance.loading}><p role="status">{selected.summary}</p><button className="sp-button sp-button--secondary" disabled={maintenance.disabled} onClick={() => void maintenance.load()} type="button">{maintenance.label}</button></div>
        {!focusedProcess ? <ProcessCriterionBars process={selected} /> : null}
      </> : !focusedProcess ? <div className="process-score-breakdown" aria-label={`Composition du score ${selected.label}`}>
        {selected.criteria.map((criterion) => <div className="process-score-criterion" key={criterion.id}><div><strong>{criterion.label}</strong><span>{scoreLabel(criterion.score)}</span></div>{criterion.score !== null && <progress aria-label={criterion.label} max={100} value={criterion.score} />}<small>{criterion.score === null ? 'Non applicable ou données manquantes' : `Poids : ${criterion.weight} %`}</small><p>{criterion.score === null && selected.unavailableSources.length ? 'Les sources nécessaires au calcul sont indisponibles.' : criterion.detail}</p></div>)}
      </div> : null}
      {selected.safetyRegisters?.map((register) => <details className="process-methodology" key={register.key}>
        <summary><ChevronDown size={14} />{register.label} · {scoreLabel(register.score)}</summary>
        <Link className="process-open-module" to={register.to}>Accéder au registre · {register.label} <ArrowUpRight size={14} /></Link>
        <ProcessCriterionBars process={register} />
      </details>)}
      {selected.key === 'emergencyExercises' && !selected.unavailableSources.length && <details className="process-methodology">
        <summary><CircleHelp size={14} />Comment est calculée la note Sécurité ?</summary>
        <p>Les exercices, le registre LSA, la pharmacie et les produits chimiques comptent chacun pour 20 %. Les scores du taux de fréquence et du taux de gravité comptent chacun pour 10 %. Les poids sont répartis entre les seuls critères renseignés.</p>
        <p>Chaque taux part de 100 % à zéro et perd 20 points par multiple du repère maritime, jusqu’à 0 %. Le repère vaut 80 %. Les heures d’exposition peuvent inclure des heures issues du planning.</p>
        <p>Le repère provient des <a href="https://www.assurance-maladie.ameli.fr/etudes-et-donnees/indicateurs-accidents-travail-ctn-code-naf" target="_blank" rel="noopener noreferrer">statistiques de l’Assurance Maladie 2024</a> pour le transport maritime et côtier de passagers et de fret, au régime général. Il exclut les marins affiliés à l’ENIM.</p>
      </details>}
      {selected.key === 'emergencyExercises' && selected.exercisePresence && !selected.unavailableSources.length ? <>
        {selected.vesselScore && <p className="process-radar-data-note">Le score couvre toutes les bordées. Le détail des présences et des actions est limité à vos droits.</p>}
        <ExerciseCrewPresence data={selected.exercisePresence} />
      </> : null}
      {selected.key !== 'maintenance' ? <>
        <div className="process-tasks-heading"><h4>{selected.vesselScore ? 'Actions accessibles à votre compte' : 'Les actions derrière la note'} <span>{selected.tasks.length}</span></h4><span><i />En retard <i />À planifier <i />En cours / planifié</span></div>
        {selected.tasks.length && (!selected.unavailableSources.length || selected.safetyRegisters) ? <div className="process-task-list">{selected.tasks.slice(0, taskLimit).map((task) => <PerformanceTask key={task.id} task={task} />)}{selected.tasks.length > taskLimit ? <button className="process-show-more" onClick={() => setTaskLimit((current) => current + 10)} type="button">Voir {Math.min(10, selected.tasks.length - taskLimit)} actions de plus <ChevronDown size={15} /></button> : null}</div>
          : <p className="process-tasks-empty"><Check size={18} />{selected.detailsUnavailable ? 'Impossible de charger le détail des actions. Actualisez le radar.' : selected.unavailableSources.length ? 'Chargez les sources pour connaître les actions à suivre.' : selected.vesselScore ? 'Aucune action en attente visible pour votre compte.' : selected.score === null ? 'Aucune obligation renseignée pour ce processus.' : 'Aucune action en attente sur ce périmètre.'}</p>}
        <details className="process-methodology"><summary><CircleHelp size={14} />Comment lire ces scores ?</summary><p>Les scores mesurent la maîtrise des obligations et leur prise en charge. Les critères sans obligation sont exclus et les poids restants sont normalisés. Une réservation améliore l’anticipation sans prouver la conformité. Les sources indisponibles suspendent la note. {activeScopeLabel}, année {today.slice(0, 4)}. Sur un navire, les notes couvrent toutes les bordées. Les actions et les dossiers restent limités à vos droits. Cliquez sur un processus pour afficher ses composantes en barres ; cliquez à nouveau pour retrouver le radar. Comparer les unités affiche leurs notes globales, puis un clic sur une unité ouvre ses processus. Les droits réels s’appliquent à chaque niveau. Le périmètre compagnie inclut les éléments sans affectation.</p></details>
      </> : null}
    </div> : null}
  </section>;
}

export function ProcessPerformanceRadar({ client, roles, personId = null, moduleKeys, allowLiveMarad = true, onMaintenance }: ProcessPerformanceRadarProps) {
  const [state, setState] = useState<{ dashboard: ProcessPerformanceDashboard | null; loading: boolean; error: boolean; contextKey: string; client: SupabaseClient | null }>({ dashboard: null, loading: true, error: false, contextKey: '', client: null });
  const [refreshToken, setRefreshToken] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [entitiesError, setEntitiesError] = useState(false);
  const [requested, setRequested] = useState({ contextKey: '', value: '' });
  const lastFocusRefresh = useRef(0);
  const rolesKey = [...roles].sort().join(',');
  const modulesKey = moduleKeys ? [...moduleKeys].sort().join(',') : undefined;
  const today = performanceToday();
  const contextKey = JSON.stringify([rolesKey, personId, modulesKey, today]);
  const requestKey = requested.contextKey === contextKey ? requested.value : '';
  const allowed = roles.length > 0;
  const kpi = useHomeKpi(client, contextKey, refreshToken, allowed && !!moduleKeys?.includes('kpi'), !!moduleKeys?.includes('qhsePolicy'),
    rolesKey, !!moduleKeys?.includes('humanResources'), !!moduleKeys?.includes('dpr'), today);

  useEffect(() => {
    if (!allowed) return;
    const refresh = () => {
      invalidateProcessPerformanceCache(client);
      setRefreshing(true);
      setEntitiesError(false);
      setRefreshToken((value) => value + 1);
    };
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh.current < 30_000) return;
      lastFocusRefresh.current = now;
      refresh();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('seapilot:hr-actions-changed', refresh);
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('seapilot:hr-actions-changed', refresh); };
  }, [allowed, client]);

  useEffect(() => {
    if (!allowed) return;
    let cancelled = false;
    const options = { includeEntities: Boolean(requestKey), ...(requestKey && requestKey !== 'all' ? { entityIds: requestKey.split(',').map(Number) } : {}) };
    void fetchProcessPerformanceDashboard(client, rolesKey.split(',') as RoleKey[], today, personId, modulesKey === undefined ? undefined : modulesKey ? modulesKey.split(',') as ModuleKey[] : [], options).then((dashboard) => {
      if (!cancelled) {
        setState({ dashboard, loading: false, error: false, contextKey, client });
        setRefreshing(false);
        setEntitiesError(false);
      }
    }).catch(() => {
      if (cancelled) return;
      setState((previous) => requestKey && previous.client === client && previous.contextKey === contextKey
        ? previous : { dashboard: null, loading: false, error: true, contextKey, client });
      setEntitiesError(Boolean(requestKey));
      setRefreshing(false);
    });
    return () => { cancelled = true; };
  }, [client, rolesKey, allowed, refreshToken, personId, modulesKey, contextKey, requestKey, today]);

  if (!allowed) return null;
  if (state.loading || state.contextKey !== contextKey || state.client !== client || kpi === undefined) return <section className="process-performance-loading" role="status"><Radar size={23} />Lecture des processus et de leurs échéances…</section>;
  if (state.error) return <section className="process-performance-loading" role="status"><TriangleAlert size={20} />Les performances n’ont pas pu être chargées.<button onClick={() => { invalidateProcessPerformanceCache(client); setRefreshToken((value) => value + 1); }} type="button">Réessayer</button></section>;
  return <ProcessPerformancePanel key={contextKey} entities={state.dashboard?.entities} entitiesError={entitiesError} kpi={kpi}
    onMaintenance={onMaintenance}
    maradClient={allowLiveMarad && state.dashboard?.maradAvailable ? client : undefined}
    onRequestEntities={(ids) => { setEntitiesError(false); setRequested({ contextKey, value: ids === undefined ? 'all' : ids.join(',') }); }}
    onRefresh={() => { invalidateProcessPerformanceCache(client); setRefreshing(true); setEntitiesError(false); setRefreshToken((value) => value + 1); }}
    readAt={state.dashboard?.readAt} processes={state.dashboard?.processes || []} refreshing={refreshing} scopeLabel={state.dashboard?.scopeLabel} today={today} />;
}
