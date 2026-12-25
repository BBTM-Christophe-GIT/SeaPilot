import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SeaOperationFleetFuel } from './SeaOperationFleetFuel';
import type { SeaOperationFleetFuelLevel } from './seaOperationFleetFuelQuery';

const vessel: SeaOperationFleetFuelLevel = {
  vesselId: 15, vesselName: 'LANDEMER', lengthOverall: '19,5 m', maxSpeedKnots: 16,
  capacityLiters: 24714, fuelLiters: 1700, measuredAt: null, source: null, baselineDate: null, baselineFuelLiters: null,
  deductedFuelLiters: null, refuelLiters: null, canSetBaseline: false, rateLitersPerHour: 200, rateSampleCount: 10,
};

async function showAutonomy(row: SeaOperationFleetFuelLevel) {
  const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, liters: null, costEuros: null, unpricedLiters: 0 }));
  const rpc = vi.fn().mockResolvedValue({ data: { years: [], months, costSource: 'dpr' }, error: null });
  render(<SeaOperationFleetFuel client={{ rpc } as unknown as SupabaseClient} historyRefresh={0} rows={[row]} error={undefined}
    reload={vi.fn()} averages={new Map()} onRetryAverages={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: `Détails carburant · ${row.vesselName}` }));
  await screen.findByText('Aucune consommation renseignée pour cette année.');
  const autonomy = within(screen.getByRole('region', { name: 'Autonomie estimée' }));
  return {
    normal: autonomy.getByRole('region', { name: 'Vitesse moyenne' }),
    towing: autonomy.getByRole('region', { name: 'Vitesse moyenne en remorque' }),
  };
}

describe('fleet autonomy by navigation profile', () => {
  it('affiche l’estimation de HOLENN EUSA sans inventer de jauge ni modifier le stock', async () => {
    await showAutonomy({ ...vessel, vesselId: 5, vesselName: 'HOLENN EUSA', capacityLiters: null, fuelLiters: 60 });
    const stock = within(screen.getByRole('region', { name: 'Soutes' }));
    expect(stock.getByText(/env\. 120 L/)).toBeVisible();
    expect(stock.getByText('60 L')).toBeVisible();
    expect(stock.queryByRole('meter')).toBeNull();
    expect(stock.queryByText(/%/)).toBeNull();
  });

  it('calculates independent distance and duration from each observed speed and fuel rate', async () => {
    const { normal, towing } = await showAutonomy({ ...vessel, navigationProfiles: {
      normal: { speedKnots: 8.54, litersPerNm: 20, sampleCount: 3 }, towing: { speedKnots: 5, litersPerNm: 42.5, sampleCount: 2 },
    } });
    expect(within(normal).getByText('8,5 nd')).toBeVisible();
    expect(within(normal).getByText('10 h · 85 NM')).toBeVisible();
    expect(within(normal).getByText('20 L/NM')).toBeVisible();
    expect(normal.querySelector('.so-speed-dial-progress')).toHaveAttribute('stroke-dasharray', '0.53375 1');
    expect(within(towing).getByText('5,0 nd')).toBeVisible();
    expect(within(towing).getByText('8 h · 40 NM')).toBeVisible();
    expect(within(towing).getByText('42,5 L/NM')).toBeVisible();
    expect(within(towing).getByText('16 nd')).toBeVisible();
    expect(towing.querySelector('.so-speed-dial-progress')).toHaveAttribute('stroke-dasharray', '0.3125 1');
  });

  it('shows a measured speed and autonomy without Vmax while leaving missing towing data empty', async () => {
    const { normal, towing } = await showAutonomy({ ...vessel, maxSpeedKnots: null, navigationProfiles: {
      normal: { speedKnots: 6.3, litersPerNm: 10, sampleCount: 1 }, towing: null,
    } });
    expect(within(normal).getByText('6,3 nd')).toBeVisible();
    expect(within(normal).getByText('27 h · 170 NM')).toBeVisible();
    expect(within(normal).getByText('non renseignée')).toBeVisible();
    expect(within(normal).getByText('0–10 nd')).toBeVisible();
    expect(normal.querySelector('.so-speed-dial-progress')).toHaveAttribute('stroke-dasharray', '0.63 1');
    expect(within(towing).getByText('Aucun relevé de vitesse')).toBeVisible();
    expect(within(towing).getByText('0–10 nd')).toBeVisible();
    expect(towing.querySelector('.so-speed-dial-track')).toBeInTheDocument();
    expect(towing.querySelector('.so-speed-dial-needle')).toBeNull();
    expect(within(towing).queryByText(/ NM$/)).toBeNull();
  });

  it('keeps both scales honest if an observed speed exceeds the configured Vmax', async () => {
    const { normal, towing } = await showAutonomy({ ...vessel, maxSpeedKnots: 11, navigationProfiles: {
      normal: { speedKnots: 12, litersPerNm: null, sampleCount: 1 }, towing: { speedKnots: 7.5, litersPerNm: 15, sampleCount: 2 },
    } });
    expect(within(normal).getByText('Autonomie indisponible')).toBeVisible();
    for (const profile of [normal, towing]) {
      expect(within(profile).getByText('11 nd')).toBeVisible();
      expect(within(profile).getByText('0–15 nd')).toBeVisible();
    }
    expect(normal.querySelector('.so-speed-dial-progress')).toHaveAttribute('stroke-dasharray', '0.8 1');
    expect(towing.querySelector('.so-speed-dial-progress')).toHaveAttribute('stroke-dasharray', '0.5 1');
  });
});

