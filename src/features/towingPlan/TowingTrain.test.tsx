import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { marker, newTowingPlan, symbols, type Marker, type TowingDraft } from './towingPlanModel';
import { SymbolDesignContext } from './towingSymbolCatalog';
import { TowingTrain } from './TowingTrain';

const cableImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

function renderTrain(markers: Marker[]) {
  const plan = { ...newTowingPlan('LE ROZEL'), markers };
  const change = vi.fn<(patch: Partial<TowingDraft>) => void>();
  render(<SymbolDesignContext.Provider value={{
    wire: { label: 'Acier galvanisé', image: cableImage }, line: { label: 'Aussière' }, dyneema: { label: 'Tresse HMPE' },
    shackle: { label: 'Maillon' }, plate: { label: 'Plaque à trois trous' },
  }}>
    <TowingTrain plan={plan} items={[]} disabled={false} settings={{}} change={change}/>
  </SymbolDesignContext.Provider>);
  return () => change.mock.calls.at(-1)?.[0].markers;
}

it('affiche le nom du catalogue et conserve le nom standard à l’enregistrement du repère', () => {
  const saved = renderTrain([marker('line'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Aussière/ }));
  const name = screen.getByLabelText('Nom du repère');
  const selector = screen.getByLabelText('Symbole');
  expect(name).toHaveValue('Aussière');
  expect(within(selector).getByRole('option', { selected: true })).toHaveTextContent('Automatique · Aussière');
  fireEvent.change(selector, { target: { value: 'wire' } });
  expect(name).toHaveValue('Acier galvanisé');
  expect(screen.getByRole('dialog').querySelector('svg image')).toHaveAttribute('href', cableImage);
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'wire', name: symbols.wire });
});

it('reconnaît le nom automatique des anciens câbles au changement de symbole', () => {
  const saved = renderTrain([marker('wire', 'Câble'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Acier galvanisé/ }));
  fireEvent.change(screen.getByLabelText('Symbole'), { target: { value: 'line' } });
  expect(screen.getByLabelText('Nom du repère')).toHaveValue('Aussière');
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'line', name: symbols.line });
});

it('préserve les noms libres et les modifications locales lors du changement de symbole', () => {
  const saved = renderTrain([marker('wire', 'Remorque de secours'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Remorque de secours/ }));
  const name = screen.getByLabelText('Nom du repère');
  const selector = screen.getByLabelText('Symbole');
  fireEvent.change(selector, { target: { value: 'line' } });
  expect(name).toHaveValue('Remorque de secours');
  fireEvent.change(name, { target: { value: 'Remorque courte' } });
  fireEvent.change(selector, { target: { value: 'dyneema' } });
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'dyneema', name: 'Remorque courte' });
});

it('reprend le catalogue dans l’assemblage sans figer ses libellés dans les données du plan', () => {
  const saved = renderTrain([marker('bridle'), marker('winch')]);
  const assemble = screen.getByRole('button', { name: 'Assembler la patte d’oie · Ligne 1' });
  expect(assemble).toHaveTextContent('Assembler la patte d’oie');
  fireEvent.click(assemble);
  expect(screen.getByRole('dialog', { name: 'Assembler la patte d’oie' })).toBeVisible();
  for (const label of ['Type du brin bâbord', 'Type du brin tribord', 'Liaison en sortie']) {
    const selector = screen.getByLabelText(label);
    expect(within(selector).getByRole('option', { name: 'Tresse HMPE' })).toHaveValue('dyneema');
    fireEvent.change(selector, { target: { value: 'dyneema' } });
  }
  fireEvent.click(screen.getByLabelText('Maillon bâbord'));
  fireEvent.click(screen.getByLabelText(/Identifier la plaque · Plaque à trois trous/));
  fireEvent.click(screen.getByLabelText('Maillon de sortie'));
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer l’assemblage' }));
  expect(saved()?.[0].legSymbols).toEqual(['dyneema', 'dyneema']);
  expect(saved()?.map(row => row.name)).toEqual([
    symbols.bridle, 'Manille bâbord', symbols.plate, 'Manille de sortie', symbols.dyneema, symbols.winch,
  ]);
});
