import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KpiPrintDialog } from './KpiPrintDialog';
import type { KpiProcessReport } from './kpiProcessReport';

describe('Préparation du PDF des processus', () => {
  it('distingue les tâches masquées des objectifs absents et conserve les commentaires des tâches masquées', () => {
    const report: KpiProcessReport = {
      year: 2026, asOf: '2026-04-15', scope: 'GOURY', warnings: [],
      processes: [
        { id: 'rh', label: 'Ressources humaines', score: null, scoreLabel: '', indicators: [], objectives: [], hiddenTaskCount: 1 },
        { id: 'safety', label: 'Sécurité', score: null, scoreLabel: '', indicators: [], objectives: [] },
      ],
    };
    const onApply = vi.fn();
    const options = { kpiObjectiveComments: { done: 'Fait' } };
    render(<KpiPrintDialog report={report} options={options} onApply={onApply} onClose={vi.fn()} />);
    expect(screen.getByText('1 tâche à 100 % masquée')).toBeVisible();
    expect(screen.queryByText('Aucun objectif pour ce processus.')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Processus' }), { target: { value: 'safety' } });
    expect(screen.getByText('Aucun objectif pour ce processus.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer au PDF' }));
    expect(onApply).toHaveBeenCalledWith({ kpiIndicatorIds: [], kpiObjectiveComments: { done: 'Fait' } });
  });

  it('regroupe les commentaires par niveau et conserve les saisies lors du changement de processus', () => {
    const base = { progress: 10, indicatorLabel: null, indicatorValue: null };
    const first = { id: 'init', label: 'Initialisation', index: 0 };
    const report: KpiProcessReport = {
      year: 2026, asOf: '2026-04-15', scope: 'GOURY', warnings: [],
      processes: [
        { id: 'rh', label: 'Ressources humaines', score: null, scoreLabel: '', indicators: [], objectives: [
          { ...base, id: 'a', title: 'Recenser', level: first },
          { ...base, id: 'b', title: 'Vérifier', level: first },
          { ...base, id: 'c', title: 'Former', level: { id: 'pilot', label: 'Pilotage', index: 1 } },
          { ...base, id: 'd', title: 'Planifier', level: { id: '', label: 'Sans niveau', index: -1 } },
          { ...base, id: 'e', title: 'Évaluer' },
        ] },
        { id: 'safety', label: 'Sécurité', score: null, scoreLabel: '', indicators: [],
          objectives: [{ ...base, id: 'f', title: 'Contrôler' }] },
      ],
    };
    const onApply = vi.fn();
    render(<KpiPrintDialog report={report} options={{}} onApply={onApply} onClose={vi.fn()} />);
    expect(screen.getAllByRole('heading', { level: 4 }).map((node) => node.textContent))
      .toEqual(['Initialisation', 'Pilotage', 'Sans niveau', 'Autres objectifs']);
    expect(screen.getAllByRole('textbox').map((field) => field.getAttribute('aria-label')))
      .toEqual(['Recenser', 'Vérifier', 'Former', 'Planifier', 'Évaluer'].map((name) => 'Commentaire · ' + name));
    const select = screen.getByRole('combobox', { name: 'Processus' });
    const comment = () => screen.getByRole('textbox', { name: 'Commentaire · Former' });
    fireEvent.change(comment(), { target: { value: 'Équipage formé' } });
    fireEvent.change(select, { target: { value: 'safety' } });
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'rh' } });
    expect(comment()).toHaveValue('Équipage formé');
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer au PDF' }));
    expect(onApply).toHaveBeenCalledWith({ kpiIndicatorIds: [], kpiObjectiveComments: { c: 'Équipage formé' } });
  });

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
