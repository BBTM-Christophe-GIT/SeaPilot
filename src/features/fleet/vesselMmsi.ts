export type AisProvider = 'shiptrail' | 'vesselfinder' | 'marinetraffic' | 'kpler';

/** Keep in sync with sea_operation_private.ais_vessels. Only ship station identities are eligible. */
export function vesselMmsi(value: unknown): string | undefined {
  const mmsi = typeof value === 'string' ? value.trim() : '';
  return /^[2-7]\d{8}$/.test(mmsi) ? mmsi : undefined;
}
