import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { convertBreakingLoad } from './liftingModel';
import { createLiftingPreviewClient, demoVessel, secondDemoVessel } from './liftingPreview';
import { fetchLiftingRegister, replaceLiftingItem, saveLiftingItem } from './liftingQueries';

describe('inventaire et données de remorquage', () => {
  it('convertit la seule unité de la charge et refuse les entrées incohérentes', () => {
    expect(convertBreakingLoad(426, 'kN', 'tf')).toBe(426 / 9.80665);
    expect(convertBreakingLoad(1, 'tf', 'kN')).toBe(9.80665);
    for (const load of [null, undefined, -4, 0, NaN, Infinity, Number.MAX_VALUE]) {
      expect(convertBreakingLoad(load, 'tf', 'kN')).toBeNull();
    }
  });

  it.each(['lifting', 'towing'] as const)('conserve la longueur et la CMU précise sans déduire de CRM · %s', async (kind) => {
    const client = createLiftingPreviewClient();
    const user = userEvent.setup();
    const rpc = vi.spyOn(client, 'rpc');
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
    const save = () => user.click(screen.getByRole('button', { name: 'Enregistrer le matériel' }));
    expect(load()).toHaveValue(null);
    expect(screen.queryByLabelText('Coefficient de sécurité')).not.toBeInTheDocument();
    await user.type(length(), '0');
    expect(length()).toBeInvalid();
    await user.clear(length());
    await user.type(length(), '16.25');
    await save();
    const item = within((await screen.findByText('ESSAI CHARGES')).closest('article')!);
    expect(item.getByText('≈ 7 t')).toHaveAttribute('title', 'CMU saisie · 6,5 t. Affichage arrondi.');
    expect(item.getByText('MBL').nextElementSibling).toHaveTextContent('—');
    expect(item.getByText('16,25 m')).toBeVisible();
    expect(await material()).toMatchObject({ length_m: 16.25, swl_tonnes: 6.5, mbl_tonnes: null });
    expect(rpc.mock.calls.find(([name]) => name === 'save_lifting_item')?.[1]?.p_item).not.toHaveProperty('mbl_factor');
    await user.click(item.getByRole('button', { name: /^Modifier / }));
    expect(length()).toHaveValue(16.25);
    expect(screen.queryByLabelText('Coefficient de sécurité')).not.toBeInTheDocument();
    const swl = screen.getByLabelText('CMU (tonnes)');
    expect(swl).toHaveValue(7);
    expect(swl).toHaveAccessibleDescription(/6,5 t. Affichage arrondi/);
    await user.click(swl);
    expect(swl).toHaveValue(6.5);
    await user.tab({ shift: true });
    expect(swl).toHaveValue(7);
    expect(load()).toHaveValue(null);
    await user.type(load(), '25.2');
    expect(swl).toHaveValue(7);
    expect(screen.queryByRole('button', { name: /Recalculer/ })).not.toBeInTheDocument();
    await save();
    expect(await item.findByText('25,2 tf')).toBeVisible();
    expect(await material()).toMatchObject({ length_m: 16.25, swl_tonnes: 6.5, mbl_tonnes: 25.2 });
    await user.click(item.getByRole('button', { name: /^Remplacer / }));
    expect(length()).toHaveValue(null);
    expect(load()).toHaveValue(null);
    expect(screen.queryByLabelText('Coefficient de sécurité')).not.toBeInTheDocument();
    await user.type(length(), '18');
    await user.click(screen.getByRole('button', { name: 'Remplacer le matériel' }));
    expect(await item.findByText('18 m')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('replace_lifting_item', expect.objectContaining({ p_length_m: 18, p_mbl_factor: null }));
    expect(await material()).toMatchObject({ length_m: 18, swl_tonnes: 6.5, mbl_tonnes: null, service_version: 2 });
  });

  it.each(['lifting', 'towing'] as const)('convertit la CRM saisie en kN sans arrondir la donnée enregistrée ni déduire de CMU · %s', async (kind) => {
    const client = createLiftingPreviewClient();
    const user = userEvent.setup();
    const material = async () => (await fetchLiftingRegister(client, demoVessel.id, kind)).items.find(item => item.description === 'ESSAI KN');
    render(<MemoryRouter><LiftingPage client={client} section={kind} roles={['admin']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un matériel' }));
    await user.type(screen.getByLabelText('Description'), 'ESSAI KN');
    const unit = () => screen.getByRole('combobox', { name: 'Unité de la CRM' });
    const load = () => screen.getByLabelText(/Charge de rupture minimale/);
    const swl = () => screen.getByLabelText('CMU (tonnes)');
    const save = () => user.click(screen.getByRole('button', { name: 'Enregistrer le matériel' }));
    expect(unit()).toHaveValue('tf');
    await user.selectOptions(unit(), 'kN');
    await user.type(load(), '0');
    expect(load()).toBeInvalid();
    expect(swl()).toHaveValue(null);
    await user.clear(load());
    await user.type(load(), '426');
    expect(load()).toHaveAccessibleName(/kN/);
    expect(swl()).toHaveValue(null);
    expect(load()).toHaveAccessibleDescription(/43,439911 tf/);
    await user.selectOptions(unit(), 'tf');
    expect(load()).toHaveValue(43.439911);
    await user.selectOptions(unit(), 'kN');
    expect(load()).toHaveValue(426);
    expect(swl()).toHaveValue(null);
    await save();
    const article = within((await screen.findByText('ESSAI KN')).closest('article')!);
    expect(article.getByText('CMU').nextElementSibling).toHaveTextContent('—');
    expect(article.getByText('43,439911 tf')).toBeVisible();
    expect(await material()).toMatchObject({ swl_tonnes: null, mbl_tonnes: 426 / 9.80665 });

    await user.click(article.getByRole('button', { name: /^Modifier / }));
    expect(swl()).toHaveValue(null);
    await user.selectOptions(unit(), 'kN');
    expect(load()).toHaveValue(426);
    await user.type(swl(), '2');
    expect(load()).toHaveValue(426);
    expect(screen.queryByRole('button', { name: /Recalculer/ })).not.toBeInTheDocument();
    await user.clear(swl());
    await user.tab();
    expect(swl()).toHaveValue(null);
    await save();
    expect(await material()).toMatchObject({ swl_tonnes: null, mbl_tonnes: 426 / 9.80665 });

    await user.click(article.getByRole('button', { name: /^Remplacer / }));
    expect(swl()).toHaveAttribute('readonly');
    expect(swl()).toHaveValue(null);
    await user.selectOptions(unit(), 'kN');
    await user.type(load(), '98.0665');
    expect(swl()).toHaveValue(null);
    await user.click(screen.getByRole('button', { name: 'Remplacer le matériel' }));
    expect(await article.findByText('10 tf')).toBeVisible();
    expect(await material()).toMatchObject({ swl_tonnes: null, mbl_tonnes: 98.0665 / 9.80665, service_version: 2 });
  });

  it('conserve une petite CMU et laisse la CRM vide quelle que soit son unité', async () => {
    const client = createLiftingPreviewClient();
    const user = userEvent.setup();
    render(<MemoryRouter><LiftingPage client={client} section="lifting" roles={['admin']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un matériel' }));
    await user.type(screen.getByLabelText('Description'), 'PETITE CMU');
    const swl = screen.getByLabelText('CMU (tonnes)');
    await user.type(swl, '0.29');
    await user.tab({ shift: true });
    expect(swl).toHaveValue(null);
    expect(swl).toHaveAttribute('placeholder', '< 1 t');
    expect(swl).toHaveAttribute('title', 'CMU saisie · 0,29 t. Affichage arrondi.');
    const load = screen.getByLabelText(/Charge de rupture minimale/);
    expect(load).toHaveValue(null);
    await user.click(swl);
    expect(swl).toHaveValue(0.29);
    await user.selectOptions(screen.getByLabelText('Unité de la CRM'), 'kN');
    expect(load).toHaveValue(null);
    await user.click(screen.getByRole('button', { name: 'Enregistrer le matériel' }));
    await screen.findByText('PETITE CMU');
    const register = await fetchLiftingRegister(client, demoVessel.id, 'lifting');
    expect(register.items.find(item => item.description === 'PETITE CMU')).toMatchObject({ swl_tonnes: 0.29, mbl_tonnes: null });
  });

  it('omet les anciens coefficients et les données de jonction pendant une modification', async () => {
    const client = createLiftingPreviewClient();
    const rpc = vi.spyOn(client, 'rpc');
    const item = (await fetchLiftingRegister(client, demoVessel.id, 'lifting')).items[1];
    await saveLiftingItem(client, demoVessel.id, 'lifting', Object.assign({}, item, { mbl_factor: 7, bridle_mbl_tonnes: 18.5, bridle_mbl_angle_deg: 60 }), item.id);
    const payload = rpc.mock.calls.find(([name]) => name === 'save_lifting_item')?.[1]?.p_item;
    expect(payload).toHaveProperty('service_version', 1);
    expect(payload).not.toHaveProperty('mbl_factor');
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
