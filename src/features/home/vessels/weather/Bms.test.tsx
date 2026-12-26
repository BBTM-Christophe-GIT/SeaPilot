import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { BmsButtons, BmsCoverage, BmsPanel, BmsProvider } from './Bms';

const dieppe = { latitude: 50.149727, longitude: 1.128467, label: 'Dieppe – Le Tréport', source: 'reference' as const };
const coast = 'BMSCOTE-01-02';
const offshore = 'BMSLARGE-02-04';
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
function report(zone: string, number: string, remaining = 3600_000) {
  return Response.json({ zone, checkedAt: iso(0), bulletin: {
    number, issuedAt: iso(-60_000), startsAt: iso(0), expiresAt: iso(remaining), text: 'Avis ' + number + '\nFortes rafales.',
  } });
}
function fixture(now: string, reader: (zone: string) => Response) {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(now));
  const service = vi.fn(async (url: string) => reader(url.split('zone=')[1]));
  vi.stubGlobal('fetch', service);
  return service;
}
async function tick(ms = 0) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

function Ship({ name, position }: { name: string; position?: typeof dieppe }) {
  const [id, open] = useState('');
  return <BmsProvider position={position}>
    <BmsButtons name={name} onOpen={open} selected={id} />
    {id && <BmsPanel id={id} vesselName={name} />}
    <BmsCoverage />
  </BmsProvider>;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('partage les lectures par zone et ouvre le bulletin choisi sans changer de page', async () => {
  const read = fixture('2026-12-26T14:00Z', zone => report(zone, zone === coast ? '123' : '67'));
  const view = render(<><Ship name="GOURY" position={dieppe} /><Ship name="ROZEL" position={dieppe} /></>);
  await tick();
  expect(read).toHaveBeenCalledTimes(2);
  for (const zone of [coast, offshore]) {
    expect(read).toHaveBeenCalledWith('/api/bms?zone=' + zone, expect.objectContaining({ credentials: 'omit' }));
  }
  fireEvent.click(screen.getByRole('button', { name: /BMS Côte.*GOURY/ }));
  expect(screen.getByRole('heading', { name: /Baie de Somme/ })).toHaveFocus();
  expect(screen.getByRole('article')).toHaveTextContent('Avis 123');
  fireEvent.click(screen.getByRole('button', { name: /BMS Large.*GOURY/ }));
  expect(screen.getByRole('article')).toHaveTextContent('Avis 67');
  expect(screen.queryByText(/Avis 123/)).toBeNull();
  expect(screen.getByRole('link')).toHaveAttribute('href', 'https://meteofrance.com/meteo-marine/large/antifer/' + offshore);
  expect(read).toHaveBeenCalledTimes(2);
  view.rerender(<><Ship name="GOURY" /><Ship name="ROZEL" position={{ ...dieppe, latitude: 0 }} /></>);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByText(/Avis 67/)).toBeNull();
  expect(screen.getByText(/hors des zones/)).toBeVisible();
  expect(read).toHaveBeenCalledTimes(2);
});

it('retire le texte à son échéance et garde le bulletin de l’autre zone', async () => {
  let first = true;
  fixture('2026-12-27T14:00Z', zone => {
    if (zone === offshore) return report(zone, '42');
    if (!first) return Response.json({ zone, checkedAt: iso(0), bulletin: null });
    first = false;
    return report(zone, '86', 20_000);
  });
  render(<Ship name="GOURY" position={dieppe} />);
  await tick();
  fireEvent.click(screen.getByRole('button', { name: /Côte/ }));
  expect(screen.getByRole('article')).toHaveTextContent('Avis 86');
  await tick(20_000);
  expect(screen.getByRole('article')).toHaveTextContent('Aucun BMS annoncé');
  expect(screen.queryByRole('button', { name: /Côte/ })).toBeNull();
  expect(screen.getByRole('button', { name: /Large/ })).toBeVisible();
});

it('écarte les réponses périmées, les mauvaises zones et les erreurs puis actualise le volet ouvert', async () => {
  let ok = false;
  fixture('2026-12-28T14:00Z', zone => ok ? report(zone, '55') : zone === coast ? report(zone, '12', -1) : report(coast, '89'));
  render(<Ship name="GOURY" position={dieppe} />);
  await tick();
  expect(screen.getAllByRole('button', { name: /indisponible/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: /Large/ }));
  expect(screen.getByRole('article')).toHaveTextContent('Bulletin indisponible');
  ok = true;
  await tick(60_000);
  expect(screen.getByRole('article')).toHaveTextContent('Avis 55');
});

it('ne demande rien sans position autorisée et distingue une panne d’une absence de bulletin', async () => {
  const read = fixture('2026-12-29T14:00Z', zone => zone === coast
    ? new Response(null, { status: 503 }) : Response.json({ zone, checkedAt: iso(0), bulletin: null }));
  const view = render(<Ship name="GOURY" />);
  await tick();
  expect(read).not.toHaveBeenCalled();
  view.rerender(<Ship name="GOURY" position={dieppe} />);
  await tick();
  expect(screen.getByRole('button')).toHaveAccessibleName(/Côte indisponible/);
  expect(screen.getByText(/Vérification incomplète/)).toBeVisible();
});
