import type { SupabaseClient } from '@supabase/supabase-js';
import type { KpiMeasurement } from './kpiProcessScores';
import { collectQhsePages } from './qhseReportData';

type Relation<T> = T[] | T | null;
interface Report {
  metrics: Relation<{ fuel_consumed_liters: number | null }>;
  calls: { port_name: string | null; arrival_at: string | null; departure_at: string | null; reasons: unknown[] }[];
}

// Only these two DPR readings are needed when there are no other additional targets.
// Keep the report's RLS scope and avoid loading unrelated HR, HSE and action plan records.
export async function fetchKpiDprMeasurements(client: SupabaseClient, ids: string[], cutoff: string, vesselId: number | null): Promise<KpiMeasurement[]> {
  const rows = await collectQhsePages<Report>((from, to) => {
    let query = client.from('dpr_reports')
      .select('id,metrics:dpr_daily_metrics(fuel_consumed_liters),calls:dpr_port_calls(port_name,arrival_at,departure_at,reasons:dpr_port_call_reasons(reason_type_key))')
      .is('deleted_at', null).in('status', ['submitted', 'validated'])
      .gte('report_date', cutoff.slice(0, 4) + '-01-01').lte('report_date', cutoff);
    if (vesselId !== null) query = query.eq('vessel_id', vesselId);
    return query.order('id').range(from, to);
  });
  let liters: number | null = null, calls = 0;
  for (const row of rows) {
    const fuel = (Array.isArray(row.metrics) ? row.metrics[0] : row.metrics)?.fuel_consumed_liters;
    if (fuel != null) liters = (liters ?? 0) + Number(fuel);
    for (const call of row.calls) {
      if (call.port_name?.trim() || call.arrival_at || call.departure_at || call.reasons.length) calls++;
    }
  }
  return [
    { id: 'environment.fuel', numericValue: liters === null ? null : liters / 1000 },
    { id: 'operations.calls', numericValue: rows.length ? calls : null },
  ].filter(({ id }) => ids.includes(id));
}
