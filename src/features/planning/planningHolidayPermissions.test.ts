import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { ROLE_KEYS } from '../permissions/roles';
import {
  canShowPlanningHolidays, DEFAULT_PLANNING_HOLIDAY_PERMISSIONS,
  fetchPlanningHolidayPermissions, savePlanningHolidayPreference, setPlanningHolidayPermission,
} from './planningHolidayPermissions';

describe('Planning holiday button permissions', () => {
  it('uses the active company configuration and grants access through any enabled role', async () => {
    const data = { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, admin: false, marin: false, allowed: true };
    const rpc = vi.fn().mockResolvedValue({ data, error: null });
    const settings = await fetchPlanningHolidayPermissions({ rpc } as unknown as SupabaseClient);
    expect(rpc).toHaveBeenCalledWith('planning_holiday_permissions');
    expect(settings).toEqual(data);
    for (const role of ROLE_KEYS) {
      expect(canShowPlanningHolidays(DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, [role])).toBe(true);
      expect(canShowPlanningHolidays(settings, [role])).toBe(data[role]);
    }
    expect(canShowPlanningHolidays(settings, [])).toBe(false);
    expect(canShowPlanningHolidays(settings, ['admin', 'marin'])).toBe(false);
    expect(canShowPlanningHolidays(settings, ['marin', 'capitaine'])).toBe(true);
    expect(canShowPlanningHolidays({ ...settings, allowed: false }, ROLE_KEYS)).toBe(false);
  });

  it.each([null, {}, DEFAULT_PLANNING_HOLIDAY_PERMISSIONS,
    { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, allowed: true, enabled: 'false' },
    { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, allowed: true, capitaine: 'false' }])(
    'rejects a missing or malformed response instead of granting access', async (data) => {
      const rpc = vi.fn().mockResolvedValue({ data, error: null });
      await expect(fetchPlanningHolidayPermissions({ rpc } as unknown as SupabaseClient)).rejects.toThrow();
    },
  );

  it('saves the signed-in user choice without passing a target user, company or role', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await savePlanningHolidayPreference(client, false);
    expect(rpc).toHaveBeenCalledWith('planning_save_holiday_preference', { p_enabled: false });
    await expect(savePlanningHolidayPreference(client, true)).rejects.toThrow();
  });

  it('persists only the selected profile and checks the value returned by the server', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(setPlanningHolidayPermission(client, 'capitaine', false)).resolves.toBe(false);
    expect(rpc).toHaveBeenCalledWith('planning_set_holiday_permission', { p_role_key: 'capitaine', p_enabled: false });
    await expect(setPlanningHolidayPermission(client, 'capitaine', true)).rejects.toThrow();
  });
});
