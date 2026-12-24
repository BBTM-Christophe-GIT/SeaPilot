import { createContext, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../permissions/roles';
import {
  canShowPlanningHolidays, DEFAULT_PLANNING_HOLIDAY_PERMISSIONS,
  fetchPlanningHolidayPermissions, savePlanningHolidayPreference, type PlanningHolidayPermissions,
} from './planningHolidayPermissions';
import { planningOfficeMatcher } from './planningOffices';
import { planningPublicHolidays } from './planningPublicHolidays';
import type { PlanningVessel } from './planningQueries';

interface OfficeHolidays {
  isOffice: ReturnType<typeof planningOfficeMatcher>;
  dates: { date: string; title: string; column: number }[];
}

export const PlanningOfficeHolidayContext = createContext<OfficeHolidays | null>(null);

interface HolidaySettings {
  client: SupabaseClient;
  userId: string | undefined;
  permissions: PlanningHolidayPermissions;
  saving: boolean;
  error: string;
}

export function usePlanningOfficeHolidays(
  client: SupabaseClient | null,
  userId: string | undefined,
  roles: readonly RoleKey[],
  preview: boolean,
  days: readonly { date: string }[],
  vessels: readonly PlanningVessel[],
) {
  const [settings, setSettings] = useState<HolidaySettings>();
  const [previewEnabled, setPreviewEnabled] = useState(false);
  useEffect(() => {
    if (!client || preview) return;
    let active = true;
    fetchPlanningHolidayPermissions(client).then(
      permissions => { if (active) setSettings({ client, userId, permissions, saving: false, error: '' }); },
      () => { if (active) setSettings(undefined); },
    );
    return () => { active = false; };
  }, [client, userId, preview]);

  // Supabase reuses the same client across sign-ins. Never show another user's choice.
  const current = !preview && settings?.client === client && settings.userId === userId ? settings : undefined;
  const permissions = preview ? DEFAULT_PLANNING_HOLIDAY_PERMISSIONS : current?.permissions;
  const allowed = !!permissions && canShowPlanningHolidays(permissions, roles);
  const enabled = allowed && (preview ? previewEnabled : permissions.enabled);

  async function toggle() {
    if (!allowed) return;
    if (preview) {
      setPreviewEnabled(value => !value);
      return;
    }
    if (!current || current.saving) return;
    const pending = { ...current, permissions: { ...current.permissions, enabled: !enabled }, saving: true, error: '' };
    setSettings(pending);
    try {
      await savePlanningHolidayPreference(current.client, !enabled);
      setSettings(latest => latest === pending ? { ...pending, saving: false } : latest);
    } catch {
      setSettings(latest => latest === pending
        ? { ...current, error: 'Le choix « Jours fériés » n’a pas pu être enregistré. Réessayez.' }
        : latest);
    }
  }

  const holidays = useMemo(() => {
    if (!enabled) return null;
    const labels = planningPublicHolidays(days);
    const dates = days.flatMap(({ date }, index) => {
      const title = labels.get(date);
      return title ? [{ date, title, column: index + 2 }] : [];
    });
    return { dates, isOffice: planningOfficeMatcher(vessels) };
  }, [days, enabled, vessels]);
  return { allowed, holidays, enabled, toggle, saving: current?.saving ?? false, error: current?.error };
}
