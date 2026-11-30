import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { createLiftingPreviewClient, demoVessel } from './liftingPreview';
import { fetchInspectionEntries, fetchLiftingCategoryControls, fetchLiftingRegister } from './liftingQueries';

it('defines a missing category checklist from the new equipment form and captures it in the next inspection', async () => {
  const user = userEvent.setup();
  const client = createLiftingPreviewClient();
  render(<MemoryRouter><LiftingPage client={client} roles={['admin']} /></MemoryRouter>);

  await screen.findByText('ÉLINGUE TEXTILE RONDE — 3 M');
  await user.click(screen.getByRole('button', { name: 'Ajouter un matériel' }));
  const form = within(screen.getByRole('dialog', { name: 'Fiche matériel' }));
  await user.selectOptions(form.getByLabelText('Type d’accessoire'), 'Grappins');
  await user.type(form.getByLabelText('Description'), 'GRAPPIN DE RECETTE');
  await user.click(await form.findByRole('button', { name: 'Ajouter un point de contrôle' }));
  expect(form.getByLabelText('Libellé français du point EG')).toHaveFocus();
  await user.selectOptions(form.getByLabelText('Code du point EG'), 'V1');
  await user.type(form.getByLabelText('Libellé français du point V1'), 'Point de recette');
  await user.type(form.getByLabelText('Anglais facultatif du point V1'), 'Test point');
  await user.click(form.getByRole('button', { name: 'Enregistrer les points de la catégorie' }));

  const points = [{ code: 'V1', fr: 'Point de recette', en: 'Test point' }];
  expect(await form.findByText('Point de recette')).toBeInTheDocument();
  expect(await fetchLiftingCategoryControls(client, demoVessel.company_id)).toMatchObject([
    { accessory_code: 'GP', control_points: points },
  ]);
  await user.click(form.getByRole('button', { name: 'Enregistrer le matériel' }));
  await screen.findByText('GRAPPIN DE RECETTE');

  await user.click(screen.getByRole('button', { name: 'Nouveau contrôle annuel' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Démarrer le contrôle' }));
  const result = await screen.findByRole('combobox', { name: 'V1 · Point de recette' });
  expect(result).toHaveValue('pending');
  const { inspections } = await fetchLiftingRegister(client, demoVessel.id, 'lifting');
  const entries = await fetchInspectionEntries(client, inspections[0].id);
  expect(entries.find((entry) => entry.item_snapshot.description === 'GRAPPIN DE RECETTE')).toMatchObject({
    condition: 'pending',
    checks: { V1: 'pending', EG: 'na', ID: 'na' },
    item_snapshot: { control_points: points },
  });
});
