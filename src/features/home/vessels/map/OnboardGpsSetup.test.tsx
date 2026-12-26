import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import OnboardGpsSetup from './OnboardGpsSetup';

const key = 'abcd'.repeat(16);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const toggle = () => fireEvent.click(screen.getByText(/^GPS du bord/));

async function setup(paired = false) {
  const rpc = vi.fn().mockResolvedValue({ data: key, error: null });
  const onRefresh = vi.fn();
  render(<OnboardGpsSetup client={{ rpc } as unknown as SupabaseClient} vesselId={4}
    vesselName="GOURY" paired={paired} onRefresh={onRefresh} />);
  expect(screen.queryByRole('link')).toBeNull();
  toggle();
  expect(await screen.findByRole('link', { name: /connecteur Windows/ })).toHaveAttribute('href', '/connectors/SeaPilot-GPS.ps1');
  return { rpc, onRefresh };
}

afterEach(() => vi.unstubAllGlobals());

it('confirme le navire puis masque, copie et oublie sa clé à la fermeture', async () => {
  const { rpc, onRefresh } = await setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  click('Créer une clé');
  expect(screen.getByText('GOURY')).toBeVisible();
  expect(rpc).not.toHaveBeenCalled();
  click('Confirmer');
  await screen.findByRole('button', { name: 'Copier la clé' });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('fleet_gps_pair', { p_vessel_id: 4, p_revoke: false });
  expect(onRefresh).toHaveBeenCalledOnce();
  expect(screen.queryByText(key)).toBeNull();
  click('Copier la clé');
  expect(await screen.findByRole('status')).toHaveTextContent('Clé copiée');
  expect(writeText).toHaveBeenCalledExactlyOnceWith(key);
  click('Afficher la clé');
  expect(screen.getByText(key)).toBeVisible();
  click('Masquer la clé');
  expect(screen.queryByText(key)).toBeNull();
  click('Afficher la clé');
  toggle();
  await waitFor(() => expect(screen.queryByText(key)).toBeNull());
  toggle();
  await screen.findByRole('link');
  expect(screen.queryByRole('button', { name: 'Copier la clé' })).toBeNull();
});

it('permet d’annuler le renouvellement et exige une confirmation distincte pour révoquer', async () => {
  const { rpc, onRefresh } = await setup(true);
  click('Renouveler la clé');
  expect(screen.getByText(/cessera de fonctionner/)).toBeVisible();
  click('Annuler');
  click('Révoquer la clé');
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ data: null, error: null });
  click('Confirmer');
  await waitFor(() => expect(onRefresh).toHaveBeenCalledOnce());
  expect(rpc).toHaveBeenCalledExactlyOnceWith('fleet_gps_pair', { p_vessel_id: 4, p_revoke: true });
  expect(screen.queryByRole('button', { name: 'Copier la clé' })).toBeNull();
});

it('écarte une clé reçue après la fermeture, même si le volet a été rouvert', async () => {
  const { rpc, onRefresh } = await setup(true);
  let finish!: () => void;
  rpc.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve({ data: key, error: null }); }));
  click('Renouveler la clé');
  click('Confirmer');
  expect(screen.getByRole('button', { name: 'En cours…' })).toBeDisabled();
  toggle();
  await waitFor(() => expect(screen.queryByText('En cours…')).toBeNull());
  toggle();
  await screen.findByRole('button', { name: 'Renouveler la clé' });
  finish();
  await waitFor(() => expect(onRefresh).toHaveBeenCalledOnce());
  expect(screen.queryByRole('button', { name: 'Copier la clé' })).toBeNull();
  expect(document.body).not.toHaveTextContent(key);
});

it('ne divulgue ni réponse invalide, ni exception du serveur ou du presse-papiers', async () => {
  const { rpc, onRefresh } = await setup(true);
  rpc.mockRejectedValueOnce(new Error(key)).mockResolvedValueOnce({ data: 'invalide', error: null });
  click('Renouveler la clé');
  for (let i = 0; i < 2; i++) {
    click('Confirmer');
    expect(await screen.findByRole('alert')).not.toHaveTextContent(key);
    expect(onRefresh).not.toHaveBeenCalled();
  }
  click('Confirmer');
  await screen.findByRole('button', { name: 'Copier la clé' });
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error(key)) } });
  click('Copier la clé');
  expect(await screen.findByRole('status')).toHaveTextContent('Copie impossible');
  expect(document.body).not.toHaveTextContent(key);
});
