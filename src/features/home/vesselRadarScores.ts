import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProcessPerformance, ProcessPerformanceCriterion } from './processPerformance';
import type { ProcessPerformanceDashboard } from './processPerformanceQueries';

type Fields = Record<string, unknown>;

// The other registers are already read by vessel, with identical data for all
// authorized crew. These six depend on private rows, legacy links or publication.
const shared = new Set(['humanResources', 'emergencyExercises', 'purchases', 'fleet', 'internalAudits', 'procedures']);
const object = (value: unknown): Fields => value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};
const percentage = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 100;
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;

function unavailable(process: ProcessPerformance): ProcessPerformance {
  // Never substitute a personal or watch percentage when the shared read failed.
  return { ...process, score: null, criteria: [], summary: '', scopeNote: 'Score du navire indisponible',
    unavailableSources: ['Indicateurs du navire'] };
}

function sharedProcess(process: ProcessPerformance, value: unknown, fullDetails: boolean): ProcessPerformance {
  if (!shared.has(process.key)) return process;
  const row = object(value);
  const score = row.score;
  if (score !== null && !percentage(score)) return unavailable(process);
  const base = { ...process, score, unavailableSources: [], vesselScore: true, detailsUnavailable: !!process.unavailableSources.length };
  const people = row.people;
  if (process.key === 'humanResources') {
    if (!count(people)) return unavailable(process);
    const common = { id: 'crew', label: 'Suivi RH du navire', score, weight: 100,
      detail: 'Affectations du jour, toutes bordées confondues. Les dossiers individuels restent soumis à vos droits.' };
    return { ...base, evaluatedPeople: people, scopeNote: 'Toutes les bordées · ' + people + (people > 1 ? ' personnes' : ' personne'),
      summary: 'Suivi des personnes affectées au navire aujourd’hui',
      criteria: fullDetails && score === process.score && !process.unavailableSources.length ? process.criteria : [common] };
  }
  const scores = object(row.criteria);
  const weights = object(row.weights);
  if (process.key === 'emergencyExercises') {
    const { covered, closed } = row;
    if (!count(people) || !count(covered) || !count(closed) || covered > closed
      || score !== (closed ? Math.round(100 * covered / closed) : null)) return unavailable(process);
    const criteria = process.criteria.flatMap((criterion): ProcessPerformanceCriterion[] => {
      const rate = scores[criterion.id];
      const weight = weights[criterion.id];
      if (!(rate === null || percentage(rate)) || !percentage(weight)) return [];
      return [{ ...criterion, score: rate, weight,
        detail: 'Taux de couverture des obligations closes de ce type, toutes bordées confondues. Le poids dépend du nombre d’obligations.' }];
    });
    return { ...base, criteria, evaluatedPeople: people, exerciseTotals: { covered, closed }, scopeNote: 'Toutes les bordées · ' + people + (people > 1 ? ' personnes évaluées' : ' personne évaluée'),
      summary: covered + '/' + closed + ' obligations closes couvertes' + (count(row.tbt) ? ' · ' + row.tbt + ' participations TBT hors score' : '') };
  }
  const criteria = process.criteria.map((criterion) => {
    const rate = scores[criterion.id];
    return { ...criterion, score: percentage(rate) ? rate : null };
  });
  const consistent = !process.unavailableSources.length && process.score === score
    && criteria.every((criterion, index) => criterion.score === process.criteria[index].score);
  const published = process.key === 'procedures';
  return { ...base, criteria,
    scopeNote: published ? 'Procédures publiées du navire' : consistent ? process.scopeNote : 'Ensemble du navire',
    summary: consistent && !published ? process.summary : 'Les actions affichées dépendent de vos droits.' };
}

/** One server read for all selected ships. No names, HR criteria, actions or
 * documents are taken from the aggregate response. Never modify cached details. */
export async function withVesselRadarScores(client: SupabaseClient, details: ProcessPerformanceDashboard,
  fullDetails: boolean): Promise<ProcessPerformanceDashboard> {
  const primaryId = details.singleVesselId;
  const ids = new Set<number>();
  const collect = (id: number, processes: ProcessPerformance[]) => {
    if (processes.some((item) => shared.has(item.key))) ids.add(id);
  };
  if (primaryId) collect(primaryId, details.processes);
  for (const entity of details.entities) {
    if (entity.assetKind === 'vessel' && entity.processesLoaded) collect(entity.id, entity.processes);
  }
  if (!ids.size) return details;
  let result: Fields = {};
  try {
    const { data, error } = await client.rpc('vessel_radar_scores', { target_vessel_ids: [...ids] });
    if (!error) result = object(data);
  } catch { /* Fail closed and keep separately authorized actions accessible. */ }
  function apply(id: number, processes: ProcessPerformance[]) {
    const vessel = object(result[id]);
    return processes.map((process) => sharedProcess(process, vessel[process.key], fullDetails));
  }
  const primary = primaryId && details.entities.find((entity) => entity.id === primaryId);
  return { ...details,
    scopeLabel: primary ? 'Votre périmètre · ' + primary.name + ' · Toutes les bordées' : details.scopeLabel,
    processes: primaryId ? apply(primaryId, details.processes) : details.processes,
    entities: details.entities.map((entity) => ids.has(entity.id) && entity.processesLoaded
      ? { ...entity, processes: apply(entity.id, entity.processes) } : entity),
  };
}
