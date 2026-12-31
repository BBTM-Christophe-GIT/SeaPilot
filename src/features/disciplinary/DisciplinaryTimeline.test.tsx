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
  it('limits dismissal choices without hiding past sanctions or their note actions', () => {
    const events = [
      { ...facts, id: 'end', detail: { step: 'sanction_ended', note: 'Fin enregistrée' } },
      { ...facts, id: 'start', detail: { step: 'sanction_started', note: 'Début enregistré' } },
    ];
    const { rerender } = render(<DisciplinaryTimeline {...props} events={events}
      visibleSteps={['facts', 'summons_sent', 'interview', 'notification_sent', 'closed']} />);
    const selector = within(screen.getByLabelText('Étape réalisée'));
    expect(selector.getByRole('option', { name: 'Note de suivi' })).toBeInTheDocument();
    expect(selector.getByRole('option', { name: 'Sanction notifiée' })).toBeInTheDocument();
    const history = within(screen.getByRole('list', { name: 'Historique du dossier' }));
    const labels = ['Début de la sanction', 'Fin de la sanction'];
    for (const name of labels) {
      expect(selector.queryByRole('option', { name })).not.toBeInTheDocument();
      expect(history.getByText(name)).toBeInTheDocument();
      expect(history.getByRole('button', { name: `Ajouter une note à l’étape ${name}` })).toBeEnabled();
    }
    rerender(<DisciplinaryTimeline {...props} events={events} />);
    for (const name of labels) expect(selector.getByRole('option', { name })).toBeInTheDocument();
  });

  it('places each document under its own entry or linked note, including entries without text', () => {
    const events = [
      { ...note, id: 'free', detail: { ...note.detail, document_id: 'free.pdf' } },
      { ...note, id: 'on-draft', detail: { ...note.detail, draft_id: draft.id, note: 'Note initiale', document_id: 'draft.pdf' } },
      { ...note, id: 'on-facts', detail: { ...note.detail, step_id: facts.id, note: 'Précision', document_id: 'linked.pdf' } },
      { ...facts, detail: { ...facts.detail, document_id: 'facts.pdf' } },
      { ...draft, detail: { document_id: 'initial.pdf' } },
    ];
    render(<DisciplinaryTimeline {...props} events={events} renderDocument={id => <button>{id}</button>} />);
    const history = within(screen.getByRole('list', { name: 'Historique du dossier' }));
    for (const [text, name] of [
      ['Information complémentaire', 'free.pdf'], ['Note initiale', 'draft.pdf'],
      ['Précision', 'linked.pdf'], ['Premier constat', 'facts.pdf'],
    ]) {
      expect(history.getByText(text).nextElementSibling).toBe(history.getByRole('button', { name }));
    }
    expect(history.getByRole('button', { name: 'initial.pdf' }).closest('li')).toHaveTextContent('Dossier créé');
  });

  it('identifies attachments without text by their related step and preserves linked authors', () => {
    const detail = { step: 'note', note: '' };
    const events = [
      { ...note, id: 'plain', detail: { ...detail, document_id: 'plain.pdf' } },
      { ...note, id: 'summons', detail: { ...detail, document_id: 'summons.pdf', related_step: 'summons_sent' } },
      { ...note, id: 'on-draft', detail: { ...detail, document_id: 'draft.pdf', draft_id: draft.id } },
      { ...note, id: 'on-facts', detail: { ...detail, document_id: 'facts.pdf', step_id: facts.id, related_step: 'facts' } },
      facts, draft,
    ];
    render(<DisciplinaryTimeline {...props} events={events} renderDocument={id => <button>{id}</button>} />);
    const history = within(screen.getByRole('list', { name: 'Historique du dossier' }));
    expect(history.queryByText('Note de suivi')).not.toBeInTheDocument();
    expect(history.getByText('Pièce jointe · Convocation').closest('li')).toHaveTextContent('summons.pdf');
    expect(history.getAllByText('Pièce jointe')).toHaveLength(2);
    expect(history.getByText('Pièce jointe · Faits').closest('li')).toHaveTextContent('Premier constat');
    expect(history.getByText('draft.pdf').closest('li')).toHaveTextContent('Dossier créé');
    expect(history.getAllByText('Luc EXEMPLE')).toHaveLength(4);
  });

  it('keeps the selected file and text when attaching a free note to a step', async () => {
    const user = userEvent.setup();
    const value = { ...props.value, note: 'Voir la pièce jointe' };
    const common = { ...props, events: [facts], onChange: vi.fn(), attachment: <input type="file" aria-label="Pièce jointe" /> };
    const { rerender } = render(<DisciplinaryTimeline {...common} value={value} />);
    const file = new File(['texte'], 'preuve.txt', { type: 'text/plain' });
    await user.upload(screen.getByLabelText('Pièce jointe'), file);
    await user.click(screen.getByRole('button', { name: 'Ajouter une note à l’étape Faits constatés' }));
    const linked = { ...value, step_id: facts.id };
    expect(common.onChange).toHaveBeenLastCalledWith(linked);
    rerender(<DisciplinaryTimeline {...common} value={linked} />);
    expect(screen.getByLabelText('Note de suivi')).toHaveValue(value.note);
    expect(screen.getByLabelText<HTMLInputElement>('Pièce jointe').files?.[0]).toBe(file);
  });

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
