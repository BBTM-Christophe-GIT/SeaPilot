import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VesselTankList } from './VesselTankList';
import { gouryTankName } from './models/gouryTanks';
import { vesselTankCatalog } from './models/vesselTankCatalog';

afterEach(cleanup);
const goury = vesselTankCatalog('GOURY')!;

it('distingue les capacités historiques du stock et inclut le pic avant en eau douce', () => {
  render(<VesselTankList catalog={goury} selected="" onSelect={vi.fn()} />);
  const summary = screen.getByText(/Localiser les 18 caisses du GOURY/);
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  expect(screen.getAllByRole('button')).toHaveLength(18);
  expect(screen.getByText(/568-10-08 B/)).toHaveTextContent(/100 %.*quantité à bord/);
  expect(screen.getByText('Gasoil').closest('p')).toHaveTextContent(/116 030 L.*2 380 L.*118 410 L.*110 m³.*26 160 L/);
  const peak = screen.getByRole('button', { name: /10-C/ });
  expect(peak).toHaveAccessibleDescription(/confirme l’eau douce.*p. 45.*ballast/);
  expect(peak).toHaveTextContent(/Eau douce du pic avant.*10 150 L/);
});

it('sélectionne par code et suit le nom complet du repère affiché en 3D', () => {
  const onSelect = vi.fn();
  const { rerender } = render(<VesselTankList catalog={goury} selected={gouryTankName('40-S')} onSelect={onSelect} />);
  fireEvent.click(screen.getByText(/Localiser les 18 caisses/));
  expect(screen.getByRole('button', { pressed: true })).toHaveTextContent(/40-S.*13 040 L.*Caisse 6.*p. 51/);
  const daily = screen.getByRole('button', { name: /80-P/ });
  expect(daily).toHaveAttribute('type', 'button');
  fireEvent.click(daily);
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ code: '80-P', deck: 'main' }));
  rerender(<VesselTankList catalog={goury} selected={gouryTankName('80-P')} onSelect={onSelect} />);
  expect(screen.getByRole('button', { pressed: true })).toHaveTextContent(/80-P.*2 380 L.*pont principal.*p. 62/);
});

it('signale les écarts et offre la localisation uniquement lorsque le plan le permet', () => {
  const catalog = vesselTankCatalog('L’ÎLE DE FRANCE')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  fireEvent.click(screen.getByText(catalog.title));
  expect(screen.getByText(/10 866 L/)).toHaveTextContent(/débordement.*12 010 L/);
  expect(screen.getAllByRole('button')).toHaveLength(9);
  expect(screen.getAllByText(/Position non établie/).length).toBeGreaterThan(0);
});

it('ne crée pas de capacité ou de repère sans source et exclut le BR71', () => {
  const catalog = vesselTankCatalog('BBTM TENDER 1')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  fireEvent.click(screen.getByText(catalog.title));
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(screen.getByText(/Position et capacité inconnues/)).toBeVisible();
  expect(vesselTankCatalog('BR71')).toBeUndefined();
});
