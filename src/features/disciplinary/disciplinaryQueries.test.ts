import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { generateLetter, initialForm, withActiveLetter, type DisciplinaryCase } from './disciplinaryModel';
import { saveDisciplinaryCase } from './disciplinaryQueries';

describe('disciplinary draft persistence', () => {
  const data = initialForm({
    id: 8, companyId: 1, firstName: 'Luc', lastName: 'EXEMPLE', functionLabel: 'Matelot',
    postalAddress: '', hiredOn: '2025-01-01', departedOn: '', contractType: 'CDI',
  });
  const issuer = { name: 'Camille EXEMPLE', function: 'Direction' };
  const summons = generateLetter(data, 'convocation', issuer);
  const notification = generateLetter(data, 'notification', issuer);
  const record: DisciplinaryCase = {
    id: 'case-1', company_id: 1, person_id: 8, issuer_id: 'issuer-1', data,
    letter: summons, workflow_status: 'draft', updated_at: '', case_date: '2026-12-28',
  };

  it('creates both drafts in a single request and rotates them under the same version lock', async () => {
    const rpc = vi.fn().mockImplementation(async (_name, { payload }) => ({
      data: { ...record, ...payload, updated_at: '2026-12-28T13:00:00Z' }, error: null,
    }));
    const client = { rpc } as unknown as SupabaseClient;
    const created = await saveDisciplinaryCase(client, withActiveLetter(record, notification));
    expect(rpc).toHaveBeenNthCalledWith(1, 'disciplinary_mutate', {
      action: 'create', target_case: record.id, expected_version: null,
      payload: { company_id: 1, person_id: 8, issuer_id: record.issuer_id, data, letter: notification, letter_drafts: { convocation: summons } },
    });
    await saveDisciplinaryCase(client, withActiveLetter(created, created.letter_drafts!.convocation!));
    expect(rpc).toHaveBeenNthCalledWith(2, 'disciplinary_mutate', {
      action: 'save', target_case: record.id, expected_version: created.updated_at,
      payload: { data, letter: summons, letter_drafts: { notification } },
    });
  });
});
