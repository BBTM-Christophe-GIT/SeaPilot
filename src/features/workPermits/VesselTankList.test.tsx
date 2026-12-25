import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VesselTankList } from './VesselTankList';
import { gouryTankName } from './models/gouryTanks';
import { vesselTankCatalog } from './models/vesselTankCatalog';

afterEach(cleanup);
const goury = vesselTankCatalog('GOURY')!;

it('affiche les capacités des tables du GOURY et inclut le pic avant en eau douce', () => {
  render(<VesselTankList catalog={goury} selected="" onSelect={vi.fn()} />);
  const summary = screen.getByText(/Localiser les 18 caisses du GOURY/);
  expect(summary.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(summary);
  expect(screen.getAllByRole('button')).toHaveLength(18);
  expect(screen.getByText(/568-10-08 B/)).toHaveTextContent(/100 %.*quantité à bord/);
  expect(screen.getByText('Gasoil').closest('p')).toHaveTextContent(/116 030 L.*2 380 L.*118 410 L.*26 160 L/);
  expect(summary.closest('details')).not.toHaveTextContent(/brochure|110 m³/i);
  const peak = screen.getByRole('button', { name: /10-C/ });
  expect(peak).toHaveAccessibleDescription(/armement confirme.*eau douce/);
  expect(peak).not.toHaveTextContent(/ballast/);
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

it('confirme le maximum de l’ÎLE DE FRANCE hors journalières et conserve les limites du manuel', () => {
  const catalog = vesselTankCatalog('L’ÎLE DE FRANCE')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  fireEvent.click(screen.getByText(catalog.title));
  expect(screen.getByText(/10 866 L/)).toHaveTextContent(/armement confirme.*quatre soutes au débordement.*hors caisses journalières/);
  expect(screen.getByText(catalog.title).closest('details')).not.toHaveTextContent(/12 010 L|3 430 L|5 150 L/);
  for (const tank of screen.getAllByRole('button', { name: /GO[1-4]/ })) {
    expect(tank).toHaveAccessibleDescription(/Maximum au débordement.*objectif de remplissage/);
  }
  expect(screen.getByRole('button', { name: /CJ1/ })).toHaveTextContent(/Volume non établi.*Capacité à confirmer/);
  expect(screen.getAllByRole('button')).toHaveLength(9);
  expect(screen.getAllByText(/Position non établie/).length).toBeGreaterThan(0);
});

it('préserve le caractère approximatif de la capacité confirmée pour HOLENN EUSA', () => {
  const catalog = vesselTankCatalog('HOLENN EUSA')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  const summary = screen.getByText(catalog.title);
  fireEvent.click(summary);
  expect(summary.closest('details')).toHaveTextContent(/armement confirme.*environ 120 L/);
  expect(summary.closest('details')).not.toHaveTextContent(/brochure|150 L|à confirmer/i);
  expect(screen.getByRole('button')).toHaveTextContent(/≈ 120 L.*couples 5 et 6/);
});

it('retient le plan et la visite de l’HIRONDELLE et distingue les remplissages des caisses', () => {
  const catalog = vesselTankCatalog('HIRONDELLE DE LA MANCHE')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  const summary = screen.getByText(catalog.title);
  fireEvent.click(summary);
  expect(summary.closest('details')).toHaveTextContent(/deux caisses de 800 L.*1 600 L.*côté des remplissages/);
  expect(summary.closest('details')).not.toHaveTextContent(/brochure|900 L/i);
  expect(screen.getAllByRole('button', { name: /800 L/ })).toHaveLength(2);
  expect(screen.getByRole('button', { name: /Eau douce/ })).toHaveTextContent(/Volume non établi/);
});

it('ne crée pas de capacité ou de repère sans source et exclut le BR71', () => {
  const catalog = vesselTankCatalog('BBTM TENDER 1')!;
  render(<VesselTankList catalog={catalog} selected="" onSelect={vi.fn()} />);
  fireEvent.click(screen.getByText(catalog.title));
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(screen.getByText(/Position et capacité inconnues/)).toBeVisible();
  expect(vesselTankCatalog('BR71')).toBeUndefined();
});
