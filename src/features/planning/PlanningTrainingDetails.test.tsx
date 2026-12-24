import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { downloadHrActionAttachment } from '../humanResources/hrActionPlanning';
import { PlanningTrainingDetails } from './PlanningTrainingDetails';
import { planningTrainingsByPerson } from './planningHrTrainings';

vi.mock('../humanResources/hrActionPlanning', async importOriginal => ({
  ...await importOriginal<typeof import('../humanResources/hrActionPlanning')>(),
  downloadHrActionAttachment: vi.fn(),
}));

const training = { id: 8, personId: 9, title: 'Stage radar', startsOn: '2026-07-28', endsOn: '2026-07-29', status: 'Formation' } as const;
const row = { id: 8, person_id: 9, title: training.title, starts_on: training.startsOn, ends_on: training.endsOn,
  kind: 'training', status: 'planned', due_on: '2026-09-10', owner_name: 'Sophie HAMEL', location: 'Centre du Havre',
  notes: 'Prévoir une pièce d’identité.', document_title: 'Brevet de capitaine',
  attachment_path: 'private/convocation', attachment_name: 'Convocation.pdf' };

function clientWith(rpc: ReturnType<typeof vi.fn>) {
  return { rpc } as unknown as SupabaseClient;
}

describe('Planning training details', () => {
  it('only loads the requested HR action and downloads the private attachment on demand', async () => {
    const user = userEvent.setup();
    const rpc = vi.fn().mockResolvedValue({ data: [row] });
    const client = clientWith(rpc);
    const { rerender } = render(<PlanningTrainingDetails client={client} training={training} />);
    expect(await screen.findByText('Centre du Havre')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('planning_hr_training_details', { p_person_id: 9, p_action_ids: [8] });
    for (const text of ['Formation', 'Planifié', 'Sophie HAMEL', '10/09/2026', row.notes, row.document_title]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    rerender(<PlanningTrainingDetails client={client} training={{ ...training }} />);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(downloadHrActionAttachment).not.toHaveBeenCalled();
    expect(screen.queryByText(row.attachment_path)).toBeNull();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Télécharger Convocation.pdf' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(downloadHrActionAttachment).toHaveBeenCalledWith(client, row.attachment_path, row.attachment_name);
    rerender(<PlanningTrainingDetails client={null} training={training} />);
    expect(screen.queryByText(row.notes)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('keeps individual dates, statuses, notes and optional fields for adjacent appointments', async () => {
    const next = { ...training, id: 6, startsOn: '2026-07-30', endsOn: '2026-07-30' };
    const grouped = planningTrainingsByPerson([next, training]).get(training.personId)![0];
    const rpc = vi.fn().mockResolvedValue({ data: [row, {
      id: next.id, person_id: next.personId, title: next.title, starts_on: next.startsOn, ends_on: next.endsOn,
      kind: 'certificate', status: 'completed', completed_on: '2026-07-31', notes: 'Réussi', location: '',
    }] });
    render(<PlanningTrainingDetails client={clientWith(rpc)} training={grouped} />);
    expect(await screen.findByRole('heading', { name: 'Du 28/07/2026 au 29/07/2026' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Le 30/07/2026' })).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('planning_hr_training_details', { p_person_id: 9, p_action_ids: [8, 6] });
    for (const text of ['Planifié', 'Brevet / certificat', 'Réalisé', '31/07/2026', 'Réussi', row.notes]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.getAllByText('Lieu / organisme')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('does not disclose records after a scope change or while HR is hidden', async () => {
    let finish!: (value: unknown) => void;
    const stale = new Promise(resolve => { finish = resolve; });
    const first = clientWith(vi.fn().mockReturnValue(stale));
    const { rerender, container } = render(<PlanningTrainingDetails client={null} training={training} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PlanningTrainingDetails client={first} training={training} />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    const second = clientWith(vi.fn().mockResolvedValue({ data: [] }));
    rerender(<PlanningTrainingDetails client={second} training={training} />);
    expect(await screen.findByText(/ne sont plus disponibles/)).toBeVisible();
    await act(async () => { finish({ data: [row] }); await stale; });
    expect(screen.queryByText(row.notes)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('supports retry without exposing raw errors, unrelated records or moved appointments', async () => {
    const user = userEvent.setup();
    const rpc = vi.fn().mockResolvedValueOnce({ error: new Error('Données privées') })
      .mockResolvedValueOnce({ data: [
        { ...row, person_id: 10 }, { ...row, title: 'Autre stage' }, { ...row, id: 56 },
        { ...row, starts_on: '2026-01-01', ends_on: '2026-01-02' },
      ] });
    render(<PlanningTrainingDetails training={training} client={clientWith(rpc)} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expect(screen.queryByText(/Données privées/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/ne sont plus disponibles/)).toBeVisible();
    expect(screen.queryByText(row.notes)).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
