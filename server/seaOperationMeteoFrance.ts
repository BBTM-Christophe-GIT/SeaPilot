import { SEA_METEO_FRANCE_SOURCE_URL, SEA_OPERATION_MARINE_SEARCH_KM, seaOperationEtaUtc, seaOperationForecastGrid, validateSeaOperationWeatherInput, type SeaOperationWeatherInput, type SeaOperationWaypointWeather } from '../src/features/seaOperations/seaOperationWeatherModel.js';
import { decodeMfwamPoint, decodeMfwamPoints, type MfwamPointForecast } from './seaOperationGrib.js';

// A slug can change and return HTTP 308. Keep the original attribution URL on historical captures.
const CATALOGUE = 'https://www.data.gouv.fr/api/1/datasets/65bd1a505a5b412989a84ca7/';
const HOUR = 3_600_000;
const TTL = 5 * 60_000;
const MAX_CATALOGUE = 2 * 1024 * 1024;
const MAX_FILE = 20 * 1024 * 1024;
const MAX_CACHE = 64 * 1024 * 1024;
const RESOURCE = /^https:\/\/meteofrance-pnt\.s3\.rbx\.io\.cloud\.ovh\.net\/pnt\/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\/vague-surcote\/MFWAM\/0025\/SP1\/vague-surcote-MFWAM__0025__SP1__(\d{3})H__(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\.grib2$/;

interface Resource { url: string; run: number; time: number; version: string }
interface State {
  catalogue?: { expires: number; resources: Resource[] };
  cataloguePending?: Promise<Resource[]>;
  files: Map<string, { expires: number; bytes: Uint8Array }>;
  filesPending: Map<string, Promise<Uint8Array>>;
  decodedPending: Map<string, Promise<MfwamPointForecast[]>>;
}
const states = new WeakMap<typeof fetch, State>();
function stateFor(fetcher: typeof fetch): State {
  let state = states.get(fetcher);
  if (!state) {
    state = { files: new Map(), filesPending: new Map(), decodedPending: new Map() };
    states.set(fetcher, state);
  }
  return state;
}

/** A caller leaving the form must not cancel a shared download used by another caller. */
function waitFor<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    void promise.then((value) => { signal.removeEventListener('abort', abort); resolve(value); },
      (error: unknown) => { signal.removeEventListener('abort', abort); reject(error); });
  });
}

async function boundedBody(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Les données Météo-France sont temporairement indisponibles.');
  }
  const length = response.headers.get('content-length');
  if (length !== null && (!Number.isSafeInteger(Number(length)) || Number(length) < 0 || Number(length) > limit)) {
    await response.body.cancel();
    throw new Error('La réponse Météo-France dépasse la taille autorisée.');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('La réponse Météo-France dépasse la taille autorisée.'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function resourcesFrom(value: unknown, now: number): Resource[] {
  if (!value || typeof value !== 'object' || !Array.isArray((value as Record<string, unknown>).resources)) {
    throw new Error('Le catalogue Météo-France est invalide.');
  }
  const rows = (value as { resources: unknown[] }).resources;
  if (rows.length > 512) throw new Error('Le catalogue Météo-France est trop volumineux.');
  return rows.flatMap((value) => {
    if (!value || typeof value !== 'object') return [];
    const row = value as Record<string, unknown>;
    if (row.format !== 'grib2' || typeof row.url !== 'string') return [];
    const match = RESOURCE.exec(row.url);
    if (!match || match[1] !== match[3]) return [];
    const run = Date.parse(match[1]);
    if (!Number.isFinite(run) || new Date(run).toISOString().replace('.000Z', 'Z') !== match[1]
      || run > now || run < now - 24 * HOUR || Number(match[2]) > 168) return [];
    if (row.filesize !== null && row.filesize !== undefined
      && (typeof row.filesize !== 'number' || !Number.isSafeInteger(row.filesize) || row.filesize <= 0 || row.filesize > MAX_FILE)) return [];
    const checksum = row.checksum && typeof row.checksum === 'object' ? (row.checksum as Record<string, unknown>).value : undefined;
    const version = typeof checksum === 'string' && checksum.length <= 128 ? checksum
      : typeof row.last_modified === 'string' && row.last_modified.length <= 64 ? row.last_modified : '';
    return [{ url: row.url, run, time: run + Number(match[2]) * HOUR, version }];
  });
}

function catalogue(state: State, fetcher: typeof fetch, now: number): Promise<Resource[]> {
  if (state.catalogue && state.catalogue.expires > now) return Promise.resolve(state.catalogue.resources);
  if (state.cataloguePending) return state.cataloguePending;
  const pending = (async () => {
    const response = await fetcher(CATALOGUE, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000) });
    const bytes = await boundedBody(response, MAX_CATALOGUE);
    const resources = resourcesFrom(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)), now);
    state.catalogue = { expires: now + TTL, resources };
    return resources;
  })().finally(() => { state.cataloguePending = undefined; });
  state.cataloguePending = pending;
  return pending;
}