it('displays the latest tanks in the requested unit without changing the historical measurement or the stock', async () => {
  const date = '2026-11-08';
  const time = '08:30';
  const port = { key: 'main-1', name: 'Caisse 1 - 25-P', capacityLiters: 13280, liters: 3980 };
  const starboard = { key: 'main-2', name: 'Caisse 2 - 20-S', capacityLiters: 16790, liters: 8400 };
  const empty = { key: 'main-3', name: 'Caisse 3 - 30-S', capacityLiters: 11980, liters: 0 };
  const goury = { ...vessel, vesselId: 1, vesselName: 'GOURY', capacityLiters: 42050, fuelLiters: 12380,
    latestTankReading: { date, time, superseded: false, updatesFuelBaseline: true, tanks: [port, starboard, empty] } };
  const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, liters: null, costEuros: null, unpricedLiters: 0 }));
  const rpc = vi.fn(async (name: string) => name === 'sea_operation_fuel_tanks'
    ? { error: null, data: { vesselId: 1, date, time, times: [time], canSetBaseline: false,
      tanks: [{ ...port, soundingCode: '25P', soundingPoints: [[1590, 3980], [1870, 5310]] },
        { ...starboard, soundingCode: '20S', soundingPoints: [[2480, 8400], [2810, 10070]] },
        { ...empty, soundingCode: '30S', soundingPoints: [[350, 600], [430, 1200]] }],
      reading: { version: 1, savedAt: '2026-11-08T08:30:00Z', mainLiters: 12380, superseded: false,
        tanks: [{ ...port, unit: 'liters', value: 3980 }, { ...starboard, unit: 'm', value: 2.48, soundingCode: '20S' },
          { ...empty, unit: 'liters', value: 0 }] } } }
    : { error: null, data: { years: [], months, costSource: 'dpr' } });
  const openStability = vi.fn();
  render(<SeaOperationFleetFuel client={{ rpc } as unknown as SupabaseClient} historyRefresh={0} rows={[goury]} error={undefined}
    reload={vi.fn()} onRetryAverages={vi.fn()} onOpenTankStability={openStability} />);

  fireEvent.click(screen.getByRole('button', { name: 'Détails carburant · GOURY' }));
  await screen.findByText('Aucune consommation renseignée pour cette année.');
  const latest = within(screen.getByRole('region', { name: 'Dernier relevé Soutes' }));
  const unit = latest.getByLabelText('Unité d’affichage');
  const meter = screen.getByRole('meter', { name: 'Stock de carburant' });
  expect(latest.getByText('8,4 m³')).toBeVisible();
  const card = latest.getByRole('button', { name: 'Consulter le barème ou le plan · Caisse 2 - 20-S' });
  expect(card).toContainElement(latest.getByText('8,4 m³'));
  expect(card).toHaveAccessibleDescription(/8,4 m³.*16,79 m³/u);
  expect(card.querySelector('svg')).toBeNull();
  fireEvent.click(latest.getByText('Caisse 2 - 20-S'));
  expect(openStability).toHaveBeenCalledWith(1, starboard, card);
  fireEvent.change(unit, { target: { value: 'L' } });
  expect(latest.getByText('8 400 L')).toBeVisible();
  expect(meter).toHaveAttribute('aria-valuetext', expect.stringMatching(/12\s380 L/u));
  expect(rpc.mock.calls.map(([name]) => name)).not.toContain('sea_operation_fuel_tanks');

  fireEvent.change(unit, { target: { value: 'm' } });
  expect(await latest.findByText('2,48 m')).toBeVisible();
  expect(latest.getByText('1,59 m')).toBeVisible();
  expect(latest.getByText('Hauteur relevée')).toBeVisible();
  expect(latest.getByText('Hauteur calculée selon le barème')).toBeVisible();
  expect(latest.getByText('Hauteur indisponible')).toBeVisible();
  expect(within(card).getByText('Max. du barème 2,81 m')).toBeVisible();
  expect(within(card).queryByText(/16,79 m³/u)).not.toBeInTheDocument();
  expect(meter).toHaveAttribute('aria-valuetext', expect.stringContaining('12,38 m³'));
  expect(rpc).toHaveBeenLastCalledWith('sea_operation_fuel_tanks', { p_vessel_id: 1, p_date: date, p_time: time });
});

