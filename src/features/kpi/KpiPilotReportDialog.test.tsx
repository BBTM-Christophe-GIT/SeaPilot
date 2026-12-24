import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { QhsePolicyObjective, QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { KpiMaturityDialog } from './KpiMaturityDialog';
import { defaultKpiMaturity, type KpiMaturity } from './kpiMaturity';
import * as directory from './kpiMaturityPilots';
import { defaultKpiOrganization } from './kpiOrganization';
import { buildPilotReportPdf, pilotReportFileName } from './kpiPilotReportPdf';
import { downloadQhseBlob } from './qhseReportPdf';

vi.mock('./kpiPilotReportPdf', () => ({ buildPilotReportPdf: vi.fn(), pilotReportFileName: vi.fn() }));
vi.mock('./qhseReportPdf', () => ({ downloadQhseBlob: vi.fn() }));

const pdf = new Blob(['Rapport de test'], { type: 'application/pdf' });
const filename = 'Rapport-pilotes-2026.pdf';
const primary = 'Élodie MARTIN';
const crew = 'Équipages GOURY';
const axis = '10000000-0000-4000-8000-000000000001';

function setup(canEdit = false, initialProcess = '') {
  const objectives: QhsePolicyObjective[] = ['Vérifier le cahier', 'Vérifier la grue', 'Former les équipages'].map((title, i) => ({
    id: '20000000-0000-4000-8000-00000000000' + (i + 1), processId: axis, title, description: '',
    ownerLabel: i ? crew : primary, ownerKind: i ? 'vessel' : 'person', ownerPersonId: i ? null : 17, ownerVesselId: i ? 1 : null,
    additionalOwners: i ? [] : [{ kind: 'vessel', id: 1, label: crew }],
    progress: 42, dueOn: '2026-04-25', archived: false, revision: 1, createdAt: '2026-01-02', updatedAt: '2026-01-02',
  }));
  const policy: QhsePolicySnapshot = {
    settings: null, canEdit, attachments: [], objectives,
    processes: [{ id: axis, name: 'Prévention', description: '', archived: false, position: 0, revision: 1, updatedAt: '' }],
    updates: objectives.map(({ id, progress, ownerLabel }, i) => ({
      id: '30000000-0000-4000-8000-00000000000' + (i + 1), objectiveId: id, progress, ownerLabel, kind: 'initial',
      occurredOn: '2026-01-02', createdAt: '2026-01-02', note: '', actorName: 'Direction',
    })),
  };
  const base = { processId: 'quality', section: 'Contrôles', category: 'Revue', goals: ['level1'], done: [] };
  const config: KpiMaturity = {
    ...defaultKpiMaturity(), pilots: ['Suggestion non affectée'],
    tasks: [
      { ...base, id: 'shared', objectiveId: objectives[0].id, task: 'Ancien intitulé', pilot: 'Ancien pilote' },
      { ...base, id: 'crane', objectiveId: objectives[1].id, task: objectives[1].title, pilot: crew, processId: 'safety' },
      { ...base, id: 'training', objectiveId: objectives[2].id, task: objectives[2].title, pilot: crew, done: ['level1'] },
      { ...base, id: 'unassigned', task: 'Vérifier les registres', pilot: '' },
      { ...base, id: 'empty', task: '', pilot: '', category: 'À compléter', goals: [] },
    ],
  };
  const client = { rpc: vi.fn(), from: vi.fn() };
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(<KpiMaturityDialog client={client as unknown as SupabaseClient} vessels={[{ id: 1, name: 'GOURY' }]}
    year={2026} cutoff="2026-04-15" organization={defaultKpiOrganization()} config={config}
    canEdit={canEdit} initialProcess={initialProcess} policy={policy} onSave={onSave} onClose={onClose} />);
  const user = userEvent.setup();
  const filter = screen.getByLabelText('Filtrer par pilote');
  const button = screen.getByRole('button', { name: 'PDF par pilote' });
  async function select(...names: string[]) {
    await user.click(filter.closest('details')!.querySelector('summary')!);
    await user.click(within(filter).getByLabelText('Tous les pilotes'));
    for (const name of names) await user.click(within(filter).getByLabelText(name));
    await user.keyboard('{Escape}');
  }
  return { client, config, onSave, onClose, user, filter, button, select };
}

describe('Rapport par pilote depuis la matrice de maturité', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(directory, 'fetchKpiMaturityPeople').mockResolvedValue(['Collaborateur non affecté']);
    vi.mocked(buildPilotReportPdf).mockResolvedValue(pdf);
    vi.mocked(pilotReportFileName).mockReturnValue(filename);
  });

  it('conserve le champ de saisie actif pendant l’affectation d’une tâche filtrée sans pilote', async () => {
    const { user, button, select } = setup(true);
    await select('Sans pilote');
    const field = screen.getByLabelText('Pilote de Vérifier les registres');
    await user.type(field, 'Bureau qualité');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Bureau qualité');
    await user.tab();
    expect(field).not.toBeInTheDocument();
    expect(button).toBeDisabled();
    await select('Bureau qualité');
    expect(screen.getByLabelText('Pilote de Vérifier les registres')).toHaveValue('Bureau qualité');
  });

  it('exporte les tâches des pilotes principaux et secondaires en lecture seule sans charger l’annuaire', async () => {
    const { user, button, filter, client, onSave, onClose } = setup();
    expect(within(filter).getByLabelText('Tous les pilotes')).toBeChecked();
    expect(within(filter).getByLabelText('Sans pilote')).not.toBeChecked();
    expect(filter).not.toHaveTextContent(/Ancien pilote|Suggestion non affectée/);
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledExactlyOnceWith(pdf, filename));
    const report = vi.mocked(buildPilotReportPdf).mock.calls[0][0];
    expect(pilotReportFileName).toHaveBeenCalledWith(report);
    expect(report).toMatchObject({ year: 2026, asOf: '2026-04-15', draft: false });
    expect(report.groups).toHaveLength(3);
    expect(report.groups.find((group) => group.label === primary)?.tasks).toMatchObject([
      { id: 'shared', title: 'Vérifier le cahier', sharedWith: [crew], progress: 42 },
    ]);
    const vesselTasks = report.groups.find((group) => group.label === crew)!.tasks;
    expect(vesselTasks.map((task) => task.id).sort()).toEqual(['crane', 'shared', 'training']);
    expect(vesselTasks.find((task) => task.id === 'shared')?.sharedWith).toEqual([primary]);
    expect(report.groups.find((group) => group.key === 'unassigned')?.tasks).toMatchObject([{ id: 'unassigned' }]);
    expect(directory.fetchKpiMaturityPeople).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
    expect(client.from).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('limite les fiches PDF aux pilotes cochés et affiche chaque tâche partagée une seule fois dans la matrice', async () => {
    const { user, button, select } = setup();
    await select(crew, primary);
    expect(screen.getByText('2 sélectionnés')).toBeVisible();
    expect(screen.getByText('Vérifier le cahier')).toBeVisible();
    expect(screen.queryByText('Vérifier les registres')).toBeNull();
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledOnce());
    const report = vi.mocked(buildPilotReportPdf).mock.calls[0][0];
    expect(report.groups.map(({ label }) => label)).toEqual(expect.arrayContaining([primary, crew]));
    expect(report.groups).toHaveLength(2);
  });

  it('ouvre le suivi depuis une carte et exporte une fois par processus les tâches du pilote secondaire', async () => {
    const { user, select } = setup(false, 'quality');
    expect(screen.getByLabelText('Processus')).toHaveValue('quality');
    expect(screen.queryByText('Vérifier la grue')).toBeNull();
    const button = screen.getByRole('button', { name: 'PDF par processus' });
    await select(crew);
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledOnce());
    expect(vi.mocked(buildPilotReportPdf).mock.calls[0][0]).toMatchObject({
      groupBy: 'process', process: 'Qualité', pilot: crew,
      groups: [{ key: 'quality', tasks: [{ id: 'shared', pilots: [primary, crew], levelId: 'level1' }, { id: 'training' }] }],
    });
    await user.type(screen.getByLabelText('Rechercher'), 'introuvable');
    expect(button).toBeDisabled();
  });

  it('croise processus, pilote secondaire et recherche sans changer les scores du processus', async () => {
    const { user, button, select } = setup();
    await user.selectOptions(screen.getByLabelText('Processus'), 'quality');
    const progress = screen.getByRole('group', { name: 'Avancement par niveau' });
    expect(progress).toHaveTextContent('1 / 3 objectifs réalisés');
    const initial = progress.textContent;
    await select(crew);
    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'verifier' } });
    const table = within(screen.getByRole('table', { name: 'Matrice de maturité' }));
    expect(table.getByText('Vérifier le cahier')).toBeVisible();
    expect(table.queryByText(/Vérifier la grue|Vérifier les registres|Former les équipages/)).toBeNull();
    expect(progress.textContent).toBe(initial);
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledOnce());
    expect(vi.mocked(buildPilotReportPdf).mock.calls[0][0]).toMatchObject({
      process: 'Qualité', search: 'verifier',
      groups: [{ label: crew, tasks: [{ id: 'shared', sharedWith: [primary] }] }],
    });
    await select(primary);
    expect(screen.getByText('Vérifier le cahier')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'introuvable' } });
    expect(button).toBeDisabled();
    expect(progress.textContent).toBe(initial);
  });

  it('exporte les réalisations en cours sans enregistrement et ignore les catégories vides', async () => {
    const { user, select, button, onSave, onClose, config } = setup(true);
    await select('Sans pilote');
    expect(screen.queryByText('Vérifier le cahier')).toBeNull();
    await user.click(screen.getByLabelText('Réalisé · Niveau 1 · Vérifier les registres'));
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledOnce());
    expect(vi.mocked(buildPilotReportPdf).mock.calls[0][0]).toMatchObject({
      draft: true, groups: [{ key: 'unassigned', label: 'Sans pilote',
        tasks: [{ id: 'unassigned', progress: 100, levels: [{ label: 'Niveau 1', done: true }] }] }],
    });
    expect(config.tasks[3].done).toEqual([]);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await select();
    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'à compléter' } });
    expect(screen.getByText(/Catégorie à compléter/)).toBeVisible();
    expect(button).toBeDisabled();
  });

  it('permet de réessayer après une erreur de génération en conservant la sélection', async () => {
    let fail!: (reason: Error) => void;
    vi.mocked(buildPilotReportPdf).mockReturnValueOnce(new Promise<Blob>((_, reject) => { fail = reject; }));
    const { user, button, filter, select } = setup();
    await select(primary);
    await user.click(button);
    expect(button).toHaveAccessibleName('PDF par pilote');
    expect(button).toBeDisabled();
    expect(filter).toBeDisabled();
    await user.click(button);
    expect(buildPilotReportPdf).toHaveBeenCalledOnce();
    await act(async () => { fail(new Error('Échec de la génération du PDF.')); });
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF.*Réessayez/);
    expect(downloadQhseBlob).not.toHaveBeenCalled();
    expect(within(filter).getByLabelText(primary)).toBeChecked();
    expect(button).toBeEnabled();
    await user.click(button);
    await waitFor(() => expect(downloadQhseBlob).toHaveBeenCalledExactlyOnceWith(pdf, filename));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(buildPilotReportPdf).toHaveBeenCalledTimes(2);
    expect(vi.mocked(buildPilotReportPdf).mock.calls[1][0].groups).toMatchObject([{ label: primary, tasks: [{ id: 'shared' }] }]);
  });
});
