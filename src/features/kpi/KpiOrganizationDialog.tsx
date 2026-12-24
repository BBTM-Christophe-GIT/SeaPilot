import { ArrowDown, ArrowUp, Plus, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import type { QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KPI_INDICATOR_OPTIONS } from './kpiIndicatorCatalog';
import type { KpiProcessReport } from './kpiProcessReport';
import { kpiAttainment, kpiUnit, targetFor } from './kpiProcessScores';
import { isKpiTarget, resolveObjectiveProcess, type KpiOrganization, type KpiTarget } from './kpiOrganization';

const tabs = ['Processus', 'Objectifs', 'Catégories', 'Indicateurs', 'Cibles et poids'] as const;
type Tab = typeof tabs[number];
const catalog = new Map(KPI_INDICATOR_OPTIONS.map((item) => [item.id, item]));
const normalized = (label: string) => label.trim().toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function swap<T>(list: T[], from: T, to: T) {
  const values = [...list];
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  [values[a], values[b]] = [values[b], values[a]];
  return values;
}

function Move<T>({ label, item, siblings, onMove }: {
  label: string; item: T; siblings: T[]; onMove: (other: T) => void;
}) {
  const index = siblings.indexOf(item);
  return <div className="kpi-org-move">
    <button className="sp-button sp-button--secondary" type="button" aria-label={'Monter ' + label} title="Monter"
      disabled={index === 0} onClick={() => onMove(siblings[index - 1])}><ArrowUp size={16} aria-hidden="true" /></button>
    <button className="sp-button sp-button--secondary" type="button" aria-label={'Descendre ' + label} title="Descendre"
      disabled={index === siblings.length - 1} onClick={() => onMove(siblings[index + 1])}><ArrowDown size={16} aria-hidden="true" /></button>
  </div>;
}

const displayNumber = (value: number | null) => value === null ? '' : String(value).replace('.', ',');
const parseNumber = (raw: string) => /^(?:\d+(?:[,.]\d*)?|[,.]\d+)$/.test(raw.trim())
  ? Number(raw.trim().replace(',', '.')) : NaN;

export function KpiOrganizationDialog({ organization, policy, report, editTargets, onClose, onSave }: {
  report?: KpiProcessReport; editTargets?: boolean;
  organization: KpiOrganization; policy?: QhsePolicySnapshot | null;
  onClose: () => void; onSave: (organization: KpiOrganization) => Promise<void>;
}) {
  const [draft, setDraft] = useState(organization);
  const [tab, setTab] = useState<Tab>(editTargets ? 'Cibles et poids' : 'Processus');
  const [fields, setFields] = useState<Record<string, string>>({});
  const measures = new Map(report?.processes.flatMap((process) => process.indicators.map((item) => [item.id, item] as const)));
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { processes, categories, indicatorCategories, indicatorOrder, objectiveProcesses } = draft;
  const axes = new Map(policy?.processes.filter((axis) => !axis.archived).map((axis) => [axis.id, axis]));
  const objectives = policy?.objectives.filter((item) => !item.archived && axes.has(item.processId)) ?? [];
  const taskProcesses = new Map(report?.processes.flatMap((process) => process.objectives
    .filter((item) => item.taskId).map((item) => [item.id, { processId: process.id, title: item.title }] as const)));
  const standaloneTasks = policy ? [...taskProcesses].filter(([id]) => id.startsWith('maturity:')) : [];
  function matrixAssignment(processId: string) {
    return <span>{processes.find(({ id }) => id === processId)?.label || 'Nouveau processus'}
      <small>Affectation dans la matrice</small></span>;
  }
  const processOptions = processes.map(({ id, label }) => <option key={id} value={id}>{label || 'Nouveau processus'}</option>);
  const grouped = processes.map((process) => ({ ...process, children: categories.filter((item) => item.processId === process.id) }));
  const shown = grouped.filter((process) => !filter || process.id === filter);
  const categoryOptions = grouped.map((process) => process.children.length
    ? <optgroup key={process.id} label={process.label}>{process.children.map((item) =>
      <option key={item.id} value={item.id}>{item.label || 'Nouvelle catégorie'}</option>)}</optgroup> : null);
  const perCategory = new Map(categories.map((item) => [item.id, indicatorOrder.filter((id) => indicatorCategories[id] === item.id)]));
  const matches = (id: string) => normalized(catalog.get(id)?.label ?? '').includes(normalized(search));
  const conflict = (items: { label: string }[]) => new Set(items.map((item) => normalized(item.label))).size !== items.length;
  function change(patch: Partial<KpiOrganization>) {
    setError('');
    setDraft({ ...draft, ...patch });
  }
  function updateTarget(id: string, patch: Partial<KpiTarget>) {
    change({ targets: { ...draft.targets, [id]: { ...targetFor(draft, id), ...patch } } });
  }
  function updateNumber(id: string, field: 'weight' | 'target', raw: string) {
    setFields({ ...fields, [id + field]: raw });
    updateTarget(id, { [field]: field === 'target' && !raw.trim() ? null : parseNumber(raw) });
  }
  async function save() {
    if (busy) return;
    if ([...processes, ...categories].some((item) => !item.label.trim())) {
      setError('Renseignez le nom de chaque processus et de chaque catégorie.');
      return;
    }
    if (conflict(processes) || grouped.some(({ children }) => conflict(children))) {
      setError('Les noms des processus et ceux des catégories d’un même processus doivent être uniques.');
      return;
    }
    const invalid = indicatorOrder.find((id) => !isKpiTarget(targetFor(draft, id)));
    if (invalid) {
      setTab('Cibles et poids');
      setFilter('');
      setSearch(catalog.get(invalid)?.label ?? '');
      setError('Saisissez une cible entre 0 et 1 000 milliards ou laissez-la vide. Le poids doit être compris entre 0 et 1 000.');
      return;
    }
    setBusy(true);
    try {
      await onSave({ ...draft, processes: processes.map((item) => ({ ...item, label: item.label.trim() })),
        categories: categories.map((item) => ({ ...item, label: item.label.trim() })) });
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossible d’enregistrer le classement.');
      setBusy(false);
    }
  }
  function addProcess() {
    const id = crypto.randomUUID();
    change({ processes: [...processes, { id, label: '' }] });
    setFilter(id);
    focusNew(id);
  }
  function addCategory(processId: string) {
    const id = crypto.randomUUID();
    change({ categories: [...categories, { id, label: '', processId }] });
    focusNew(id);
  }
  function focusNew(id: string) {
    requestAnimationFrame(() => document.getElementById('kpi-name-' + id)?.focus());
  }
  return <div className="kpi-org"><AppDialog title="Organiser les processus" size="xl" isBusy={busy} onClose={onClose}
    icon={<Settings2 size={20} aria-hidden="true" />} footer={<>
      {error && <p role="alert">{error}</p>}
      <div className="app-dialog__actions">
        <button type="button" className="is-secondary" disabled={busy} onClick={onClose}>Annuler</button>
        <button type="button" className="is-primary" disabled={busy || draft === organization} onClick={() => void save()}>
          {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </>}>
    <fieldset disabled={busy}>
      <div className="kpi-org-tabs" role="group" aria-label="Éléments à organiser">
        {tabs.map((name) => <button key={name} type="button" aria-pressed={tab === name}
          onClick={() => { setTab(name); setSearch(''); }}>{name}</button>)}
      </div>
      {tab === 'Processus' && <>
        <p>Chaque processus correspond à une carte KPI et à un sommet du radar de l’accueil. Les flèches changent leur ordre.</p>
        <div className="kpi-org-list">{processes.map((item, index) => <div className="kpi-org-row" key={item.id}>
          <span className="kpi-org-index">{index + 1}</span>
          <input aria-label={'Nom du processus ' + (index + 1)} id={'kpi-name-' + item.id} maxLength={200}
            placeholder="Nom du processus" value={item.label}
            onChange={(event) => change({ processes: processes.map((p) => p === item ? { ...p, label: event.target.value } : p) })} />
          <Move item={item} label={item.label} siblings={processes} onMove={(other) => change({ processes: swap(processes, item, other) })} />
        </div>)}</div>
        <button type="button" className="sp-button sp-button--secondary" onClick={addProcess}>
          <Plus size={16} aria-hidden="true" />Ajouter un processus
        </button>
      </>}
      {tab === 'Objectifs' && <>
        <p>Affectez chaque objectif de la direction à un processus. Son axe stratégique et son historique restent inchangés.</p>
        {!objectives.length && !standaloneTasks.length && <p>{policy === undefined ? 'Chargement des objectifs…' : 'Aucun objectif actif accessible.'}</p>}
        <div className="kpi-org-list">{objectives.map((item) => {
          const axis = axes.get(item.processId);
          const linked = item.indicatorId && catalog.get(item.indicatorId)?.label;
          const task = taskProcesses.get(item.id);
          return <div className="kpi-org-row" key={item.id}>
            <span>{item.title}<small>{[axis?.name, linked].filter(Boolean).join(' · ')}</small></span>
            {task ? matrixAssignment(task.processId) : <select aria-label={'Processus de ' + item.title} value={resolveObjectiveProcess(draft, item, axis)}
              onChange={(event) => change({ objectiveProcesses: { ...objectiveProcesses, [item.id]: event.target.value } })}>
              {processOptions}
            </select>}
          </div>;
        })}
          {standaloneTasks.map(([id, task]) => <div className="kpi-org-row" key={id}>
            <span>{task.title}<small>Tâche de maturité</small></span>
            {matrixAssignment(task.processId)}
          </div>)}
        </div>
      </>}
      {(tab === 'Catégories' || tab === 'Indicateurs' || tab === 'Cibles et poids') && <>
        <p>{tab === 'Catégories' ? 'Déplacer une catégorie transfère tous ses indicateurs. Les flèches changent son ordre dans le processus.'
          : tab === 'Cibles et poids' ? 'Un minimum récompense les valeurs élevées, un maximum les valeurs basses. Un poids de 2 compte deux fois plus qu’un poids de 1. Une cible vide ou un poids nul exclut la mesure du score. Les réglages s’appliquent à toute la compagnie.'
          : 'Choisissez la catégorie de destination. Les flèches changent l’ordre dans la catégorie.'}</p>
        <div className="kpi-org-filter">
          <select aria-label="Filtrer par processus" value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">Tous les processus</option>{processOptions}
          </select>
          {tab !== 'Catégories' && <input type="search" aria-label="Rechercher un indicateur" placeholder="Rechercher un indicateur"
            value={search} onChange={(event) => setSearch(event.target.value)} />}
        </div>
        {tab !== 'Catégories' && !shown.some(({ children }) => children.some((category) => perCategory.get(category.id)?.some(matches))) &&
          <p>Aucun indicateur pour cette sélection.</p>}
        {shown.map((process) => tab === 'Catégories' ? <section key={process.id}>
          <h3>{process.label}</h3>
          <div className="kpi-org-list">{process.children.map((category, index) => <div className="kpi-org-row" key={category.id}>
            <input id={'kpi-name-' + category.id} aria-label={'Catégorie ' + (index + 1) + ' · ' + process.label} maxLength={200}
              placeholder="Nom de la catégorie" value={category.label}
              onChange={(event) => change({ categories: categories.map((c) => c === category ? { ...c, label: event.target.value } : c) })} />
            <select aria-label={'Processus de ' + category.label} value={process.id}
              onChange={(event) => change({ categories: categories.map((c) => c === category ? { ...c, processId: event.target.value } : c) })}>
              {processOptions}
            </select>
            <Move label={category.label} item={category} siblings={process.children}
              onMove={(other) => change({ categories: swap(categories, category, other) })} />
          </div>)}</div>
          <button type="button" className="sp-button sp-button--secondary" onClick={() => addCategory(process.id)}>
            <Plus size={16} aria-hidden="true" />Ajouter une catégorie
          </button>
        </section> : process.children.map((category) => {
          const siblings = perCategory.get(category.id) ?? [];
          const visible = siblings.filter(matches);
          if (!visible.length) return null;
          return <section key={category.id}>
            <h3>{process.label} · {category.label}</h3>
            <div className="kpi-org-list">{visible.map((id) => {
              const label = catalog.get(id)?.label ?? id;
              if (tab === 'Cibles et poids') {
                const rule = targetFor(draft, id);
                const measure = measures.get(id);
                const score = kpiAttainment(measure?.numericValue, rule);
                const unit = kpiUnit(id);
                return <div className="kpi-target-row" key={id}>
                  <span>{label}<small>Mesure {measure?.value ?? '—'}{score != null && ' · Atteinte ' + score.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %'}</small></span>
                  <label>Sens<select aria-label={'Sens · ' + label} value={rule.direction}
                    onChange={(event) => updateTarget(id, { direction: event.target.value === 'max' ? 'max' : 'min' })}>
                    <option value="min">≥ Minimum</option><option value="max">≤ Maximum</option>
                  </select></label>
                  <label>Cible {unit}<input aria-label={'Cible · ' + label} inputMode="decimal" placeholder="Sans cible"
                    value={fields[id + 'target'] ?? displayNumber(rule.target)}
                    onChange={(event) => updateNumber(id, 'target', event.target.value)} /></label>
                  <label>Poids<input aria-label={'Poids · ' + label} inputMode="decimal"
                    value={fields[id + 'weight'] ?? displayNumber(rule.weight)}
                    onChange={(event) => updateNumber(id, 'weight', event.target.value)} /></label>
                </div>;
              }
              return <div className="kpi-org-row" key={id}>
                <span>{label}</span>
                <select aria-label={'Catégorie de ' + label} value={category.id}
                  onChange={(event) => change({ indicatorCategories: { ...indicatorCategories, [id]: event.target.value } })}>
                  {categoryOptions}
                </select>
                <Move label={label} item={id} siblings={siblings} onMove={(other) => change({ indicatorOrder: swap(indicatorOrder, id, other) })} />
              </div>;
            })}</div>
          </section>;
        }))}
      </>}
    </fieldset>
  </AppDialog></div>;
}