describe('Sludges on the SUROIT fleet card', () => {
  function showSludges(liters: number | null) {
    const suroit: SeaOperationFleetFuelLevel = {
      ...vessel, vesselId: 16, vesselName: 'SUROIT', sludgeTank: { liters, capacityLiters: 10_000 },
    };
    const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, liters: null, costEuros: null, unpricedLiters: 0 }));
    const rpc = vi.fn().mockResolvedValue({ data: { years: [], months, costSource: 'dpr' }, error: null });
    render(<SeaOperationFleetFuel client={{ rpc } as unknown as SupabaseClient} historyRefresh={0} rows={[vessel, suroit]} error={undefined}
      reload={vi.fn()} onRetryAverages={vi.fn()} />);
    const card = screen.getByRole('heading', { name: 'SUROIT' }).closest('li')!;
    expect(within(card).getByRole('button', { name: 'Détails carburant · SUROIT' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(screen.getByRole('heading', { name: 'LANDEMER' }).closest('li')!).queryByText('Sludges')).not.toBeInTheDocument();
    return within(card);
  }

  it.each([
    [0, 'normal', '0'],
    [5999, 'normal', '59,9'],
    [6000, 'warning', '60'],
    [7499, 'warning', '74,9'],
    [7500, 'critical', '75'],
    [8000, 'critical', '80'],
    [9500, 'critical', '95'],
  ] as const)('shows %s liters with the %s threshold status before expanding the card', (liters, level, displayedPercent) => {
    const card = showSludges(liters);
    const meter = card.getByRole('meter', { name: 'Sludges' });
    expect(meter).toHaveAttribute('data-level', level);
    expect(Number(meter.getAttribute('aria-valuenow'))).toBeCloseTo(liters / 100);
    expect(meter).toHaveAttribute('aria-valuetext', expect.stringMatching(new RegExp(`^${displayedPercent}\\s% ·`)));
    expect(card.queryByText('Sludges')).not.toBeInTheDocument();
    expect(meter.previousElementSibling?.querySelector('.lucide-fuel')).toBeInTheDocument();
    expect(!!meter.closest('li')?.querySelector('.so-fuel-sludge-alert .lucide-triangle-alert')).toBe(level === 'critical');
  });

  it('shows the empty gauge without a caption and lists the configured capacity in Soutes', async () => {
    const card = showSludges(null);
    expect(card.getByTitle('Sludges')).toHaveAttribute('data-level', 'unknown');
    expect(card.queryByText('Sludges')).not.toBeInTheDocument();
    expect(card.queryByText('Non renseigné')).not.toBeInTheDocument();
    expect(card.queryByRole('meter', { name: 'Sludges' })).not.toBeInTheDocument();
    fireEvent.click(card.getByRole('button', { name: 'Détails carburant · SUROIT' }));
    await screen.findByText('Aucune consommation renseignée pour cette année.');
    const soutes = within(screen.getByRole('region', { name: 'Soutes' }));
    expect(soutes.getByText('Sludges')).toBeVisible();
    expect(soutes.getByText('— / 10 m³')).toBeVisible();
  });

  it('lists the measured sludge volume and percentage in the expanded Soutes panel', async () => {
    const card = showSludges(7500);
    fireEvent.click(card.getByRole('button', { name: 'Détails carburant · SUROIT' }));
    await screen.findByText('Aucune consommation renseignée pour cette année.');
    const soutes = within(screen.getByRole('region', { name: 'Soutes' }));
    expect(soutes.getByText('Sludges')).toBeVisible();
    expect(soutes.getByText('7,5 m³ / 10 m³')).toBeVisible();
    expect(soutes.getByText(/^75\s%$/)).toBeVisible();
  });
});
