import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { FuelButton, StockButton } from '../FuelButton';
import type { VesselTankStatus } from './vesselTanks';

const vessel = { id: 1, name: 'GOURY', lengthOverall: 30, crew: [] };
const diesel: VesselTankStatus = {
  key: 'main-1', vesselId: 1, name: 'Cuve', liters: 1234, capacityLiters: 5000, coversMain: true, individualLevel: true,
  alert: 'warning', updatedAt: null, levelUpdatedAt: null, version: 'v1', comment: '',
};
const water: VesselTankStatus = {
  ...diesel, key: 'capacity-water', name: 'Pic avant', sectionName: 'Eau douce', liters: 500, capacityLiters: 2000, alert: 'danger',
};
const fuel = { tanks: [diesel, water], refresh: vi.fn() };

it('ouvre les soutes au clavier et expose les deux jauges, le niveau de gasoil et les alertes', async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  render(<StockButton vessel={vessel} fuel={fuel} onClick={open} />);
  const button = screen.getByRole('button', {
    name: /Soutes de GOURY · Gasoil 1,234 m³ · 24,7\s% · Niveau critique · Eau douce 500 L · 25\s% · 2 alertes de soutes/,
  });
  expect(button.querySelector('[data-fluid=diesel]')).toHaveAttribute('data-level', 'critical');
  expect(button.querySelector('[data-fluid=water] .hv-stock-track > span')).toHaveStyle({ width: '25%' });
  expect(button.querySelector('.hv-count.is-danger')).toHaveTextContent('2');
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(open).toHaveBeenCalledOnce();
});

it('distingue la jauge vide d’une cuve sans mesure, partielle ou sans capacité', () => {
  const unknown = { ...water, liters: null };
  const empty = { ...diesel, liters: 0 };
  const view = (tanks: VesselTankStatus[]) => <StockButton vessel={vessel} fuel={{ ...fuel, tanks }} onClick={vi.fn()} />;
  const { rerender } = render(view([empty, unknown]));
  const button = screen.getByRole('button', { name: /Gasoil 0 m³ · 0\s% .* Eau douce À relever/ });
  expect(button.querySelector('[data-fluid=diesel] .hv-stock-track > span')).toHaveStyle({ width: '0%' });
  expect(button.querySelector('[data-fluid=water] .hv-stock-track')).toBeEmptyDOMElement();
  rerender(view([unknown, { ...water, key: 'capacity-2' }]));
  expect(button).toHaveAccessibleName(/Eau douce Relevé partiel/);
  expect(button.querySelector('[data-fluid=water] .hv-stock-track')).toBeEmptyDOMElement();
  rerender(view([{ ...diesel, capacityLiters: null }]));
  expect(button).toHaveAccessibleName(/Gasoil 1\s?234 L · Capacité inconnue · Eau douce À configurer/);
  expect(button.querySelector('.hv-stock-track > span')).toBeNull();
});

it('conserve le bouton compact de la vue plein écran', () => {
  render(<FuelButton vessel={vessel} fuel={fuel} onClick={vi.fn()} />);
  const button = screen.getByRole('button', { name: /Soutes de GOURY · 1,234 m³ · 24,7\s%/ });
  expect(button.querySelector('.hv-stock-row')).toBeNull();
  expect(button.querySelector('.hv-count.is-danger')).toHaveTextContent('2');
});
