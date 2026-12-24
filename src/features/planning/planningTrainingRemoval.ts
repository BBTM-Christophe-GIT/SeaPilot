import type { SupabaseClient } from '@supabase/supabase-js';
import { throwPlanningDataError } from './planningErrors';
import type { PlanningHrTraining } from './planningHrTrainings';
import { planningEventAtSeaOn } from './planningModel';
import type { TrainingConflict } from './planningTrainingLayout';

export async function removePlanningTrainingSeaDays(
  client: SupabaseClient, training: PlanningHrTraining, conflicts: TrainingConflict[],
) {
  const cells = conflicts.map(({ date, event }) => {
    const eventId = Number(event.id.split('-')[1]);
    if (date < training.startsOn || date > training.endsOn || !planningEventAtSeaOn(event, date)
      || (event.personId !== null && event.personId !== training.personId)
      || !Number.isSafeInteger(eventId) || eventId <= 0 || event.id !== `${event.kind}-${eventId}`
      || (event.kind === 'assignment' && eventId !== event.assignmentId)) {
      throw new Error('Ces journées ne correspondent plus à la formation. Actualisez le planning.');
    }
    return { eventKind: event.kind, eventId, vesselId: event.vesselId, workDate: date };
  });
  if (!cells.length || cells.length > 744) throw new Error('Sélectionnez entre 1 et 744 cases en conflit.');
  const { error } = await client.rpc('remove_planning_training_sea_days', {
    p_person_id: training.personId, p_action_ids: training.sourceIds ?? [training.id], p_cells: cells,
  });
  if (error?.message === 'PLANNING_TRAINING_CHANGED') {
    throw new Error('La formation ou l’affectation a changé. Aucune journée supprimée. Actualisez le planning.');
  }
  if (error) throwPlanningDataError('remove-planning-training-sea-days', 'Impossible de supprimer les jours en mer.', error);
}
