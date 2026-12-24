import type { SupabaseClient } from '@supabase/supabase-js';
import { Plus, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { defaultKpiOrganization, type KpiOrganization } from '../kpi/kpiOrganization';
import { fetchKpiOrganization } from '../kpi/kpiOrganizationQueries';
import { KPI_INDICATOR_OPTIONS } from '../kpi/kpiIndicatorCatalog';
import { kpiMaturityGroups } from '../kpi/kpiMaturityPilots';

import { isQhsePolicyIndicatorId, qhsePolicyIndicatorIds, type QhsePolicyObjective, type QhsePolicyObjectiveDraft, type QhsePolicyOwnerOptions, type QhsePolicyProcess } from './qhsePolicyModel';
import { fetchQhsePolicyOwnerOptions } from './qhsePolicyQueries';
import { QhsePolicyFilePicker } from './QhsePolicyAttachmentControls';
import { qhsePolicyError, qhsePolicyToday } from './qhsePolicyPresentation';

const defaultOrganization = defaultKpiOrganization();
const indicatorOptions = new Map(KPI_INDICATOR_OPTIONS.map((item) => [item.id, item]));

function indicatorGroupsFor(config: KpiOrganization) {
  return config.processes.flatMap((process) => config.categories.filter((c) => c.processId === process.id).flatMap((category) => {
    const items = config.indicatorOrder.filter((id) => config.indicatorCategories[id] === category.id)
      .flatMap((id) => indicatorOptions.get(id) ?? []);
    return items.length ? [{ id: category.id, group: process.label + ' · ' + category.label, items }] : [];
  }));
}

function IndicatorFields({ groups, ids, onChange }: {
  groups: ReturnType<typeof indicatorGroupsFor>; ids: string[]; onChange: (ids: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const fieldId = useId();
  const choices = !ids.length || adding ? [...ids, ''] : ids;
  function choose(index: number, value: string) {
    const next = ids.slice();
    if (value) next[index] = value;
    else next.splice(index, 1);
    onChange(next);
    setAdding(false);
    requestAnimationFrame(() => document.getElementById(fieldId + Math.min(index, Math.max(0, next.length - 1)))?.focus());
  }
  return <div className="qhse-indicator-fields" role="group" aria-label="Indicateurs liés">
    {choices.map((selected, index) => <div key={index}>
      <label>{index === 0 ? 'Indicateur lié (facultatif)' : 'Indicateur lié ' + (index + 1)}
        <select id={fieldId + index} value={selected} onChange={(event) => choose(index, event.target.value)}>
          <option value="">{!selected && index ? 'Choisir un indicateur' : choices.length > 1 ? 'Retirer cet indicateur' : 'Aucun indicateur'}</option>
          {selected && !isQhsePolicyIndicatorId(selected) && <option value={selected}>Indicateur actuel hors catalogue</option>}
          {groups.map(({ id, group, items }) => <optgroup key={id} label={group}>
            {items.map(({ id, label }) => <option key={id} value={id} disabled={selected !== id && ids.includes(id)}>{label}</option>)}
          </optgroup>)}
        </select>
      </label>
      {choices.length > 1 && <button className="sp-button sp-button--secondary" type="button"
        aria-label={selected ? 'Retirer ' + (indicatorOptions.get(selected)?.label ?? 'cet indicateur') : 'Annuler l’ajout de l’indicateur'}
        onClick={() => choose(index, '')}><X size={15} aria-hidden="true" /></button>}
    </div>)}
    {!!ids.length && !adding && ids.length < indicatorOptions.size && <button className="sp-button sp-button--secondary"
      type="button" onClick={() => {
        setAdding(true);
        requestAnimationFrame(() => document.getElementById(fieldId + ids.length)?.focus());
      }}><Plus size={15} aria-hidden="true" />Ajouter un indicateur</button>}
  </div>;
}

export interface ObjectiveFormProps {
  client: SupabaseClient; objective?: QhsePolicyObjective; processId: string; processes: QhsePolicyProcess[]; saving: boolean;
  initialIndicatorId?: string; kpiProcessLabel?: string; organization?: KpiOrganization;
  initialTitle?: string; initialOwnerLabel?: string; initialProgress?: number; pilotOptions?: string[];
  completedByLevels?: boolean;
  renderPilots?: (options: QhsePolicyOwnerOptions | null) => ReactNode;
}

export function useObjectiveForm({ client, objective, processId, processes, initialIndicatorId, kpiProcessLabel, organization,
  initialTitle = '', initialOwnerLabel = '', initialProgress = 0, pilotOptions, saving, renderPilots, completedByLevels = false }: ObjectiveFormProps) {
  const pilotsId = useId();
  const originalIds = objective ? qhsePolicyIndicatorIds(objective) : [];
  const [indicatorIds, setIndicatorIds] = useState(() => !objective && initialIndicatorId ? [initialIndicatorId] : originalIds);
  const [draft, setDraft] = useState(() => ({
    processId: objective?.processId ?? processId,
    title: objective?.title ?? (initialTitle.length > 250 ? initialTitle.slice(0, 249).trimEnd() + '…' : initialTitle),
    description: objective?.description ?? (initialTitle.length > 250 ? initialTitle : ''),
    ownerKind: objective ? objective.ownerKind ?? 'legacy' : initialOwnerLabel.trim() ? 'office' : 'person',
    ownerLabel: objective?.ownerLabel ?? initialOwnerLabel.trim(),
    ownerPersonId: objective?.ownerPersonId ? String(objective.ownerPersonId) : '', ownerVesselId: objective?.ownerVesselId ? String(objective.ownerVesselId) : '',
    dueOn: objective?.dueOn ?? '', initialProgress: String(Math.round(initialProgress * 100) / 100),
  }));
  const [settings, setSettings] = useState<KpiOrganization>(defaultOrganization);
  useEffect(() => {
    if (organization) return;
    let active = true;
    void fetchKpiOrganization(client).then((value) => {
      if (active && value.config) setSettings(value.config);
    }).catch(() => { /* The policy can be edited without access to the KPI module. */ });
    return () => { active = false; };
  }, [client, organization]);
  const indicatorGroups = useMemo(() => indicatorGroupsFor(organization ?? settings), [organization, settings]);
  const [options, setOptions] = useState<Awaited<ReturnType<typeof fetchQhsePolicyOwnerOptions>> | null>(null);
  const pilots = useMemo(() => {
    const groups = kpiMaturityGroups((options?.vessels ?? []).map(({ id, label, lengthOverall }) =>
      ({ id, name: label, lengthOverall: lengthOverall?.toString() })));
    return [...new Set([...groups, ...(pilotOptions ?? []).map((name) => name.trim()).filter(Boolean)])];
  }, [options, pilotOptions]);
  const [optionsError, setOptionsError] = useState('');
  const [optionsRevision, setOptionsRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void fetchQhsePolicyOwnerOptions(client).then((value) => { if (active) { setOptions(value); setOptionsError(''); } })
      .catch((reason: unknown) => { if (active) setOptionsError(qhsePolicyError(reason, 'Impossible de charger les responsables.')); });
    return () => { active = false; };
  }, [client, optionsRevision]);
  const change = (key: keyof typeof draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const progress = completedByLevels ? '100' : draft.initialProgress;
  function getDraft(): QhsePolicyObjectiveDraft {
    const ownerKind = draft.ownerKind === 'legacy' ? null : draft.ownerKind as 'person' | 'vessel' | 'office';
    const unchanged = originalIds.length === indicatorIds.length && indicatorIds.every((id, i) => originalIds[i] === id);
    return {
      processId: draft.processId, title: draft.title, description: draft.description, dueOn: draft.dueOn || null,
      ownerKind, ownerPersonId: ownerKind === 'person' ? Number(draft.ownerPersonId) : null, ownerVesselId: ownerKind === 'vessel' ? Number(draft.ownerVesselId) : null,
      ownerLabel: ownerKind === 'office' || !ownerKind ? draft.ownerLabel : '',
      ...(objective ? { id: objective.id, expectedRevision: objective.revision } : { initialProgress: Number(progress) }),
      ...(unchanged ? {} : originalIds.length > 1 || indicatorIds.length > 1 ? { indicatorIds } : { indicatorId: indicatorIds[0] ?? null }),
    };
  }
  const dates = <div className="qhse-policy-fields__pair">
    <label>Échéance (facultatif)<input type="date" min="1900-01-01" max="2100-12-31" value={draft.dueOn} onChange={(event) => change('dueOn', event.target.value)} /></label>
    {!objective && <label>Progression initiale (%)<input required type="number" min={0} max={100} step="0.01"
      readOnly={completedByLevels} value={progress} onChange={(event) => change('initialProgress', event.target.value)} /></label>}
  </div>;
  const fields = <>
    {optionsError ? <p className="qhse-policy-feedback is-error" role="alert">{optionsError} <button type="button" onClick={() => { setOptionsError(''); setOptionsRevision((value) => value + 1); }}>Réessayer</button></p> : !options ? <p role="status" className="qhse-policy-muted">Chargement des responsables…</p> : null}
    <fieldset disabled={saving} className={'qhse-policy-fields' + (objective && renderPilots ? ' is-linked-task' : '')}>
      {kpiProcessLabel && <p>Processus KPI · <strong>{kpiProcessLabel}</strong></p>}
      <label className="qhse-policy-title">{renderPilots ? 'Intitulé de la tâche' : 'Intitulé de l’objectif'}<input required maxLength={250} value={draft.title} onChange={(event) => change('title', event.target.value)} /></label>
      <label>Axe stratégique<select required value={draft.processId} onChange={(event) => change('processId', event.target.value)}><option value="">Choisir un axe stratégique</option>{processes.filter((process) => !process.archived).map((process) => <option key={process.id} value={process.id}>{process.name}</option>)}</select></label>
      <IndicatorFields groups={indicatorGroups} ids={indicatorIds} onChange={setIndicatorIds} />
      {objective && renderPilots && dates}
      <label className="qhse-policy-description">Description (facultatif)<textarea rows={renderPilots ? 2 : 3} maxLength={10000} value={draft.description} onChange={(event) => change('description', event.target.value)} /></label>
      {renderPilots ? renderPilots(options) : <div className="qhse-policy-fields__pair">
        <label>Type de responsable<select value={draft.ownerKind} onChange={(event) => change('ownerKind', event.target.value)}>
          {objective && !objective.ownerKind ? <option value="legacy">Responsable actuel</option> : null}
          <option value="person">Personnel en poste</option>
          <option value="vessel">Équipage d’un navire</option>
          <option value="office">{pilotOptions ? 'Bureau ou groupe' : 'Bureau'}</option>
        </select></label>
        {draft.ownerKind === 'person' ? <label>Collaborateur responsable<select required disabled={!options} value={draft.ownerPersonId} onChange={(event) => change('ownerPersonId', event.target.value)}><option value="">Choisir un collaborateur</option>{objective?.ownerKind === 'person' && objective.ownerPersonId && !options?.people.some((person) => person.id === objective.ownerPersonId) ? <option value={objective.ownerPersonId}>{objective.ownerLabel} (responsable actuel)</option> : null}{options?.people.map((person) => <option key={person.id} value={person.id}>{person.label}</option>)}</select></label>
          : draft.ownerKind === 'vessel' ? <label>Navire responsable<select required disabled={!options} value={draft.ownerVesselId} onChange={(event) => change('ownerVesselId', event.target.value)}><option value="">Choisir un navire</option>{objective?.ownerKind === 'vessel' && objective.ownerVesselId && !options?.vessels.some((vessel) => vessel.id === objective.ownerVesselId) ? <option value={objective.ownerVesselId}>{objective.ownerLabel} (responsable actuel)</option> : null}{options?.vessels.map((vessel) => <option key={vessel.id} value={vessel.id}>{vessel.label}</option>)}</select></label>
            : draft.ownerKind === 'office' ? <label>{pilotOptions ? 'Pilote ou bureau' : 'Bureau responsable'}
              <input required list={pilotsId} maxLength={200} placeholder="Armement - Cherbourg" value={draft.ownerLabel}
                onChange={(event) => change('ownerLabel', event.target.value)} />
              <datalist id={pilotsId}>{pilots.map((name) => <option key={name} value={name} />)}</datalist>
            </label>
              : <div className="qhse-policy-owner-current"><strong>Responsable actuel</strong><span>{draft.ownerLabel || 'Responsable à préciser'}</span></div>}
      </div>}
      {(!objective || !renderPilots) && dates}
      {objective && !renderPilots ? <p className="qhse-policy-muted">La progression se met à jour en ajoutant un suivi.</p> : null}
    </fieldset>
  </>;
  return { fields, getDraft, ready: Boolean(options) };
}

export function usePolicyUpdateForm(initialProgress: number, saving: boolean, completedByLevels = false) {
  const [enteredProgress, setProgress] = useState(String(initialProgress));
  const progress = completedByLevels ? '100' : enteredProgress;
  const [occurredOn, setOccurredOn] = useState(qhsePolicyToday);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState('');
  const fields = <fieldset disabled={saving} className="qhse-policy-fields">
    <div className="qhse-policy-fields__pair">
      <label>Date du suivi<input required type="date" min="1900-01-01" max={qhsePolicyToday()}
        value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} /></label>
      <label>Progression (%)<input required type="number" min={0} max={100} step="0.01"
        readOnly={completedByLevels} value={progress} onChange={(event) => setProgress(event.target.value)} /></label>
    </div>
    <label>Note de suivi<textarea required rows={3} maxLength={10000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
    <QhsePolicyFilePicker files={files} onChange={setFiles} onError={setFileError} busy={saving} />
    <p className="qhse-policy-muted">Le suivi conserve sa date, son auteur et ses pièces jointes dans l’historique.</p>
  </fieldset>;
  return { fields, fileError, files, draft: { progress: Number(progress), occurredOn, note } };
}
