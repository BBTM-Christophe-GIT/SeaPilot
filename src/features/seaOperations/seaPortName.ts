// The offshore map and the compact DPR index must use the same lookup keys.
export function normalizeSeaPortName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
