import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { previewSupabaseClient as preview } from '../../../preview/previewSupabaseClient';
import { loadWorkPermits, saveEvent } from '../../../workPermits/workPermitQueries';
import { IncidentDetail } from './IncidentDetail';
import {
  appendIncidentUpdate, downloadIncidentFile, loadIncidentHistory, loadOpenIncidents, type Incident, type IncidentHistory,
} from './incidentQueries';

const incident: Incident = {
  id: 'report', vessel_id: 1, title: 'Glissade', kind: 'accident', zone: 'Pont',
  description: 'Sol glissant', occurred_at: '2026-12-24T11:00:00Z', plan_key: null, point_x: null, point_y: null,
  treatment_status: 'untreated',
};

afterEach(cleanup);

describe('Suivi QHSE à bord', () => {
  it.each([
    { role: 'marin', canClose: false },
    { role: 'capitaine', canClose: false },
    { role: 'capitaine', canClose: true },
  ] as const)('respecte la décision du serveur pour $role (clôture = $canClose)', async ({ role, canClose }) => {
    const history: IncidentHistory = { treatment_status: 'untreated', can_close: canClose, entries: [] };
    const rpc = vi.fn().mockResolvedValueOnce({ data: history })
      .mockResolvedValueOnce({ data: { ...history, treatment_status: 'closed', can_close: false } });
    const onChange = vi.fn();
    render(<IncidentDetail client={{ rpc } as unknown as SupabaseClient} incident={incident} roles={[role]} onChange={onChange} />);
    expect(await screen.findByRole('button', { name: 'Commenter' })).toBeDisabled();
    expect(!!screen.queryByRole('button', { name: 'Solder' })).toBe(canClose);
    if (!canClose) return;
    fireEvent.click(screen.getByRole('button', { name: 'Solder' }));
    expect(rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la clôture' }));
    expect(await screen.findByText('Soldé')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Commenter' })).toBeNull();
    expect(onChange).toHaveBeenCalledWith({ ...incident, treatment_status: 'closed' });
    expect(rpc).toHaveBeenLastCalledWith('append_qhse_event_update', {
      p_event_id: 'report', p_kind: 'closed', p_body: null, p_file_name: null, p_storage_path: null,
    });
  });

  it('garde le journal et les preuves consultables après la clôture, hors de la liste de l’accueil', async () => {
    const { id } = await saveEvent(preview, 1, {
      title: 'Risque de chute', kind: 'hazard', description: 'Pont glissant', zone: 'Pont',
      occurred_at: new Date().toISOString(), plan_key: null, point_x: null, point_y: null,
    });
    const [report] = await loadOpenIncidents(preview, [1]);
    expect(report.id).toBe(id);
    expect(await loadOpenIncidents(preview, [9210])).toEqual([]);
    expect(await loadOpenIncidents(preview, [])).toEqual([]);
    render(<IncidentDetail client={preview} incident={report} roles={['admin']} onChange={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: '  Contrôle demandé   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Commenter' }));
    expect(await screen.findByText('En cours')).toBeVisible();
    const log = within(screen.getByRole('list', { name: 'Historique du traitement' }));
    expect(log.getByText('Contrôle demandé')).toBeVisible();
    expect(log.getByText('Administrateur Démonstration')).toBeVisible();
    for (const action of ['Isoler la zone', 'Nettoyer le pont']) {
      fireEvent.change(screen.getByLabelText('Type de suivi'), { target: { value: 'action' } });
      fireEvent.change(screen.getByLabelText('Action corrective'), { target: { value: action } });
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
      expect(await log.findByText(action)).toBeVisible();
    }
    const proof = new File(['Preuve'], 'suivi.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Type de suivi'), { target: { value: 'proof' } });
    await userEvent.upload(screen.getByLabelText('Preuve de traitement'), proof);
    const addProof = screen.getByRole('button', { name: 'Ajouter' });
    expect(addProof).toBeEnabled();
    // JSDOM does not update native file validity after userEvent.upload.
    fireEvent.submit(addProof.closest('form')!);
    expect(await log.findByRole('button', { name: 'suivi.pdf' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Solder' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la clôture' }));
    expect(await log.findByText('Soldé')).toBeVisible();
    expect(await loadOpenIncidents(preview, [1])).toEqual([]);
    expect((await loadWorkPermits(preview)).events[0]).toMatchObject({ id, treatment_status: 'closed' });
    const archive = await loadIncidentHistory(preview, id);
    expect(archive.entries.map(entry => entry.kind)).toEqual(['closed', 'proof', 'action', 'action', 'comment']);
    expect(await downloadIncidentFile(preview, archive.entries[1].storage_path!)).toBe(proof);
    await expect(appendIncidentUpdate(preview, id, 'comment', 'Tardif')).rejects.toThrow('soldée');
  });

  it('refuse les médias invalides et retire seulement le fichier orphelin si la déclaration vient d’être soldée', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    const client = {
      storage: { from: () => ({ upload, remove }) },
      rpc: vi.fn().mockResolvedValue({ error: { message: 'Déjà soldée' } }),
    } as unknown as SupabaseClient;
    await expect(appendIncidentUpdate(client, 'id', 'media', undefined,
      new File(['X'], 'doc.pdf', { type: 'application/pdf' }))).rejects.toThrow('formats');
    await expect(appendIncidentUpdate(client, 'id', 'media', undefined,
      new File([], 'photo.jpg', { type: 'image/jpeg' }))).rejects.toThrow('non vide');
    expect(upload).not.toHaveBeenCalled();
    await expect(appendIncidentUpdate(client, 'id', 'media', undefined,
      new File(['X'], 'video.mp4', { type: 'video/mp4' }))).rejects.toThrow('Déjà soldée');
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });
});
