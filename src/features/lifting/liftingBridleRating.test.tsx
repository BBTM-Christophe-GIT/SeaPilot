import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { createLiftingPreviewClient, demoVessel } from './liftingPreview';
import { fetchLiftingRegister, saveLiftingInspectionCategory } from './liftingQueries';

const load = () => screen.getByLabelText('Charge de rupture à deux brins (tf)');
const angle = () => screen.getByLabelText('Angle maximal entre les brins (°)');
const save = () => screen.getByRole('button', { name: 'Enregistrer le matériel' });

describe('manufacturer rating for a bridle junction shackle', () => {
  it('creates, edits and clears the resultant and angle independently from axial MBL and SWL', async () => {
    const user = userEvent.setup();
    const client = createLiftingPreviewClient();
    const item = async () => (await fetchLiftingRegister(client, demoVessel.id, 'lifting')).items.find(row => row.description === 'MANILLE DE JONCTION')!;
    render(<MemoryRouter><LiftingPage client={client} roles={['admin']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un matériel' }));
    expect(screen.queryByLabelText(/Charge de rupture à deux brins/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Type d’accessoire' }), 'Manilles');
    await user.type(screen.getByLabelText('Description'), 'MANILLE DE JONCTION');
    await user.type(screen.getByLabelText('CMU (tonnes)'), '6.5');
    await user.type(screen.getByLabelText(/Charge de rupture minimale/), '32');
    expect(load()).toBeVisible();
    expect(angle()).toBeDisabled();
    await user.type(load(), '0');
    expect(load()).toBeInvalid();
    await user.clear(load());
    await user.type(load(), '18.5');
    await user.tab();
    expect(angle()).toHaveFocus();
    for (const invalid of ['0', '180']) {
      await user.type(angle(), invalid);
      expect(angle()).toBeInvalid();
      await user.clear(angle());
    }
    await user.type(angle(), '60.5');
    await user.click(save());
    expect(await screen.findByText('18,5 tf')).toBeInTheDocument();
    expect(screen.getByText('≤ 60,5°')).toBeInTheDocument();
    const current = await item();
    expect(current).toMatchObject({ swl_tonnes: 6.5, mbl_tonnes: 32, bridle_mbl_tonnes: 18.5, bridle_mbl_angle_deg: 60.5 });
    await user.click(screen.getByRole('button', { name: `Modifier ${current.reference}` }));
    expect(load()).toHaveValue(18.5);
    expect(angle()).toHaveValue(60.5);
    await user.clear(load());
    expect(angle()).toBeDisabled();
    await user.type(load(), '16');
    expect(angle()).toHaveValue(60.5);
    await user.clear(load());
    await user.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await item()).toMatchObject({ swl_tonnes: 6.5, mbl_tonnes: 32, bridle_mbl_tonnes: null, bridle_mbl_angle_deg: null });
  });

  it('uses only the new physical shackle rating on replacement, including an optional angle limit', async () => {
    const client = createLiftingPreviewClient({ roles: ['armement'] });
    const user = userEvent.setup();
    const item = async () => (await fetchLiftingRegister(client, demoVessel.id, 'lifting')).items.find(row => row.reference === '2');
    render(<MemoryRouter><LiftingPage client={client} roles={['armement']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Modifier 2' }));
    await user.type(load(), '19');
    await user.type(angle(), '75');
    await user.click(save());
    await screen.findByText('19 tf');
    await user.click(screen.getByRole('button', { name: 'Remplacer 2' }));
    expect(load()).toHaveValue(null);
    expect(angle()).toHaveValue(null);
    await user.type(load(), '14');
    await user.click(screen.getByRole('button', { name: 'Remplacer le matériel' }));
    await screen.findByText('14 tf');
    expect(await item()).toMatchObject({ service_version: 2, bridle_mbl_tonnes: 14, bridle_mbl_angle_deg: null });
    await user.click(screen.getByRole('button', { name: 'Remplacer 2' }));
    await user.type(load(), '15');
    await user.type(angle(), '50');
    await user.click(screen.getByRole('button', { name: 'Remplacer le matériel' }));
    await screen.findByText('15 tf');
    expect(await item()).toMatchObject({ service_version: 3, bridle_mbl_tonnes: 15, bridle_mbl_angle_deg: 50 });
  });

  it('offers the fields in custom accessory categories and clears them for a towing line', async () => {
    const client = createLiftingPreviewClient();
    const user = userEvent.setup();
    const custom = await saveLiftingInspectionCategory(client, {
      name_fr: 'Manilles spéciales', name_en: 'Special shackles',
      control_points: [{ code: 'EG', fr: 'État', en: 'Condition' }],
    });
    render(<MemoryRouter><LiftingPage client={client} roles={['admin']} /></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un matériel' }));
    const category = screen.getByRole('combobox', { name: 'Type d’accessoire' });
    await user.selectOptions(category, custom.accessory_code);
    await user.click(screen.getByText('Manille de jonction · Patte d’oie'));
    await user.type(load(), '15');
    await user.selectOptions(category, 'Remorque');
    expect(screen.queryByLabelText(/Charge de rupture à deux brins/)).not.toBeInTheDocument();
    await user.selectOptions(category, 'Manilles');
    expect(load()).toHaveValue(null);
  });
});
