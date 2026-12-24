import { createContext, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../permissions/roles';
import {
  canShowPlanningHolidays, DEFAULT_PLANNING_HOLIDAY_PERMISSIONS,
  fetchPlanningHolidayPermissions, type PlanningHolidayPermissions,
} from './planningHolidayPermissions';
import { planningOfficeMatcher } from './planningOffices';
import { planningPublicHolidays } from './planningPublicHolidays';
import type { PlanningVessel } from './planningQueries';

interface OfficeHolidays {
  isOffice: ReturnType<typeof planningOfficeMatcher>;
  dates: { date: string; title: string; column: number }[];
}

export const PlanningOfficeHolidayContext = createContext<OfficeHolidays | null>(null);

export function usePlanningOfficeHolidays(
  client: SupabaseClient | null,
  roles: readonly RoleKey[],
  preview: boolean,
  days: readonly { date: string }[],
  vessels: readonly PlanningVessel[],
) {
  const [settings, setSettings] = useState<{ client: SupabaseClient; permissions: PlanningHolidayPermissions }>();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!client || preview) return;
    let active = true;
    fetchPlanningHolidayPermissions(client).then(
      permissions => { if (active) setSettings({ client, permissions }); },
      () => { if (active) setSettings(undefined); },
    );
    return () => { active = false; };
  }, [client, preview]);

  const permissions = preview ? DEFAULT_PLANNING_HOLIDAY_PERMISSIONS
    : settings?.client === client ? settings.permissions : undefined;
  const allowed = !!permissions && canShowPlanningHolidays(permissions, roles);
  const holidays = useMemo(() => {
    if (!allowed || !enabled) return null;
    const labels = planningPublicHolidays(days);
    const dates = days.flatMap(({ date }, index) => {
      const title = labels.get(date);
      return title ? [{ date, title, column: index + 2 }] : [];
    });
    return { dates, isOffice: planningOfficeMatcher(vessels) };
  }, [allowed, days, enabled, vessels]);
  return { allowed, holidays, enabled, setEnabled };
}
