import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { estimatedBreakingLoad } from './liftingModel';
import { createLiftingPreviewClient, demoVessel, secondDemoVessel } from './liftingPreview';
import { fetchLiftingRegister, replaceLiftingItem, saveLiftingItem } from './liftingQueries';

describe('inventaire et données de remorquage', () => {
  it('calcule la charge en tf sans perte de centième et refuse les entrées incohérentes', () => {
    expect(estimatedBreakingLoad(0.29)).toBe(1.45);
    expect(estimatedBreakingLoad(2.4, 5.1)).toBe(12.24);
    expect(estimatedBreakingLoad(0.0000001, 3.5)).toBe(0.00000035);
    for (const swl of [null, undefined, -4, 0, NaN, Infinity, Number.MAX_VALUE]) {
      expect(estimatedBreakingLoad(swl)).toBeNull();
    }
    for (const factor of [-1, 0.99, NaN, Infinity]) expect(estimatedBreakingLoad(1, factor)).toBeNull();
  });

  it.each(['lifting', 'towing'] as const)('conserve la longueur et distingue MBL calculée et saisie · %s', async (kind) => {
    const client = createLiftingPreviewClient();
    const user = userEvent.setup();
    const material = async () => (await fetchLiftingRegister(client, demoVessel.id, kind)).items.find(item => item.description === 'ESSAI CHARGES');
    render(<MemoryRouter><LiftingPage client={client} section={kind} roles={['admin']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un matériel' }));
    if (kind === 'lifting') await user.selectOptions(within(screen.getByRole('dialog')).getByLabelText('Type d’accessoire'), 'Manilles');
    expect(screen.queryByText(/Manille de jonction · Patte d’oie/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Angle maximal entre les brins/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Description'), 'ESSAI CHARGES');
    await user.type(screen.getByLabelText('CMU (tonnes)'), '6.5');
    const load = () => screen.getByLabelText(/Charge de rupture minimale/);
    const length = () => screen.getByLabelText('Longueur (m)');
    const factor = () => screen.getByLabelText('Coefficient de sécurité');
    const save = () => user.click(screen.getByRole('button', { name: 'Enregistrer le matériel' }));
    expect(load()).toHaveValue(32.5);
    expect(factor()).toHaveValue(5);
    await user.type(length(), '0');
    expect(length()).toBeInvalid();
    await user.clear(length());
    await user.type(length(), '16.25');
    await user.clear(factor());
    expect(factor()).toBeInvalid();
    await user.type(factor(), '0.5');
    expect(factor()).toBeInvalid();
    await user.clear(factor());
    await user.type(factor(), '4.4');
    expect(load()).toHaveValue(28.6);
    await save();
    const item = within((await screen.findByText('ESSAI CHARGES')).closest('article')!);
    expect(item.getByText('MBL estimée')).toBeVisible();
    expect(item.getByText('28,6 tf')).toBeVisible();
    expect(item.getByText('16,25 m')).toBeVisible();
    expect(await material()).toMatchObject({ length_m: 16.25, mbl_factor: 4.4, mbl_tonnes: null });
    await user.click(item.getByRole('button', { name: /^Modifier / }));
    expect(length()).toHaveValue(16.25);
    expect(factor()).toHaveValue(4.4);
    await user.type(load(), '25.2');
    await user.clear(factor());
    await user.type(factor(), '6');
    expect(load()).toHaveValue(25.2);
    await user.click(screen.getByRole('button', { name: 'Calcul automatique' }));
    expect(load()).toHaveValue(39);
    await user.type(load(), '25.2');
    await save();
    expect(await item.findByText('25,2 tf')).toBeVisible();
    expect(await material()).toMatchObject({ length_m: 16.25, mbl_factor: 6, mbl_tonnes: 25.2 });
    await user.click(item.getByRole('button', { name: /^Remplacer / }));
    expect(length()).toHaveValue(null);
    expect(load()).toHaveValue(32.5);
    expect(factor()).toHaveValue(5);
    await user.type(length(), '18');
    await user.click(screen.getByRole('button', { name: 'Remplacer le matériel' }));
    expect(await item.findByText('18 m')).toBeVisible();
    expect(await material()).toMatchObject({ length_m: 18, mbl_factor: 5, mbl_tonnes: null, service_version: 2 });
  });

  it('omet les anciennes données de jonction pendant une modification', async () => {
    const client = createLiftingPreviewClient();
    const rpc = vi.spyOn(client, 'rpc');
    const item = (await fetchLiftingRegister(client, demoVessel.id, 'lifting')).items[1];
    await saveLiftingItem(client, demoVessel.id, 'lifting', Object.assign({}, item, { bridle_mbl_tonnes: 18.5, bridle_mbl_angle_deg: 60 }), item.id);
    const payload = rpc.mock.calls.find(([name]) => name === 'save_lifting_item')?.[1]?.p_item;
    expect(payload).toHaveProperty('service_version', 1);
    expect(payload).not.toHaveProperty('bridle_mbl_tonnes');
    expect(payload).not.toHaveProperty('bridle_mbl_angle_deg');
  });
});

describe('droits de gestion du matériel dans l’interface', () => {
  it('refuse la gestion au capitaine hors affectation, y compris si le registre est lisible', async () => {
    const client = createLiftingPreviewClient({ roles: ['capitaine'] });
    const user = userEvent.setup();
    render(<MemoryRouter><LiftingPage client={client} roles={['capitaine']} /></MemoryRouter>);
    await screen.findByRole('button', { name: 'Modifier 1' });
    await user.click(screen.getByRole('button', { name: secondDemoVessel.name }));
    await screen.findByText('MANILLE DU SECOND NAVIRE');
    expect(screen.queryByRole('button', { name: /^(Transférer|Modifier|Remplacer|Supprimer) 1$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Matrice/ })).not.toBeInTheDocument();
    const item = (await fetchLiftingRegister(client, secondDemoVessel.id, 'lifting')).items[0];
    await expect(replaceLiftingItem(client, item, '2026-12-01')).rejects.toMatchObject({ message: 'Accès refusé.' });
  });

  it('ouvre uniquement la liste des destinations de transfert du capitaine', async () => {
    const client = createLiftingPreviewClient({ roles: ['capitaine'] });
    const rpc = vi.spyOn(client, 'rpc');
    const user = userEvent.setup();
    render(<MemoryRouter><LiftingPage client={client} roles={['capitaine']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Transférer 2' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(rpc).toHaveBeenCalledWith('lifting_transfer_destinations', { p_source_vessel_id: demoVessel.id });
    await user.click(dialog.getByRole('button', { name: secondDemoVessel.name }));
    await user.click(dialog.getByRole('button', { name: 'Transférer' }));
    expect(await screen.findByText(/Matériel 2 transféré/)).toBeVisible();
  });
});
