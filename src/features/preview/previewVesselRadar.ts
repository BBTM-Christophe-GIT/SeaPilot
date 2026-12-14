import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchProcessPerformanceDetails } from '../home/processPerformanceQueries';
import { performanceToday } from '../home/processPerformance';

export async function previewVesselRadar(client: SupabaseClient, ids: unknown) {
  const fixtures = await fetchProcessPerformanceDetails(client, ['admin'], performanceToday(), null,
    ['humanResources', 'annualReviews', 'emergencyExercises', 'internalAudits', 'certificates', 'procedures', 'purchaseRequests'],
    { entityIds: Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : [] });
  const data = Object.fromEntries(fixtures.entities.filter((asset) => asset.processesLoaded)
    .map((asset) => [asset.id, Object.fromEntries(asset.processes.map((item) => {
      const criteria = Object.fromEntries(item.criteria.map((criterion) => [criterion.id, criterion.score]));
      const people = item.evaluatedPeople ?? 0;
      if (item.key === 'humanResources') return [item.key, { score: item.score, people }];
      if (item.key === 'emergencyExercises') {
        const { covered, closed } = item.exerciseTotals ?? { covered: 0, closed: 0 };
        return [item.key, { score: item.score, criteria, people, covered, closed,
          weights: Object.fromEntries(item.criteria.map((criterion) => [criterion.id, criterion.weight])), tbt: item.exercisePresence?.bonusTbt }];
      }
      return [item.key, { score: item.score, criteria }];
    }))]));
  return { data, error: null };
}
