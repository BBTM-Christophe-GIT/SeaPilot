// Native DPRs store the Paris clock in a timestamptz without converting it.
// SharePoint imports are actual instants and must retain their explicit offset.
export function dprPortClock(timestamp: string, sourceLabel: string): string {
  return sourceLabel === 'sharepoint' ? timestamp : timestamp.slice(0, 16);
}

const parisDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function dprPortDay(timestamp: string, sourceLabel?: string): string {
  // Older, already loaded snapshots have no source metadata. Preserve their
  // explicit instants. New database rows always supply the label, even if empty.
  const clock = sourceLabel === undefined ? timestamp : dprPortClock(timestamp, sourceLabel);
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(clock)) return clock.slice(0, 10);
  const instant = Date.parse(clock);
  return Number.isFinite(instant) ? parisDate.format(instant) : clock.slice(0, 10);
}
