import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GouryTankList } from './GouryTankList';
import { gouryTankName } from './models/gouryTanks';

afterEach(cleanup);

it('distingue les capacités historiques du stock et signale le cas de la 10-C', () => {
  render(<GouryTankList selected="" onSelect={vi.fn()} />);
  const summary = screen.getByText(/Localiser les 18 caisses du GOURY/);
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  expect(screen.getAllByRole('button')).toHaveLength(18);
  expect(screen.getByText(/568-10-08 B/)).toHaveTextContent(/100 %.*quantité à bord/);
  expect(screen.getByText('Gasoil').closest('p')).toHaveTextContent(/116 030 L.*2 380 L.*118 410 L.*110 m³/);
  expect(screen.getByRole('button', { name: /10-C/ })).toHaveAccessibleDescription(/page 45.*ballast.*eau douce pour la glace.*à confirmer/);
});

it('sélectionne par code et suit le nom complet du repère affiché en 3D', () => {
  const onSelect = vi.fn();
  const { rerender } = render(<GouryTankList selected={gouryTankName('40-S')} onSelect={onSelect} />);
  fireEvent.click(screen.getByText(/Localiser les 18 caisses/));
  expect(screen.getByRole('button', { pressed: true })).toHaveTextContent(/40-S.*13 040 L.*Caisse 6.*p. 51/);
  const daily = screen.getByRole('button', { name: /80-P/ });
  expect(daily).toHaveAttribute('type', 'button');
  fireEvent.click(daily);
  expect(onSelect).toHaveBeenCalledWith('80-P');
  rerender(<GouryTankList selected={gouryTankName('80-P')} onSelect={onSelect} />);
  expect(screen.getByRole('button', { pressed: true })).toHaveTextContent(/80-P.*2 380 L.*Pont principal.*p. 62/);
});
