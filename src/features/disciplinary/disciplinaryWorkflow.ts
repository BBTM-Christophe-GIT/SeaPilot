import type { SupabaseClient } from '@supabase/supabase-js';
import type { DisciplinaryCase, DisciplinaryLetter, LetterKind } from './disciplinaryModel';

export interface Reviewer { id: string; name: string; function: string; personId: number | null }
export interface WorkflowEvent { id: string; actor_name: string; kind: string; detail: Record<string, string>; created_at: string }
export type FollowUp = {
  step: string; date: string; note: string; draft_id?: string; step_id?: string; document_id?: string; related_step?: ProcedureStep;
};
export interface ValidatedLetter { id: string; letter: DisciplinaryLetter; validated_at: string }
export interface CaseHistory { letters: ValidatedLetter[]; events: WorkflowEvent[] }
export const EMPTY_CASE_HISTORY: CaseHistory = { letters: [], events: [] };
export const STEP_TABS = [
  { key: 'facts', label: 'Faits' },
  { key: 'summons_sent', label: 'Convocation' },
  { key: 'interview', label: 'Entretien' },
  { key: 'notification_sent', label: 'Notification' },
  { key: 'sanction_started', label: 'Début de sanction' },
  { key: 'sanction_ended', label: 'Fin de sanction' },
  { key: 'closed', label: 'Clôture' },
] as const;
export type ProcedureStep = typeof STEP_TABS[number]['key'];
export type CaseTab = ProcedureStep | 'documents' | 'timeline';
export function stepsForCase(record: DisciplinaryCase | null) {
  return record?.data.sanction === 'licenciement'
    ? STEP_TABS.filter(tab => tab.key !== 'sanction_started' && tab.key !== 'sanction_ended')
    : STEP_TABS;
}
export const LETTER_STEP: Record<LetterKind, ProcedureStep> = {
  conservatoire: 'facts', convocation: 'summons_sent', notification: 'notification_sent',
};
export function stepForCase(record: DisciplinaryCase) {
  const savedStep = record.last_step?.[0]?.step;
  return stepsForCase(record).find(tab => tab.key === savedStep)?.key ?? (savedStep ? 'notification_sent' : 'facts');
}
export const PROCEDURE_STEPS: Record<string, string> = {
  note: 'Note de suivi',
  facts: 'Faits constatés', summons_sent: 'Convocation envoyée', interview: 'Entretien réalisé',
  notification_sent: 'Sanction notifiée', sanction_started: 'Début de la sanction', sanction_ended: 'Fin de la sanction', closed: 'Dossier clôturé',
};
export function isProcedureStep(event: WorkflowEvent) {
  return event.kind === 'procedure' && event.detail.step !== 'note' && Object.hasOwn(PROCEDURE_STEPS, event.detail.step);
}
export function caseStatus(step?: string) {
  return step && step !== 'note' && Object.hasOwn(PROCEDURE_STEPS, step) ? PROCEDURE_STEPS[step] : 'En préparation';
}
export const EVENT_LABELS: Record<string, string> = {
  new_letter: 'Nouveau courrier préparé', create: 'Dossier créé', save: 'Dossier enregistré',
  issuer: 'Émetteur changé', validate: 'Courrier validé', procedure: 'Étape réalisée',
};
export type WorkflowAction = 'create' | 'save' | 'issuer' | 'procedure' | 'new_letter';
export async function mutateDisciplinaryCase(client: SupabaseClient, record: DisciplinaryCase, action: WorkflowAction, payload: Record<string, unknown> = {}) {
  const { data, error } = action === 'new_letter'
    ? await client.rpc('disciplinary_start_letter', { target_case: record.id, expected_version: record.updated_at })
    : await client.rpc('disciplinary_mutate', { action, target_case: record.id, expected_version: record.updated_at || null, payload });
  if (error) throw error;
  if (!data) throw new Error('Dossier inaccessible. Actualisez la page.');
  window.dispatchEvent(new Event(DISCIPLINARY_NOTIFICATIONS_CHANGED));
  return data as DisciplinaryCase;
}
export async function fetchCaseHistory(client: SupabaseClient, id: string): Promise<CaseHistory> {
  const [events, letters] = await Promise.all([
    client.from('disciplinary_events').select('id,actor_name,kind,detail,created_at').eq('case_id', id).in('kind', Object.keys(EVENT_LABELS)).order('created_at', { ascending: false }),
    client.from('disciplinary_validated_letters').select('id,letter,validated_at').eq('case_id', id).order('validated_at', { ascending: false }),
  ]);
  for (const result of [events, letters]) if (result.error) throw result.error;
  return { letters: letters.data || [], events: events.data || [] };
}
export const DISCIPLINARY_NOTIFICATIONS_CHANGED = 'seapilot:disciplinary-notifications';
export interface DisciplinaryNotification { id: string; case_id: string; title: string; created_at: string }
export async function fetchDisciplinaryNotifications(client: SupabaseClient): Promise<DisciplinaryNotification[]> {
  const { data, error } = await client.rpc('disciplinary_bell_notifications');
  if (error) throw error;
  return data || [];
}
export async function markDisciplinaryNotificationRead(client: SupabaseClient, id: string) {
  const { error } = await client.from('disciplinary_notifications').update({ read_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}
