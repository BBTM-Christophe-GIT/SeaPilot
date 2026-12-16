// The planning and the certificate calendar use the same local clock, including on board.
const paris = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function visitLocalTime(value: string | number): string {
  return paris.format(new Date(value)).replace(' ', 'T');
}

export function visitInstant(value: string, original?: string): string {
  // Retain the original instant, including a possible second occurrence of a clock time in October.
  if (original && visitLocalTime(original) === value) return original;
  const wall = Date.parse(value + 'Z');
  if (!Number.isFinite(wall)) throw new Error('Renseignez une date et une heure valides.');
  // Check both sides of a clock change so that an ambiguous or missing hour is never guessed.
  const day = 86_400_000;
  const offsets = new Set([wall - day, wall + day].map(time => Date.parse(visitLocalTime(time) + 'Z') - time));
  const matches = [...offsets].map(offset => wall - offset).filter(time => visitLocalTime(time) === value);
  if (matches.length !== 1) throw new Error('Cet horaire est inexistant ou ambigu lors du changement d’heure à Paris. Choisissez un autre horaire.');
  return new Date(matches[0]).toISOString();
}

export function moveVisitEnd(start: string, end: string, nextStart: string): string {
  const duration = Date.parse(end + 'Z') - Date.parse(start + 'Z');
  const next = Date.parse(nextStart + 'Z') + duration;
  return duration >= 0 && Number.isFinite(next) ? new Date(next).toISOString().slice(0, 16) : end;
}
