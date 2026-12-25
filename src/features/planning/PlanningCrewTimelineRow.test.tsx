import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { addPlanningDays, formatPlanningDate, todayPlanningDate } from './planningDates';
import { buildPlanningTimeline, type PlanningCrewEvent } from './planningModel';
import { PlanningCrewTimelineRow } from './PlanningTimeline';
import { PlanningTrainingDialog, type TrainingSelection } from './PlanningTrainingCells';
import { planningTrainingLayout, trainingConflictPeriods } from './planningTrainingLayout';
import type { PlanningHrDocumentRecord } from './planningQueries';

const days = buildPlanningTimeline('2026-09-01', 'month');
const event: PlanningCrewEvent = {
  id: 'assignment-545', assignmentId: 545, kind: 'assignment',
  personId: 15, person: 'Christophe MINASSIAN', vesselId: 13, vessel: 'Armement - Cherbourg',
  board: '', functionLabel: 'Équipage', status: 'Arrêt de travail', confirmationStatus: 'confirmed',
  startsOn: '2026-09-03', endsOn: '2026-09-11', startsAt: '', endsAt: '',
  responsible: '', rhythm: '', comments: '', sourceLabel: 'seapilot',
  dailyStatuses: Object.fromEntries(days.filter((day) => day.date >= '2026-09-03' && day.date <= '2026-09-11')
    .map((day) => [day.date, 'Arrêt Maladie'])),
};

function renderRow(item = event, conflicts = new Map<string, Set<string>>(), hrDocuments: readonly PlanningHrDocumentRecord[] = [],
  visibleDays = days, contractDeparture?: string) {
  return render(<PlanningCrewTimelineRow
    lane={{ key: 'person-15', label: item.person, detail: '', personId: 15, vesselId: 13,
      vessel: item.vessel, watchGroup: '', events: [item] }}
    days={visibleDays} dayWidth={52} editable pendingId={null} selectedId={null} contractDeparture={contractDeparture}
    conflictDatesByEvent={conflicts} balances={new Map()} hrDocuments={hrDocuments}
    onCreate={vi.fn()} onMove={vi.fn()} onOpen={vi.fn()} onResize={vi.fn()} onSelect={vi.fn()}
  />);
}

