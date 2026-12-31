import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DisciplinaryTimeline } from './DisciplinaryTimeline';
import { todayParis } from './disciplinaryModel';
import type { WorkflowEvent } from './disciplinaryWorkflow';

const draft: WorkflowEvent = {
  id: 'initial', kind: 'create', detail: {}, created_at: '2026-12-01T10:15:00Z', actor_name: 'Marie EXEMPLE',
};
const facts = { ...draft, id: 'facts', kind: 'procedure', detail: { step: 'facts', date: '2026-12-02', note: 'Premier constat' } };
const note = { ...facts, actor_name: 'Luc EXEMPLE', detail: { step: 'note', date: '2026-12-03', note: 'Information complémentaire' } };
const props = {
  value: { step: 'note', date: '2026-12-04', note: '' }, busy: false, onSubmit: vi.fn(), onChange: vi.fn(),
};

describe('disciplinary history', () => {
  it('omits dates and times from history and accessible labels while retaining all notes and their authors', () => {
    const events = [
      { ...note, id: 'free' },
      { ...note, id: 'on-draft', detail: { ...note.detail, draft_id: draft.id, note: 'Note initiale' } },
      { ...note, id: 'on-facts', detail: { ...note.detail, step_id: facts.id, note: 'Seconde observation' } },
      facts, draft,
    ];
    render(<DisciplinaryTimeline {...props} events={events} />);
    const list = screen.getByRole('list', { name: 'Historique du dossier' });
    expect(list.innerHTML).not.toMatch(/2026|\d+:\d+/);
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getByText('Seconde observation').closest('li')).toHaveTextContent('Premier constat');
    expect(within(list).getByText('Note initiale').closest('li')).toHaveTextContent('Dossier créé');
    expect(within(list).getByText('Information complémentaire').closest('li')).toHaveTextContent('Luc EXEMPLE');
    expect(within(list).getAllByText('Note de Luc EXEMPLE')).toHaveLength(2);
    expect(screen.queryByLabelText('Date de réalisation')).not.toBeInTheDocument();
  });

  it('protects the pending step and linked note until the user explicitly makes the note free', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const common = { ...props, events: [facts, draft], onChange };
    const step = { step: 'interview', date: '', note: 'À vérifier' };
    const { rerender } = render(<DisciplinaryTimeline {...common} value={step} />);
    const attachToDraft = screen.getByRole('button', { name: 'Ajouter une note au brouillon n° 1' });
    expect(attachToDraft).toBeDisabled();
    expect(screen.getByLabelText('Date de réalisation')).toHaveValue('');
    await user.selectOptions(screen.getByLabelText('Étape réalisée'), 'note');
    const free = { step: 'note', date: todayParis(), note: step.note };
    expect(onChange).toHaveBeenLastCalledWith(free);
    rerender(<DisciplinaryTimeline {...common} value={free} />);
    expect(screen.queryByLabelText('Date de réalisation')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter au suivi' })).toBeEnabled();
    await user.click(attachToDraft);
    const linked = { ...free, draft_id: draft.id };
    expect(onChange).toHaveBeenLastCalledWith(linked);
    rerender(<DisciplinaryTimeline {...common} value={linked} />);
    expect(screen.getByRole('button', { name: 'Ajouter une note à l’étape Faits constatés' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Détacher la note' }));
    expect(onChange).toHaveBeenLastCalledWith(free);
  });

  it('keeps targets distinct for repeated steps and saves when a newer event arrives', async () => {
    const user = userEvent.setup();
    const events = [{ ...draft, id: 'saved', kind: 'save' }, { ...facts, id: 'again' }, facts, draft];
    const { rerender } = render(<DisciplinaryTimeline {...props} events={events} />);
    await user.click(screen.getByRole('button', { name: 'Ajouter une note au brouillon n° 2' }));
    expect(props.onChange).toHaveBeenLastCalledWith({ ...props.value, draft_id: 'saved' });
    await user.click(screen.getByRole('button', { name: 'Ajouter une note à l’étape Faits constatés n° 2' }));
    const value = { ...props.value, step_id: 'again' };
    expect(props.onChange).toHaveBeenLastCalledWith(value);
    rerender(<DisciplinaryTimeline {...props} value={value} events={[{ ...facts, id: 'latest' }, ...events]} />);
    expect(screen.getByLabelText('Note de suivi')).toHaveAccessibleDescription('Note liée à l’étape Faits constatés n° 2');
    expect(screen.getByLabelText('Étape réalisée')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Détacher la note' }));
    expect(props.onChange).toHaveBeenLastCalledWith(props.value);
  });
});
