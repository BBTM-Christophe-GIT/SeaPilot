import { XMLParser } from 'fast-xml-parser';
import { VIGILANCE_MAX_AGE, type VigilanceMap, type VigilancePeriod } from '../src/features/home/vessels/weather/vigilanceModel.js';

// Météo-France, Vigilance Métropole V6, CDP_CARTE_EXTERNE.
// https://www.data.gouv.fr/datasets/vigilance-meteorologique-archivee
const origin = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/';
const hour = 3_600_000;
const hazards = ['', 'Vent', 'Pluie-inondation', 'Orages', 'Crues', 'Neige-verglas', 'Canicule', 'Grand froid', 'Avalanches', 'Vagues-submersion'];
const colors = [null, null, 'yellow', 'orange', 'red'] as const;
const parser = new XMLParser({ processEntities: false, parseTagValue: false, isArray: name => name === 'Contents' });

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Carte de vigilance Météo-France indisponible ou périmée.');
}

async function download(fetcher: typeof fetch, path: string, signal: AbortSignal, limit: number) {
  const response = await fetcher(origin + path, { signal, redirect: 'error', credentials: 'omit', cache: 'no-store' });
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel();
    throw new Error('Téléchargement de la vigilance Météo-France impossible.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      limit -= value.byteLength;
      check(limit >= 0);
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
}

async function latestKey(fetcher: typeof fetch, date: number, signal: AbortSignal) {
  const day = new Date(date).toISOString().slice(0, 10).replaceAll('-', '/');
  const prefix = 'data/vigilance/metropole/' + day + '/';
  const xml = await download(fetcher, '?list-type=2&prefix=' + prefix, signal, 512_000);
  const listing = parser.parse(xml, true)?.ListBucketResult;
  check(listing?.Prefix === prefix && listing.IsTruncated === 'false');
  let latest = '';
  for (const { Key } of listing.Contents ?? []) {
    if (typeof Key === 'string' && Key.startsWith(prefix)
      && /^\d{6}\/CDP_CARTE_EXTERNE\.json$/.test(Key.slice(prefix.length)) && Key > latest) latest = Key;
  }
  return latest;
}

function instant(value: unknown): number {
  check(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value));
  const time = Date.parse(value);
  check(Number.isFinite(time) && new Date(time).toISOString() === value.replace('Z', '.000Z'));
  return time;
}

// A single warning often spans the two J/J+1 blocks. Keep severity changes
// and gaps separate, including a later escalation for the same phenomenon.
function continuousPeriods(entries: VigilancePeriod[]): VigilancePeriod[] {
  const result: VigilancePeriod[] = [];
  entries.sort((a, b) => a.zone.localeCompare(b.zone) || a.phenomenon.localeCompare(b.phenomenon)
    || a.color.localeCompare(b.color) || a.start.localeCompare(b.start));
  for (const entry of entries) {
    const last = result.at(-1);
    if (last && last.zone === entry.zone && last.phenomenon === entry.phenomenon
      && last.color === entry.color && entry.start <= last.end) {
      if (entry.end > last.end) last.end = entry.end;
    } else result.push(entry);
  }
  return result.sort((a, b) => a.start.localeCompare(b.start));
}

function decode(text: string, now: number): VigilanceMap {
  const product = JSON.parse(text)?.product;
  check(product?.domain_id === 'FRA' && product.warning_type === 'vigilance' && product.type_cdp === 'cdp_carte_externe');
  const issued = instant(product.update_time);
  check(issued <= now && now - issued < VIGILANCE_MAX_AGE);
  check(Array.isArray(product.periods) && product.periods.length >= 1 && product.periods.length <= 2);
  const alerts: VigilancePeriod[] = [];
  let current = false;
  for (const block of product.periods) {
    const from = instant(block.begin_validity_time), to = instant(block.end_validity_time);
    check(from < to && to - from <= 25 * hour && to <= issued + 49 * hour);
    if (to <= now) continue;
    if (from <= now) current = true;
    const domains = block.timelaps?.domain_ids;
    check(Array.isArray(domains) && domains.length > 0);
    let hasDepartment = false;
    for (const domain of domains) {
      const zone = domain.domain_id;
      // Only departments and whole departmental coastlines are mapped.
      check(typeof zone === 'string');
      if (!/^(?:0[1-9]|1\d|2[AB1-9]|[3-8]\d|9[0-5])(?:10)?$/.test(zone)) continue;
      if (zone.length === 2) hasDepartment = true;
      check(Array.isArray(domain.phenomenon_items) && domain.phenomenon_items.length > 0);
      for (const item of domain.phenomenon_items) {
        check(typeof item.phenomenon_id === 'string' && /^[1-9]$/.test(item.phenomenon_id));
        const phenomenon = hazards[Number(item.phenomenon_id)];
        check(Array.isArray(item.timelaps_items));
        // Crues has a daily maximum but no hourly timeline in V6.
        const slots = item.timelaps_items.length ? item.timelaps_items : [{
          begin_time: block.begin_validity_time, end_time: block.end_validity_time, color_id: item.phenomenon_max_color_id,
        }];
        check(item.timelaps_items.length || item.phenomenon_id === '4');
        for (const { begin_time: start, end_time: end, color_id: level } of slots) {
          const begin = instant(start), finish = instant(end);
          check(begin >= from && begin < finish && finish <= to && Number.isInteger(level) && level >= 1 && level <= 4);
          const color = colors[level];
          if (!color || finish <= now) continue;
          alerts.push({ zone, phenomenon, color, start, end });
        }
      }
    }
    check(hasDepartment);
  }
  check(current);
  return { issuedAt: product.update_time, periods: continuousPeriods(alerts) };
}

/** One national snapshot shared across vessels. No vessel details leave SeaPilot. */
export function createVigilanceReader(fetcher: typeof fetch = fetch, now: () => number = Date.now): () => Promise<VigilanceMap> {
  let cached: { expires: number; promise: Promise<VigilanceMap> } | undefined;
  async function load(at: number) {
    const signal = AbortSignal.timeout(6_000);
    // Before the first issue of the UTC day the current forecast is in yesterday's file.
    const key = await latestKey(fetcher, at, signal) || await latestKey(fetcher, at - 24 * hour, signal);
    check(key);
    const text = await download(fetcher, key, signal, 1_000_000);
    return decode(text, now());
  }
  return () => {
    const at = now();
    if (cached && at < cached.expires) return cached.promise;
    const entry = { expires: at + 300_000, promise: load(at) };
    cached = entry;
    void entry.promise.then(map => {
      entry.expires = Math.min(entry.expires, Date.parse(map.issuedAt) + VIGILANCE_MAX_AGE, ...map.periods.map(p => Date.parse(p.end)));
    }, () => { if (entry === cached) cached = undefined; });
    return entry.promise;
  };
}
