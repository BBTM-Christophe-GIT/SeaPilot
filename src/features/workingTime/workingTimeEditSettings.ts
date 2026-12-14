import type { SupabaseClient } from '@supabase/supabase-js';

export interface WorkingTimeEditSettings {
  enabled: boolean;
  canModifyRecordedData: boolean;
}

function parseEditSettings(data: unknown): WorkingTimeEditSettings {
  const row = data as { unrestricted_editing_enabled?: unknown; can_use_unrestricted_editing?: unknown } | null;
  if (typeof row?.unrestricted_editing_enabled !== 'boolean' || typeof row.can_use_unrestricted_editing !== 'boolean') {
    throw new Error('Le réglage de modification du registre est indisponible.');
  }
  return { enabled: row.unrestricted_editing_enabled, canModifyRecordedData: row.can_use_unrestricted_editing };
}

export async function fetchWorkingTimeEditSettings(client: SupabaseClient): Promise<WorkingTimeEditSettings> {
  const { data, error } = await client.rpc('working_time_get_edit_settings');
  if (error) throw error;
  return parseEditSettings(data);
}

export async function saveWorkingTimeEditSettings(client: SupabaseClient, enabled: boolean): Promise<WorkingTimeEditSettings> {
  const { data, error } = await client.rpc('working_time_save_edit_settings', { p_unrestricted_editing_enabled: enabled });
  if (error) throw error;
  return parseEditSettings(data);
}
