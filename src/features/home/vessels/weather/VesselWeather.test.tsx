import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MarineWeather } from './VesselWeather';
import type { VesselWeather } from './useVesselWeather';

const time = '2026-12-26T14:00:00Z';
const position = { latitude: 49.75, longitude: -1.6, at: '2026-12-23T12:00:00Z', label: 'WP 2' };
const forecast: NonNullable<VesselWeather['forecast']> = {
  ...position, pointId: 'vessel-1', etaUtc: time, fetchedAt: time,
  wind: { time, speedKnots: 18, directionDegrees: 225, gustKnots: null }, windMessage: '',
  seaState: { component: 'total', time, heightMeters: 1.48, periodSeconds: 11, directionDegrees: 227 },
  waves: { component: 'swell', time, heightMeters: 1.13, periodSeconds: 9, directionDegrees: 221 }, wavesMessage: '',
  attribution: 'Open-Meteo', sourceUrl: 'https://open-meteo.com/en/docs/marine-weather-api',
};

it('distinguishes total Hs from swell and shows wind origin, force and the scheduled position', () => {
  const refresh = vi.fn();
  const { container } = render(<MarineWeather status="ready" position={position} forecast={forecast} refresh={refresh} />);
  const bar = container.querySelector('summary')!;
  expect(bar).toHaveTextContent('1,48 m');
  expect(bar).not.toHaveTextContent('1,13 m');
  expect(bar).toHaveTextContent('18 nd · 5 Bft');
  expect(bar).toHaveTextContent('SO 225°');
  expect(bar).toHaveTextContent('Prévision 15:00 · Point GO prévu le 23/12/2026 13:00');
  expect(container.querySelector('.hv-marine')).toHaveAttribute('data-sea', 'true');
  fireEvent.click(bar);
  expect(screen.getByText(/Point prévu.*WP 2.*23\/12\/2026/)).toBeVisible();
  expect(screen.getByText(/Hs houle · 1,13 m/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
  expect(refresh).toHaveBeenCalledOnce();
  fireEvent.keyDown(bar, { key: 'Escape' });
  expect(container.querySelector('details')).not.toHaveAttribute('open');
});

it('preserves zero, labels swell-only coverage and clears stale weather when no position is available', () => {
  const { container, rerender } = render(<MarineWeather status="ready" refresh={vi.fn()} forecast={{ ...forecast,
    seaState: undefined, wind: { time, speedKnots: 0, directionDegrees: null, gustKnots: null } }} />);
  expect(container.querySelector('summary')).toHaveTextContent('Hs houle 1,13 m');
  expect(container.querySelector('summary')).toHaveTextContent('0 nd · 0 Bft');
  rerender(<MarineWeather status="no-position" refresh={vi.fn()} />);
  expect(container.querySelector('.hv-marine')).toBeNull();
  expect(container.querySelector('summary')).toHaveTextContent('Aucun point de route GO disponible');
  rerender(<MarineWeather status="hidden" refresh={vi.fn()} />);
  expect(container).toBeEmptyDOMElement();
});
