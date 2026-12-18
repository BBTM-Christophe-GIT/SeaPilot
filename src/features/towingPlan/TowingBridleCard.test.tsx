import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { junctionShackle } from './towingJunction';
import { bridleAngle, marker, type Bridle, type Equipment, type Marker } from './towingPlanModel';
import { SymbolDesignContext } from './towingSymbolCatalog';
import { TowingBridleCard } from './TowingBridleCard';

const equipment = (id: number, reference: string): Equipment =>
  ({ id, service: 1, assignment: 1, kind: 'towing', reference, swl: '', description: '' });
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const lengthField = 'Longueur des brins (m)';
const spacingField = 'Écartement (m)';

function show(geometry?: Bridle) {
  const update = vi.fn();
  const validity = vi.fn();
  function Editor() {
    const [bridle, setBridle] = useState(geometry);
    const [manual, setManual] = useState<number>();
    const row = { ...marker('bridle'), bridle };
    return <TowingBridleCard rows={[row]} angle={manual ?? bridleAngle(row) ?? 78.74} manual={manual} onAngle={setManual}
      onBridle={value => { update(value); setBridle(value); }} onValidityChange={validity}/>;
  }
  const view = render(<Editor/>);
  return { update, validity, unmount: view.unmount };
}

it('affiche les matériaux et références par bord, les manilles et la plaque assemblée', () => {
  const bridle: Marker = { ...marker('bridle'), legSymbols: ['dyneema', 'wire'],
    items: [{ ...equipment(1, 'CB-01'), bridleSide: 'starboard' }] };
  render(<SymbolDesignContext.Provider value={{ dyneema: { label: 'Tresse HMPE' } }}>
    <TowingBridleCard rows={[bridle, { ...junctionShackle('port'), items: [equipment(2, 'MA-01')] },
      junctionShackle('starboard'), { ...marker('plate'), items: [equipment(3, 'PL-02')] }, junctionShackle()]}
      angle={60} onAngle={vi.fn()} onBridle={vi.fn()}/>
  </SymbolDesignContext.Provider>);
  const parts = screen.getByRole('group', { name: 'Composition de la patte d’oie' });
  expect(parts).toHaveTextContent('Bâbord · Tresse HMPE');
  expect(parts).toHaveTextContent('Tribord · Câble acier · CB-01');
  expect(parts).toHaveTextContent('Plaque triangulaire · PL-02 · 3 × Manille · MA-01');
});

it('applique une seule longueur aux deux brins et distingue le calcul du réglage graphique', () => {
  const { update, validity } = show({ limit: 55 });
  change(lengthField, '12,5');
  expect(validity).toHaveBeenLastCalledWith(false);
  expect(update).not.toHaveBeenCalled();
  change(spacingField, '12.5');
  expect(update).toHaveBeenLastCalledWith({ port: 12.5, starboard: 12.5, spacing: 12.5, limit: 55 });
  expect(validity).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('status')).toHaveTextContent('60° · Limite dépassée');
  expect(screen.getByRole('status')).toHaveTextContent('30° de chaque côté de l’axe');
  change('Angle graphique en degrés', '90');
  fireEvent.blur(screen.getByLabelText('Angle graphique en degrés'));
  expect(screen.getByRole('slider')).toHaveValue('90');
  expect(screen.getByRole('status')).toHaveTextContent('60°');
  fireEvent.click(screen.getByRole('button', { name: 'Ouverture automatique' }));
  expect(Number((screen.getByRole('slider') as HTMLInputElement).value)).toBeCloseTo(60);
  expect(update).toHaveBeenCalledTimes(1);
});

it('écarte les saisies incompatibles, autorise la remise à blanc et libère la validation au démontage', () => {
  const { update, validity, unmount } = show({ port: 10, starboard: 10, spacing: 12, limit: 85 });
  for (const value of ['abc', '0', '-1', '6']) {
    change(lengthField, value);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(update).not.toHaveBeenCalled();
  }
  change(lengthField, '');
  change(spacingField, '');
  expect(update).toHaveBeenLastCalledWith({ port: undefined, starboard: undefined, spacing: undefined, limit: 85 });
  change(spacingField, '8');
  expect(validity).toHaveBeenLastCalledWith(false);
  unmount();
  expect(validity).toHaveBeenLastCalledWith(true);
});

it('conserve les longueurs historiques inégales tant qu’aucune valeur commune n’est saisie', () => {
  const { update } = show({ port: 3, starboard: 4, spacing: 5 });
  expect(screen.getByText(/Bâbord 3 m · Tribord 4 m/)).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('90°');
  expect(screen.getByRole('status')).not.toHaveTextContent('de chaque côté de l’axe');
  expect(screen.getByLabelText(spacingField)).toBeDisabled();
  expect(update).not.toHaveBeenCalled();
  change(lengthField, '5');
  expect(screen.getByRole('status')).toHaveTextContent('30° de chaque côté de l’axe');
  expect(update).toHaveBeenLastCalledWith({ port: 5, starboard: 5, spacing: 5 });
  expect(screen.getByLabelText(spacingField)).toBeEnabled();
});
