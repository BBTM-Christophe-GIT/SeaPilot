import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KpiPrintDialog } from './KpiPrintDialog';
import type { KpiProcessReport } from './kpiProcessReport';

describe('Préparation du PDF des processus', () => {
  it('actualise les indicateurs liés selon les processus et les cases cochées, avec un commentaire par objectif', () => {
    const urgent = { id: 'brevet.urgent', label: 'Urgent', value: '0' };
    const renewal = { id: 'brevet.revalidation', label: 'À revalider', value: '8' };
    const accidents = { id: 'safety.tri', label: 'Accidents enregistrables', value: '7' };
    const report: KpiProcessReport = {
      year: 2026, asOf: '2026-04-15', scope: 'GOURY', warnings: [],
      processes: [
        { id: 'rh', label: 'Ressources humaines', score: 75, scoreLabel: '1 cible',
          objectives: [{ id: 'obj', title: 'Former les équipages', progress: 10,
            indicatorId: urgent.id, indicatorLabel: urgent.label, indicatorValue: urgent.value,
            additionalIndicators: [renewal, accidents] }],
          indicators: [urgent, renewal].map((item) => ({ ...item, detail: '', reportId: 'hr-brevets' as const })) },
        { id: 'safety', label: 'Sécurité', score: null, scoreLabel: '', objectives: [],
          indicators: [{ ...accidents, detail: '', reportId: 'social-safety-2' }] },
      ],
    };
    const onApply = vi.fn();
    render(<KpiPrintDialog report={report} options={{ kpiProcessIds: ['rh'] }} onApply={onApply} onClose={vi.fn()} />);
    expect(screen.getByText('Urgent · 0')).toBeVisible();
    expect(screen.getByText('À revalider · 8')).toBeVisible();
    expect(screen.queryByText(/Accidents/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Commentaire · Former les équipages' }), { target: { value: 'À vérifier' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tout décocher' }));
    expect(screen.getByText('Hors sélection')).toBeVisible();
    fireEvent.click(screen.getByRole('checkbox', { name: /À revalider/ }));
    expect(screen.queryByText('Urgent · 0')).not.toBeInTheDocument();
    expect(screen.getByText('À revalider · 8')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer au PDF' }));
    expect(onApply).toHaveBeenCalledWith({
      kpiIndicatorIds: [accidents.id, renewal.id], kpiObjectiveComments: { obj: 'À vérifier' },
    });
  });
});
