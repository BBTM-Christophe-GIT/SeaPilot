import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlanningPersonalPrintDialog } from './PlanningPersonalPrintDialog';
import { fetchPlanningAbsences } from './planningP12Queries';
import { getPlanningPermissions } from './planningPermissions';
import { planningPersonalPrintRange } from './planningPersonalPrintModel';
import { generatePlanningPersonalPrintPdf } from './planningPersonalPrintPdf';
import { type PlanningPerson } from './planningQueries';
import { EMPTY_PLANNING_OVERVIEW } from './usePlanningOverview';

vi.mock('./planningP12Queries', () => ({ fetchPlanningAbsences: vi.fn() }));
vi.mock('./planningPersonalPrintPdf', () => ({ generatePlanningPersonalPrintPdf: vi.fn() }));

const currentPerson: PlanningPerson = {
  id: 1, firstName: 'Camille', lastName: 'Moreau', functionLabel: '', gradeLabel: '',
  roleLabel: '', contractType: '', hiredOn: '', departedOn: '', active: true,
};
const colleague = { ...currentPerson, id: 2, firstName: 'André', lastName: 'Roux' };
const client = {} as SupabaseClient;
const overview = { ...EMPTY_PLANNING_OVERVIEW, people: [currentPerson, colleague] };

function mockDownload() {
  class DownloadUrl extends URL {
    static createObjectURL = vi.fn(() => 'blob:planning');
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal('URL', DownloadUrl);
  vi.mocked(fetchPlanningAbsences).mockResolvedValue([]);
  vi.mocked(generatePlanningPersonalPrintPdf).mockResolvedValue(new Blob());
  return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('PlanningPersonalPrintDialog', () => {
  it.each(['marin', 'capitaine'] as const)('restricts %s to their own training in the PDF', async (role) => {
    mockDownload();
    const { start } = planningPersonalPrintRange(1);
    const training = { id: 1, personId: 1, title: 'Formation', startsOn: start, endsOn: start, status: 'Formation' as const };
    const hrTrainings = [training, { ...training, id: 2, personId: 2, title: 'Stage d’un autre marin' }];
    render(
      <PlanningPersonalPrintDialog canExportOtherPeople={getPlanningPermissions([role]).canExport}
        client={client} currentPersonId={1} onClose={vi.fn()} onExported={vi.fn()} overview={{ ...overview, hrTrainings }} />,
    );

    const person = screen.getByRole('combobox', { name: 'Collaborateur' });
    expect(within(person).getAllByRole('option')).toHaveLength(1);
    expect(person).toHaveValue('1');
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le PDF' }));
    await waitFor(() => expect(generatePlanningPersonalPrintPdf).toHaveBeenCalledOnce());
    const [pdfInput] = vi.mocked(generatePlanningPersonalPrintPdf).mock.calls[0];
    expect(pdfInput.months[0].groups).toEqual([
      { startDay: 1, endDay: 1, label: 'Formation', tone: 'training', track: 0 },
    ]);
  });

  it('preselects the signed-in collaborator, then exports the selected collaborator and the requested months', async () => {
    const download = mockDownload();
    const onExported = vi.fn();
    render(
      <PlanningPersonalPrintDialog canExportOtherPeople client={client} currentPersonId={1}
        onClose={vi.fn()} onExported={onExported} overview={overview} />,
    );

    const person = screen.getByRole('combobox', { name: 'Collaborateur' });
    const months = screen.getByRole('combobox', { name: 'Nombre de mois' });
    expect(person).toHaveValue('1');
    expect(within(person).getAllByRole('option')).toHaveLength(2);
    expect(within(months).getAllByRole('option')).toHaveLength(12);
    fireEvent.change(person, { target: { value: '2' } });
    fireEvent.change(months, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le PDF' }));

    await waitFor(() => expect(onExported).toHaveBeenCalledOnce());
    expect(fetchPlanningAbsences).toHaveBeenCalledExactlyOnceWith(client, 2);
    const [pdfInput] = vi.mocked(generatePlanningPersonalPrintPdf).mock.calls[0];
    expect(pdfInput.personName).toBe('André Roux');
    expect(pdfInput.startsOn).toMatch(/-01$/);
    expect(pdfInput.months).toHaveLength(12);
    expect(download.mock.contexts[0]).toHaveProperty('download', `planning-andre-roux-${pdfInput.startsOn.slice(0, 7)}.pdf`);
  });
});
