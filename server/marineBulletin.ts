function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Bulletin météo spécial Météo-France incomplet ou illisible.');
}

function record(value: unknown) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function line(value: unknown) {
  check(typeof value === 'string');
  return value.trim();
}

function instant(value: unknown) {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value));
  const date = new Date(value);
  check(Number.isFinite(date.getTime()) && date.toISOString() === (value.includes('.') ? value : value.replace('Z', '.000Z')));
  return date.toISOString();
}

function readBlock(value: unknown) {
  const block = record(value);
  const zones = block.domain_id;
  check(Array.isArray(zones) && zones.length && zones.every(zone => typeof zone === 'string'));
  check(Array.isArray(block.text_items));
  const lines = block.text_items.flatMap(item => {
    const { title, text } = record(item);
    return [line(title ?? ''), line(text ?? '')];
  }).filter(Boolean);
  check(lines.length);
  const title = line(block.bloc_title);
  const text = [title, ...lines].filter(Boolean).join('\n');
  // Sea-state notes follow the forecasts and have no validity of their own.
  const note = /^informations compl[ée]mentaires/i.test(title) && !block.begin_time && !block.end_time;
  return { zones, text, note, begin: block.begin_time, end: block.end_time };
}

export function marineBulletin(report: unknown, zone: string, now: number) {
  const data = record(report);
  const shared = data.domain_id === 'BMSCOTE-02' && /^BMSCOTE-02-0[1-4]$/.test(zone);
  check(data.report_type === 'marine' && (data.domain_id === zone || shared));
  check(data.report_subtype === (zone.startsWith('BMSCOTE-') ? 'BMS_cote_fr' : 'BMS_large_fr'));
  check(typeof data.update_time === 'number' && Number.isSafeInteger(data.update_time) && data.update_time > 0);
  const issued = data.update_time * 1000;
  check(issued <= now);
  const title = line(data.report_title);
  check(title && Array.isArray(data.text_bloc_item) && data.text_bloc_item.length);
  const [header, ...blocks] = data.text_bloc_item.map(readBlock);
  check(!header.begin && !header.end);
  if (/avis d['’]annulation du bms/i.test(header.text)) return null;
  const number = header.text.match(/\bbms (?:c[oô]te|large) [^\n]*?num[ée]ro\s+(\d+)\b/i)?.[1];
  check(number && blocks.length);

  // A single report may cover multiple sectors with different validity periods.
  // Keep the entire sequence (including a later resumption) for this sector only.
  const selected = blocks.filter(block => block.zones.includes(zone));
  if (!selected.length && shared && blocks.every(block => block.zones.some(id => /^BMSCOTE-02-0[1-4]$/.test(id)))) return null;
  check(selected.length);
  const periods = selected.filter(block => !block.note).map(block => {
    const begin = block.begin == null || block.begin === '' ? null : instant(block.begin);
    const end = instant(block.end);
    check((!begin || begin < end) && Date.parse(end) < issued + 72 * 3_600_000);
    return { begin, end };
  });
  check(periods.length);
  const expiresAt = periods.map(period => period.end).sort().at(-1)!;
  if (Date.parse(expiresAt) <= now) return null;
  const startsAt = periods[0].begin;
  const text = [title, header.text, ...selected.map(block => block.text)].join('\n\n');
  return { number, issuedAt: new Date(issued).toISOString(), startsAt, expiresAt, text };
}