function expireFiles(state: State, now: number) {
  for (const [key, file] of state.files) if (file.expires <= now) state.files.delete(key);
}
function file(state: State, resource: Resource, fetcher: typeof fetch, now: number): Promise<Uint8Array> {
  expireFiles(state, now);
  const key = `${resource.url}|${resource.version}`;
  const existing = state.files.get(key);
  if (existing) {
    state.files.delete(key);
    state.files.set(key, existing);
    return Promise.resolve(existing.bytes);
  }
  const running = state.filesPending.get(key);
  if (running) return running;
  if (state.filesPending.size >= 4) return Promise.reject(new Error('Le service Météo-France est occupé. Réessayez.'));
  const pending = (async () => {
    const response = await fetcher(resource.url, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000) });
    const bytes = await boundedBody(response, MAX_FILE);
    if (bytes.length < 20 || bytes[0] !== 71 || bytes[1] !== 82 || bytes[2] !== 73 || bytes[3] !== 66) throw new Error('Le fichier Météo-France est invalide.');
    state.files.set(key, { expires: now + TTL, bytes });
    let total = [...state.files.values()].reduce((sum, entry) => sum + entry.bytes.byteLength, 0);
    while (state.files.size > 4 || total > MAX_CACHE) {
      const oldest = state.files.keys().next().value!;
      total -= state.files.get(oldest)!.bytes.byteLength;
      state.files.delete(oldest);
    }
    return bytes;
  })().finally(() => { state.filesPending.delete(key); });
  state.filesPending.set(key, pending);
  return pending;
}

function finite(value: number | null, maximum: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum ? value : null;
}

