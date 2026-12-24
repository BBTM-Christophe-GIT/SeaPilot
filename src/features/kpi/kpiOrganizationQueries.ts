import type { SupabaseClient } from '@supabase/supabase-js';
import { isKpiOrganization, isKpiOrganizationStructure, normalizeKpiOrganization, type KpiOrganization } from './kpiOrganization';

export interface KpiOrganizationSnapshot {
  config: KpiOrganization | null;
  revision: number;
  canEdit: boolean;
}

function failure(error: { code?: string }): Error {
  let message = 'Impossible d’accéder à l’organisation des KPI. Réessayez.';
  if (error.code === '42501') message = 'Votre profil ne permet pas cette opération sur les KPI ou les objectifs de la politique.';
  if (error.code === '40001') message = 'L’organisation des KPI a été modifiée entre-temps. Actualisez la page avant de réessayer.';
  if (error.code === '22023') message = 'Vérifiez les processus, les catégories, les cibles, les poids et les affectations des indicateurs et des objectifs actifs.';
  if (error.code === 'PGRST202') message = 'Le paramétrage des KPI nécessite une mise à jour de la base de données.';
  return new Error(message, { cause: error });
}

export async function fetchKpiOrganization(client: SupabaseClient): Promise<KpiOrganizationSnapshot> {
  const { data, error } = await client.rpc('kpi_organization_snapshot');
  if (error) throw failure(error);
  if (!data || typeof data.can_edit !== 'boolean' || !Number.isSafeInteger(data.revision) || data.revision < 0
    || (data.revision === 0 ? data.config !== null : !isKpiOrganizationStructure(data.config))) {
    throw new Error('L’organisation des KPI reçue est incomplète.');
  }
  return { config: data.config === null ? null : normalizeKpiOrganization(data.config), revision: data.revision, canEdit: data.can_edit };
}

export async function saveKpiOrganization(client: SupabaseClient, config: KpiOrganization, expectedRevision: number): Promise<number> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Actualisez l’organisation des KPI.');
  if (!isKpiOrganization(config)) throw failure({ code: '22023' });
  const { data, error } = await client.rpc('kpi_save_organization', { p_config: config, p_expected_revision: expectedRevision });
  if (error) throw failure(error);
  if (data !== expectedRevision + 1) throw new Error('Révision des KPI inattendue. Actualisez la page pour vérifier l’enregistrement.');
  return data;
}
