import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlanningColumnHighlights } from './PlanningColumnHighlights';
import { PlanningHolidayContext } from './usePlanningHolidays';
import { buildPlanningTimeline } from './planningModel';
import { addPlanningDays, formatPlanningDate } from './planningDates';

const days = buildPlanningTimeline('2026-09-21', 'month').slice(0, 7);
const props = { days, today: '2026-09-26', label: 'Marins' };
const band = { id: 8, label: 'Fermeture de la société', startsOn: days[1].date, endsOn: days[4].date, revision: 1 };

describe('Planning column highlights', () => {
  it('shares the collective header with a holiday without hiding or changing a collective action', async () => {
    const user = userEvent.setup();
    const holiday = { date: days[2].date, column: 4, title: 'Fête nationale' };
    const edit = vi.fn();
    const oneDay = { ...band, endsOn: band.startsOn };
    const renderHeader = (bands: typeof band[]) => (
      <PlanningHolidayContext.Provider value={{ dates: [holiday] }}>
        <PlanningColumnHighlights {...props} collectiveBands={bands} onEditCollectiveBand={edit}>
          Planning
        </PlanningColumnHighlights>
      </PlanningHolidayContext.Provider>
    );
    const { container, rerender } = render(renderHeader([]));
    const heading = screen.getByText('Statut collectif');
    const title = screen.getByText(holiday.title).closest<HTMLElement>('.planning-holiday-label')!;
    expect(title).toHaveStyle({ gridColumn: '4' });
    const holidayDay = screen.getByRole('button', { name: 'Surligner la colonne du ' + formatPlanningDate(holiday.date) });
    expect(holidayDay).toHaveClass('is-holiday');
    await user.click(holidayDay);
    expect(holidayDay).toHaveAttribute('aria-pressed', 'true');
    expect(title.style.getPropertyValue('--planning-label-days')).toBe('5');
    expect(heading.parentElement).toContainElement(screen.getByText(holiday.title));
    expect(container.querySelector('.planning-column-highlights')).not.toHaveClass('has-collective-bands');
    rerender(renderHeader([oneDay]));
    expect(title.style.getPropertyValue('--planning-label-days')).toBe('1');
    const action = screen.getByRole('button', { name: /Modifier le statut collectif/ });
    expect(action).not.toHaveClass('is-single-day');
    rerender(renderHeader([band]));
    expect(action).toHaveClass('has-holiday');
    expect(action).toHaveStyle({ gridColumn: '3 / span 4' });
    expect(screen.getByText(holiday.title).parentElement).toHaveClass('is-shared');
    await user.click(action);
    expect(edit).toHaveBeenCalledWith(band);
  });

  it('clips collective bands to the visible days and hides the header for out-of-range bands', () => {
    const before = { ...band, startsOn: addPlanningDays(days[0].date, -12), endsOn: days[1].date };
    const after = { ...band, id: 9, startsOn: days[5].date, endsOn: addPlanningDays(days[6].date, 3) };
    const outside = { ...band, id: 10, startsOn: addPlanningDays(days[6].date, 4), endsOn: addPlanningDays(days[6].date, 5) };
    const { container, rerender } = render(<PlanningColumnHighlights {...props} collectiveBands={[before, after, outside]}>Planning</PlanningColumnHighlights>);
    const labels = screen.getAllByRole('button', { name: /Consulter le statut collectif/ });
    expect(labels).toHaveLength(2);
    expect(labels[0]).toHaveStyle({ gridColumn: '2 / span 2' });
    expect(labels[1]).toHaveStyle({ gridColumn: '7 / span 2' });
    expect(labels[0]).toHaveAccessibleName(expect.stringContaining(formatPlanningDate(before.startsOn)));
    const root = container.querySelector<HTMLElement>('.planning-column-highlights');
    expect(root?.style.getPropertyValue('--planning-band-fill')).toContain('calc(7 * var(--planning-day-width))');
    rerender(<PlanningColumnHighlights {...props} collectiveBands={[outside]}>Planning</PlanningColumnHighlights>);
    expect(root).not.toHaveClass('has-collective-bands');
    expect(screen.queryByText('Statut collectif')).not.toBeInTheDocument();
  });

  it('preserves local highlights and interactive work beneath the collective period', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    const editWork = vi.fn();
    const pan = vi.fn();
    const { container } = render(<div onPointerDown={pan}>
      <PlanningColumnHighlights {...props} collectiveBands={[band]} onEditCollectiveBand={edit}>
        <div className="planning-timeline-row"><button onClick={editWork}>Travail planifié</button></div>
      </PlanningColumnHighlights>
    </div>);
    const date = screen.getAllByRole('button', { name: /Surligner/ })[1];
    await user.click(date);
    expect(date).toHaveAttribute('aria-pressed', 'true');
    const label = screen.getByRole('button', { name: /Modifier le statut collectif · Fermeture de la société/ });
    expect(label).toHaveStyle({ gridColumn: '3 / span 4' });
    await user.click(label);
    expect(edit).toHaveBeenCalledWith(band);
    expect(pan).not.toHaveBeenCalled();
    expect(date).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.planning-column-highlights')).toHaveClass('has-collective-bands');
    await user.click(screen.getByText('Travail planifié'));
    expect(editWork).toHaveBeenCalledOnce();
    expect(edit).toHaveBeenCalledOnce();
  });

  it('exposes the entire label on short bands to read-only users with the keyboard', async () => {
    const user = userEvent.setup();
    render(<PlanningColumnHighlights {...props} collectiveBands={[{ ...band, endsOn: band.startsOn }]}>Planning</PlanningColumnHighlights>);
    const trigger = screen.getByRole('button', { name: /Consulter le statut collectif/ });
    expect(trigger).toHaveClass('is-single-day');
    const heading = screen.getByText('Statut collectif');
    await user.hover(trigger);
    expect(heading).toHaveAttribute('data-preview', band.label);
    await user.unhover(trigger);
    expect(heading).not.toHaveAttribute('data-preview');
    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();
    expect(heading).toHaveAttribute('data-preview', band.label);
    await user.keyboard('{Escape}');
    expect(heading).not.toHaveAttribute('data-preview');
    await user.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Statut collectif' });
    expect(dialog).toHaveTextContent(band.label);
    expect(dialog).toHaveTextContent(formatPlanningDate(band.startsOn));
    // AppDialog moves focus on the next animation frame. Escape must target the dialog.
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.keyboard('{Escape}');
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('toggles discontinuous dates, supports the keyboard and leaves the underlying cells editable', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    const { container, unmount } = render(<PlanningColumnHighlights {...props}>
      <div className="planning-timeline-row"><button onClick={edit}>Case du planning</button></div>
    </PlanningColumnHighlights>);
    const buttons = screen.getAllByRole('button', { name: /Surligner/ });
    await user.click(buttons[0]);
    await user.click(buttons[2]);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.planning-column-highlights')?.getAttribute('style')).toContain('linear-gradient');
    await user.click(buttons[0]);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    buttons[2].focus();
    await user.keyboard(' ');
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'false');
    await user.keyboard('{Enter}');
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Case du planning' }));
    expect(edit).toHaveBeenCalledOnce();
    unmount();
    render(<PlanningColumnHighlights {...props}>Planning</PlanningColumnHighlights>);
    expect(screen.getAllByRole('button', { name: /Surligner/ }).every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('adds and removes contiguous groups by dragging without panning the calendar', async () => {
    const user = userEvent.setup();
    const pan = vi.fn();
    render(<div onPointerDown={pan}><PlanningColumnHighlights {...props}>Planning</PlanningColumnHighlights></div>);
    const buttons = screen.getAllByRole('button', { name: /Surligner/ });
    await user.pointer([{ keys: '[MouseLeft>]', target: buttons[1] }, { target: buttons[3] }, { keys: '[/MouseLeft]' }]);
    expect(buttons.slice(1, 4).every((button) => button.getAttribute('aria-pressed') === 'true')).toBe(true);
    expect(pan).not.toHaveBeenCalled();
    await user.pointer([{ keys: '[MouseLeft>]', target: buttons[3] }, { target: buttons[1] }, { keys: '[/MouseLeft]' }]);
    expect(buttons.every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);
  });
});
