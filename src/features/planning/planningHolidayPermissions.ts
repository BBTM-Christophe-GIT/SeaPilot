import type { SupabaseClient } from '@supabase/supabase-js';
import { ROLE_KEYS, type RoleKey } from '../permissions/roles';

export type PlanningHolidayPermissions = Record<RoleKey, boolean> & { allowed?: boolean; enabled: boolean };

export const DEFAULT_PLANNING_HOLIDAY_PERMISSIONS: PlanningHolidayPermissions = {
  admin: true, direction: true, armement: true, capitaine: true, marin: true, enabled: false,
};

export function canShowPlanningHolidays(permissions: PlanningHolidayPermissions, roles: readonly RoleKey[]) {
  // The role directory visible to administrators can include other users.
  // Only preview data lacks the server's decision for the signed-in person.
  return permissions.allowed !== false && roles.some((role) => permissions[role] === true);
}

export async function fetchPlanningHolidayPermissions(client: SupabaseClient): Promise<PlanningHolidayPermissions> {
  const { data, error } = await client.rpc('planning_holiday_permissions');
  if (error) throw error;
  if (typeof data?.allowed !== 'boolean' || typeof data.enabled !== 'boolean'
    || !ROLE_KEYS.every((role) => typeof data[role] === 'boolean')) {
    throw new Error('Les droits d’affichage des jours fériés sont indisponibles.');
  }
  return data;
}

export async function savePlanningHolidayPreference(client: SupabaseClient, enabled: boolean): Promise<void> {
  const { data, error } = await client.rpc('planning_save_holiday_preference', { p_enabled: enabled });
  if (error) throw error;
  if (data !== enabled) throw new Error('La préférence d’affichage des jours fériés n’a pas été confirmée.');
}

export async function setPlanningHolidayPermission(client: SupabaseClient, role: RoleKey, enabled: boolean): Promise<boolean> {
  const { data, error } = await client.rpc('planning_set_holiday_permission', { p_role_key: role, p_enabled: enabled });
  if (error) throw error;
  if (data !== enabled) throw new Error('La modification du profil n’a pas été confirmée.');
  return data;
}