describe('visible planning rows', () => {
  it('shares an observer, skips offscreen cells on zoom and restores the entire grid for print and Tab', () => {
    const observers: IntersectionObserverCallback[] = [];
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) { observers.push(callback); }
      observe() {}
      unobserve() {}
      disconnect = disconnect;
    });
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const onOpen = vi.fn();
    const rows = [0, 1].map((id) => ({
      lane: { key: 'person-' + id, label: event.person + id, detail: '', personId: 15, vesselId: 13,
        vessel: event.vessel, watchGroup: '', events: [event] },
      days, editable: true, pendingId: null, selectedId: null, conflictDatesByEvent: new Map(),
      onCreate: vi.fn(), onMove: vi.fn(), onOpen, onResize: vi.fn(), onSelect: vi.fn(),
    }));
    const grid = (width: number) => <div className="planning-calendar-scroll">
      {rows.map((row) => <PlanningCrewTimelineRow {...row} dayWidth={width} key={row.lane.key} />)}
    </div>;
    const { container, rerender, unmount } = render(grid(52));
    const targets = [...container.querySelectorAll('.planning-timeline-row')];
    const show = (index: number) => act(() => observers[0](targets.map((target, i) =>
      ({ target, isIntersecting: index === i }) as IntersectionObserverEntry), {} as IntersectionObserver));
    expect(observers).toHaveLength(1);
    show(0);
    expect(targets[0].querySelectorAll('.planning-day-cell')).toHaveLength(days.length);
    const note = targets[1].querySelector('.planning-assignment-note-cell');
    expect(note).toBeInTheDocument();
    rerender(grid(78));
    expect(targets[1]).toHaveTextContent(event.person + '1');
    expect(targets[1].querySelector('.planning-assignment-note-cell')).toBe(note);
    expect(targets[1].querySelector('.planning-day-cell')).toBeNull();
    show(1);
    expect(targets[1].querySelectorAll('.planning-day-cell')).toHaveLength(days.length);
    fireEvent(window, new Event('beforeprint'));
    expect(container.querySelectorAll('.planning-day-cell')).toHaveLength(2 * days.length);
    fireEvent(window, new Event('afterprint'));
    expect(container.querySelectorAll('.planning-day-cell')).toHaveLength(days.length);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(container.querySelectorAll('.planning-day-cell')).toHaveLength(2 * days.length);
    fireEvent.pointerDown(window);
    expect(container.querySelectorAll('.planning-day-cell')).toHaveLength(days.length);
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

describe('contract departure marker', () => {
  const today = todayPlanningDate();
  const departure = addPlanningDays(today, 2);
  const flagLabel = `Fin de contrat de ${event.person} le ${formatPlanningDate(departure)}`;
  const visibleDays = (offset: number) => {
    const start = addPlanningDays(today, offset);
    const end = addPlanningDays(start, 1);
    return buildPlanningTimeline(today, 'day').filter((day) => start <= day.date && day.date <= end);
  };

  it('clips the dotted line at the right edge while the flag is outside the view', () => {
    const { container } = renderRow(event, undefined, [], visibleDays(0), departure);
    expect(container.querySelector('.planning-contract-departure-line')).toHaveStyle({ gridColumn: '2 / span 2' });
    expect(screen.queryByRole('img', { name: flagLabel })).not.toBeInTheDocument();
  });

  it('clips the start when today is off screen and keeps the flag on the actual date', () => {
    const { container } = renderRow(event, undefined, [], visibleDays(1), departure);
    expect(container.querySelector('.planning-contract-departure-line')).toHaveStyle({ gridColumn: '2 / span 2' });
    expect(screen.getByRole('img', { name: flagLabel })).toHaveStyle({ gridColumn: '3' });
  });

  it('marks a departure on the current date without drawing a line', () => {
    const { container } = renderRow(event, undefined, [], visibleDays(0), today);
    expect(screen.getByRole('img', { name: `Fin de contrat de ${event.person} le ${formatPlanningDate(today)}` })).toBeInTheDocument();
    expect(container.querySelector('.planning-contract-departure-line')).not.toBeInTheDocument();
  });

  it('omits past departure dates even when visible', () => {
    const { container } = renderRow(event, undefined, [], visibleDays(-1), addPlanningDays(today, -1));
    expect(container.querySelector('.has-contract-departure')).not.toBeInTheDocument();
  });
});

describe('training layout', () => {
  const assignment = { ...event, vessel: 'COTENTIN', status: 'En Mer', dailyStatuses: {} };
  const course = { id: 8, personId: 15, title: 'CFBS', startsOn: '2026-09-03', endsOn: '2026-09-07', status: 'Formation' } as const;

  it('reserves departure and absence space, including when a second training extends past the first', () => {
    const radar = { ...course, id: 9, title: 'Radar', startsOn: '2026-09-07', endsOn: '2026-09-11' };
    const layout = planningTrainingLayout(days, [assignment], [course, radar], [course], true);
    expect(layout.segments).toEqual([]);
    expect(layout.cells.map(cell => cell.gridRow)).toEqual([1, 3]);
    expect(layout.absenceRows).toEqual([4]);
    expect(planningTrainingLayout(days, [assignment], [], [], false).segments).toEqual([{
      event: assignment, startsOn: assignment.startsOn, endsOn: assignment.endsOn, gridRow: 1,
    }]);
  });

  it('keeps only visible conflict dates even when the Formation filter hides the assignment', () => {
    const visibleDays = days.filter(day => day.date >= '2026-09-05' && day.date <= '2026-09-06');
    const { cells, segments } = planningTrainingLayout(visibleDays, [], [course], [], false, [assignment]);
    expect(cells).toMatchObject([{ start: 1, span: 2, gridRow: 1, stripes: [{ start: 0, span: 2 }] }]);
    expect(trainingConflictPeriods(cells[0].conflicts)).toEqual([{
      event: assignment, startsOn: '2026-09-05', endsOn: '2026-09-06',
    }]);
    expect(segments).toEqual([]);
  });
});

describe('crew daily status rendering', () => {
  it('centres one short title over all twelve days with a single keyboard target', () => {
    const course = { id: 8, personId: 15, title: 'CFBS', startsOn: '2026-09-10', endsOn: '2026-09-21', status: 'Formation' } as const;
    render(<PlanningCrewTimelineRow
      lane={{ key: 'person-15', label: event.person, detail: '', personId: 15, vesselId: 13,
        vessel: event.vessel, watchGroup: '', events: [event], hrTrainings: [course] }}
      onShowTraining={vi.fn()}
      days={days} dayWidth={52} editable pendingId={null} selectedId={null}
      conflictDatesByEvent={new Map()} onCreate={vi.fn()} onMove={vi.fn()} onOpen={vi.fn()} onResize={vi.fn()} onSelect={vi.fn()} />);
    const target = screen.getByRole('button', { name: /Formation · CFBS/ });
    expect(target.style.gridColumn).toContain('span 12');
    expect(target).not.toHaveClass('has-conflict');
    expect(target.querySelector('.planning-grid-conflict-icon')).toBeNull();
    expect(screen.getAllByText('CFBS')).toHaveLength(1);
  });

  it('marks only the effective sea days and keeps the intervening rest day for a read-only user', async () => {
    const user = userEvent.setup();
    const show = vi.fn<(selected: TrainingSelection) => void>();
    const assignment = { ...event, vessel: 'COTENTIN', status: 'En Mer', startsOn: '2026-09-04', endsOn: '2026-09-06',
      dailyStatuses: { '2026-09-05': 'Repos' } };
    const course = { id: 8, personId: 15, title: 'CFBS', startsOn: '2026-09-03', endsOn: '2026-09-07', status: 'Formation' } as const;
    const { container } = render(<PlanningCrewTimelineRow
      lane={{ key: 'person-15', label: event.person, detail: '', personId: 15, vesselId: 13,
        vessel: assignment.vessel, watchGroup: '', events: [assignment], hrTrainings: [course] }}
      onShowTraining={show}
      days={days} dayWidth={52} editable={false} pendingId={null} selectedId={null}
      conflictDatesByEvent={new Map()} onCreate={vi.fn()} onMove={vi.fn()} onOpen={vi.fn()} onResize={vi.fn()} onSelect={vi.fn()} />);
    const button = screen.getByRole('button', { name: /Formation · CFBS.*Conflit/ });
    expect(button).toHaveStyle({ gridRow: '1' });
    const stripes = button.querySelectorAll('.planning-training-conflict');
    expect(stripes).toHaveLength(2);
    expect(stripes[0]).toHaveStyle({ left: '20%', width: '20%' });
    expect(stripes[1]).toHaveStyle({ left: '60%', width: '20%' });
    expect(container.querySelectorAll('.planning-crew-bar')).toHaveLength(1);
    expect(container.querySelector('.planning-crew-bar')).toHaveAccessibleName(/Repos/);
    await user.click(button);
    render(<PlanningTrainingDialog selected={show.mock.calls[0][0]} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Supprimer « En Mer »/ })).toBeNull();
    expect(screen.getByText('En Mer · COTENTIN le 04/09/2026')).toBeVisible();
    expect(screen.getByText('En Mer · COTENTIN le 06/09/2026')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ouvrir l’affectation' })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('clips a training period, stacking double bookings without offering to edit the occupied days', () => {
    const visibleDays = buildPlanningTimeline('2026-09-10', 'day');
    const course = { id: 1, personId: 15, title: 'Stage radar', startsOn: '2026-08-30', endsOn: '2026-09-08', status: 'Formation' } as const;
    const hrTrainings = [course, { ...course, id: 2, title: 'Recyclage CFBS', startsOn: '2026-09-08' }];
    const { container } = render(<PlanningCrewTimelineRow
      lane={{ key: 'person-15', label: event.person, detail: '', personId: 15, vesselId: 13,
        vessel: event.vessel, watchGroup: '', events: [], hrTrainings }}
      onShowTraining={vi.fn()}
      days={visibleDays} dayWidth={52} editable pendingId={null} selectedId={null}
      conflictDatesByEvent={new Map()} onCreate={vi.fn()} onMove={vi.fn()} onOpen={vi.fn()} onResize={vi.fn()} onSelect={vi.fn()} />);
    expect(screen.getByText('Stage radar').closest('button')).toHaveStyle({ gridRow: '1', gridColumn: '2 / span 2' });
    expect(screen.getByText('Recyclage CFBS').closest('button')).toHaveStyle({ gridRow: '2', gridColumn: '3 / span 1' });
    expect(container.querySelectorAll('button[data-planning-grid-cell]')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /Case vide.*08\/09/ })).toBeNull();
  });

  it.each(['Congés Paternité', 'Congés Paternités'])('renders a paternity leave period with its canonical status and leave palette on every day (%s)', (status) => {
    const { container } = renderRow({ ...event, status, dailyStatuses: {} });
    const bar = container.querySelector<HTMLElement>('.planning-crew-bar')!;
    expect(bar).toHaveClass('is-paternity-leave');
    expect(bar).toHaveAccessibleName(/Christophe MINASSIAN, Congés Paternité/);
    expect(bar.style.backgroundImage).toBe('linear-gradient(to right, var(--crew-state-paternity-leave) 50%, var(--crew-state-paternity-leave) 50%)');
    expect(container.querySelectorAll('.planning-assignment-note-cell.is-paternity-leave')).toHaveLength(9);
  });

  it('keeps the Fleet daily sickness decision across the period, including both resize caps', () => {
    const { container } = renderRow();
    const bar = container.querySelector<HTMLElement>('.planning-crew-bar')!;
    expect(bar).toHaveClass('is-sick-leave');
    expect(bar).not.toHaveClass('is-sick', 'has-conflict');
    expect(bar).toHaveAccessibleName(/Christophe MINASSIAN, Arrêt Maladie/);
    expect(bar.style.backgroundImage).toBe('linear-gradient(to right, var(--crew-state-sick-leave) 50%, var(--crew-state-sick-leave) 50%)');
    expect(container.querySelectorAll('.planning-assignment-note-cell.is-sick-leave')).toHaveLength(9);
    expect(screen.getAllByText('Arrêt Maladie')).toHaveLength(1);
    expect(screen.queryByText('Arrêt de travail')).not.toBeInTheDocument();
    expect(bar.querySelectorAll('.planning-resize-handle')).toHaveLength(2);
  });

  it('keeps different statuses within one period and gives each cap its own day status', () => {
    const { container } = renderRow({ ...event, dailyStatuses: { ...event.dailyStatuses, '2026-09-03': 'A Terre' } });
    const bar = container.querySelector<HTMLElement>('.planning-crew-bar')!;
    expect(bar.style.backgroundImage).toBe('linear-gradient(to right, var(--crew-state-shore) 50%, var(--crew-state-sick-leave) 50%)');
    expect(bar).not.toHaveClass('has-conflict');
    expect(container.querySelector('.planning-assignment-note-cell.is-first')).toHaveClass('is-shore');
    expect(container.querySelector('.planning-assignment-note-cell.is-last')).toHaveClass('is-sick-leave');
    expect(screen.queryByText('Arrêt de travail')).not.toBeInTheDocument();
  });

  it('still marks an actual unresolved conflict on its affected day', () => {
    const { container } = renderRow(event, new Map([[event.id, new Set(['2026-09-03'])]]));
    expect(container.querySelector('.planning-crew-bar')).toHaveClass('has-conflict');
    expect(container.querySelectorAll('.planning-assignment-note-cell.has-conflict')).toHaveLength(1);
    expect(container.querySelector<HTMLElement>('.planning-crew-bar')!.style.backgroundImage).toBe('');
  });

  it('shows only this person’s expired documents and starts the alert after the expiry date', () => {
    const document: PlanningHrDocumentRecord = { id: 1, personId: 15, personName: event.person, categoryKey: 'medical',
      title: 'Visite médicale', status: 'valid', expiresOn: '2026-09-05', requiresCaptainValidation: false,
      medicalRestriction: '', medicalUnfit: false, fileUrl: '' };
    const { container } = renderRow(event, new Map(), [document,
      { ...document, id: 2, personId: 99, title: 'Document d’un autre marin', expiresOn: '2026-01-01' },
      { ...document, id: 3, personId: null, title: 'Document sans propriétaire', expiresOn: '2026-01-01' }]);
    const cells = [...container.querySelectorAll<HTMLElement>('.planning-assignment-note-cell')];
    expect(cells.find((cell) => cell.dataset.planningGridCell?.endsWith('2026-09-05'))).not.toHaveClass('has-expired-document');
    const afterExpiry = cells.find((cell) => cell.dataset.planningGridCell?.endsWith('2026-09-06'))!;
    expect(afterExpiry).toHaveClass('has-expired-document');
    expect(afterExpiry).toHaveAccessibleName(expect.stringContaining('Visite médicale depuis le 05/09/2026'));
    expect(afterExpiry.title).not.toContain('autre marin');
    expect(afterExpiry.title).not.toContain('sans propriétaire');
  });
});