function utcDeadline(time: number): string {
  const iso = new Date(time).toISOString();
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} à ${iso.slice(11, 16)} UTC`;
}

/** Explain the actual published window without treating a missing model hour as a service failure. */
function missingDeadline(resources: Resource[], target: number): string {
  if (resources.length === 0) return 'Aucune échéance Météo-France exploitable n’est actuellement publiée dans le catalogue. Réessayez plus tard.';
  const first = Math.min(...resources.map((entry) => entry.time));
  const last = Math.max(...resources.map((entry) => entry.time));
  if (target > last + HOUR / 2) return `ETA hors horizon Météo-France : dernière échéance disponible le ${utcDeadline(last)}. Actualisez les prévisions à l’approche du passage.`;
  if (target < first - HOUR / 2) return `L’ETA précède la première échéance Météo-France disponible : le ${utcDeadline(first)}.`;
  return `Une échéance Météo-France manque pour cette heure : aucune prévision publiée à moins de 30 minutes de l’ETA. Le catalogue couvre du ${utcDeadline(first)} au ${utcDeadline(last)}.`;
}

interface ForecastOptions { now?: number; signal?: AbortSignal; fetcher?: typeof fetch }

export async function loadMeteoFranceForecast(input: SeaOperationWeatherInput, options: ForecastOptions = {}) {
  return (await loadMeteoFranceForecasts([input], options))[0];
}

/** One authorised hour per request. Group by the published file as well (half-hour ties, missing hours). */
export async function loadMeteoFranceForecasts(inputs: SeaOperationWeatherInput[], options: ForecastOptions = {}): Promise<SeaOperationWaypointWeather[]> {
  const now = options.now ?? Date.now();
  options.signal?.throwIfAborted();
  const fetcher = options.fetcher ?? fetch;
  const state = stateFor(fetcher);
  const points = inputs.map(validateSeaOperationWeatherInput);
  const results = points.map(point => {
    const etaUtc = seaOperationEtaUtc(point.eta);
    return initialForecast(point, etaUtc, now);
  });
  const eligible = results.flatMap((result, index) => {
    const target = Date.parse(result.etaUtc);
    if (target < now) result.windMessage = result.wavesMessage = 'L’ETA est passée : les prévisions actuelles ne reconstituent pas la météo historique.';
    else if (result.latitude < 38 || result.latitude > 53 || result.longitude < -8 || result.longitude > 12)
      result.windMessage = result.wavesMessage = 'Ce point est hors du domaine MFWAM disponible (38–53° N, 8° O–12° E).';
    else return [{ index, target }];
    return [];
  });
  if (!eligible.length) return results;
  const resources = await waitFor(catalogue(state, fetcher, now), options.signal);
  const available = resources.filter(entry => entry.run <= now && entry.run >= now - 24 * HOUR);
  const groups = new Map<Resource, number[]>();
  for (const { index, target } of eligible) {
    const selected = available.filter(entry => Math.abs(entry.time - target) <= HOUR / 2)
      .sort((a, b) => b.run - a.run || Math.abs(a.time - target) - Math.abs(b.time - target) || a.time - b.time)[0];
    if (!selected) results[index].windMessage = results[index].wavesMessage = missingDeadline(available, target);
    else {
      const indices = groups.get(selected) ?? [];
      indices.push(index);
      groups.set(selected, indices);
    }
  }
  for (const [selected, indices] of groups) {
    options.signal?.throwIfAborted();
    const bytes = await waitFor(file(state, selected, fetcher, now), options.signal);
    options.signal?.throwIfAborted();
    const positions = indices.map(index => ({ latitude: points[index].latitude, longitude: points[index].longitude }));
    const decodeKey = `${selected.url}|${selected.version}|${JSON.stringify(positions)}`;
    let pending = state.decodedPending.get(decodeKey);
    if (!pending) {
      const decoding = positions.length === 1
        ? decodeMfwamPoint(bytes, positions[0], selected.time).then(value => [value])
        : decodeMfwamPoints(bytes, positions, selected.time);
      pending = decoding.finally(() => { state.decodedPending.delete(decodeKey); });
      state.decodedPending.set(decodeKey, pending);
    }
    const decoded = await waitFor(pending, options.signal);
    indices.forEach((index, i) => applyForecast(points[index], results[index], selected, decoded[i]));
  }
  return results;
}

function initialForecast(point: SeaOperationWeatherInput, etaUtc: string, now: number): SeaOperationWaypointWeather {
  const unavailable = 'Aucune prévision Météo-France disponible à cette ETA : horizon dépassé ou données manquantes.';
  return { pointId: point.pointId, latitude: point.latitude, longitude: point.longitude, etaUtc,
    fetchedAt: new Date(now).toISOString(), wind: null, waves: null, windMessage: unavailable, wavesMessage: unavailable,
    attribution: 'Météo-France', sourceUrl: SEA_METEO_FRANCE_SOURCE_URL };
}

function applyForecast(point: SeaOperationWeatherInput, result: SeaOperationWaypointWeather, selected: Resource, decoded: MfwamPointForecast) {
  const validTime = Date.parse(decoded.validTime);
  const marineFallback = decoded.marineFallback === true;
  const grid = seaOperationForecastGrid(point, decoded.latitude, decoded.longitude);
  const height = finite(decoded.heightMeters, 100);
  const totalHeight = finite(decoded.totalHeightMeters, 100);
  const marinePeriod = finite(decoded.periodSeconds, 100);
  const totalPeriod = finite(decoded.totalPeriodSeconds, 100);
  const marineValue = height !== null || totalHeight !== null || (marinePeriod ?? 0) > 0 || (totalPeriod ?? 0) > 0;
  const positionMatches = marineFallback
    ? marineValue && grid.distanceKm <= SEA_OPERATION_MARINE_SEARCH_KM
    : Math.abs(decoded.latitude - point.latitude) <= 0.012501 && Math.abs(decoded.longitude - point.longitude) <= 0.012501;
  if (Date.parse(decoded.referenceTime) !== selected.run || validTime !== selected.time || !Number.isFinite(decoded.latitude) || !Number.isFinite(decoded.longitude)
    || Math.abs(decoded.latitude) > 90 || Math.abs(decoded.longitude) > 180 || !positionMatches) {
    throw new Error('La prévision Météo-France ne correspond pas au point ou à l’ETA demandés.');
  }
  result.model = { ...grid, name: 'MFWAM 0,025° — forçage AROME', product: 'MFWAM 0,025° · SP1',
    referenceTime: decoded.referenceTime, validTime: decoded.validTime, selection: marineFallback ? 'marine-fallback' : 'nearest' };
  const speed = finite(decoded.windSpeedMps, 150);
  const direction = finite(decoded.windDirectionDegrees, 360);
  const swellDirection = finite(decoded.swellDirectionDegrees, 360);
  const totalDirection = finite(decoded.totalDirectionDegrees, 360);
  const time = new Date(validTime).toISOString();
  const missing = 'Aucune donnée marine disponible dans un rayon de 10 km : point terrestre ou données manquantes. Vérifiez les coordonnées.';
  result.windMessage = marineValue ? 'Vent à 10 m indisponible dans cette maille Météo-France.' : missing;
  result.wavesMessage = marineValue ? 'Houle indisponible dans cette maille Météo-France.' : missing;
  if (speed !== null || direction !== null) {
    result.wind = { time, speedKnots: speed === null ? null : speed * 1.9438444924406, gustKnots: null, directionDegrees: direction };
    result.windMessage = '';
  }
  if (height !== null || marinePeriod !== null || swellDirection !== null) {
    result.waves = { time, heightMeters: height, periodSeconds: marinePeriod, directionDegrees: swellDirection, component: 'swell', periodKind: 'mean' };
    result.wavesMessage = '';
  }
  if (totalHeight !== null || totalPeriod !== null || totalDirection !== null) {
    result.seaState = { time, heightMeters: totalHeight, periodSeconds: totalPeriod, directionDegrees: totalDirection, component: 'total', periodKind: 'mean' };
  }
}
