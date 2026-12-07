import type { MaradRow, MaradValue } from './maradData';

const parisMonth = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric' });

export function parisMonthIndex(date: Date): number {
  const parts = parisMonth.formatToParts(date);
  const year = Number(parts.find(({ type }) => type === 'year')?.value);
  const month = Number(parts.find(({ type }) => type === 'month')?.value);
  return year * 12 + month - 1;
}

export function maradMonthIndex(value: MaradValue | undefined): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const day = value.slice(0, 10);
  const calendarDate = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== day) return null;

  const explicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const date = new Date(value.length === 10 || explicitOffset ? value : `${value}Z`);
  if (!Number.isFinite(date.getTime())) return null;
  return explicitOffset ? parisMonthIndex(date) : date.getUTCFullYear() * 12 + date.getUTCMonth();
}

export function maradCalendarMonth(index: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(Math.floor(index / 12), index % 12, 1);
  return date;
}

export interface MaradMonthlyBucket {
  overdueCritical: number;
  overdue: number;
  otherTasks: number;
  expiringParts: number;
}

export function summarizeMaradMonths(jobs: MaradRow[], parts: MaradRow[]) {
  const months = new Map<number, MaradMonthlyBucket>();
  let undatedJobs = 0;
  let undatedParts = 0;

  function record(month: number, field: keyof MaradMonthlyBucket) {
    let bucket = months.get(month);
    if (!bucket) {
      bucket = { overdueCritical: 0, overdue: 0, otherTasks: 0, expiringParts: 0 };
      months.set(month, bucket);
    }
    bucket[field]++;
  }

  for (const job of jobs) {
    const month = maradMonthIndex(job.dueDate);
    if (month === null) {
      undatedJobs++;
      continue;
    }
    const overdue = typeof job.status === 'string' && job.status.trim().toLowerCase() === 'overdue';
    record(month, !overdue ? 'otherTasks' : job.critical === true ? 'overdueCritical' : 'overdue');
  }
  for (const part of parts) {
    const month = maradMonthIndex(part.expiryDate);
    if (month === null) undatedParts++;
    else record(month, 'expiringParts');
  }

  return { months, undatedJobs, undatedParts };
}
