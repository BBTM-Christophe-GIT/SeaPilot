import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { createLiftingPreviewClient, demoVessel } from './liftingPreview';
import { fetchInspectionEntries, fetchLiftingInspectionCategories, fetchLiftingPaperInventory, fetchLiftingRegister } from './liftingQueries';

it('adds a bilingual matrix category and assigns its controls when registering equipment', async () => {
  const user = userEvent.setup();
  const client = createLiftingPreviewClient();
  render(<MemoryRouter><LiftingPage client={client} roles={['admin']} /></MemoryRouter>);

  await screen.findByText('ÉLINGUE TEXTILE RONDE — 3 M');
  const ribbon = within(screen.getByRole('navigation', { name: 'Commandes du registre de levage' }));
  await user.click(ribbon.getByRole('button', { name: 'Matrice d’inspection' }));
  const matrix = within(screen.getByRole('dialog', { name: 'Matrice d’inspection' }));
  await user.click(await matrix.findByRole('button', { name: 'Ajouter une catégorie' }));
  await user.type(matrix.getByLabelText('Nom de la catégorie en français'), 'Catégorie de recette');
  await user.type(matrix.getByLabelText('Nom de la catégorie en anglais'), 'Test category');
  await user.type(matrix.getByLabelText('Libellé français du point V1'), 'Point de recette');
  expect(matrix.getByRole('button', { name: 'Enregistrer la catégorie' })).toBeDisabled();
  await user.type(matrix.getByLabelText('Libellé anglais du point V1'), 'Test point');
  await user.click(matrix.getByRole('button', { name: 'Enregistrer la catégorie' }));
  await matrix.findByText('Catégorie enregistrée.');
  expect(matrix.getByLabelText('Catégorie')).toHaveDisplayValue('Catégorie de recette');
  const [category] = await fetchLiftingInspectionCategories(client, demoVessel.company_id);
  const points = [{ code: 'V1', fr: 'Point de recette', en: 'Test point' }];
  expect(category).toMatchObject({ name_fr: 'Catégorie de recette', name_en: 'Test category', control_points: points });
  await user.click(matrix.getByText('Fermer', { selector: 'button' }));

  await user.click(ribbon.getByRole('button', { name: 'Ajouter un matériel' }));
  const form = within(screen.getByRole('dialog', { name: 'Fiche matériel' }));
  await user.selectOptions(form.getByLabelText('Type d’accessoire'), category.accessory_code);
  expect(form.getByText('Points de contrôle attribués · V1')).toBeInTheDocument();
  expect(form.queryByLabelText('Libellé français du point V1')).not.toBeInTheDocument();
  await user.type(form.getByLabelText('Description'), 'MATÉRIEL DE RECETTE');
  await user.click(form.getByRole('button', { name: 'Enregistrer le matériel' }));
  await screen.findByText('MATÉRIEL DE RECETTE');

  const paper = await fetchLiftingPaperInventory(client, demoVessel.id, 'lifting');
  expect(paper.items.find((item) => item.description === 'MATÉRIEL DE RECETTE')).toMatchObject({ control_points: points });
  await user.click(ribbon.getByRole('button', { name: 'Nouveau contrôle annuel' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Démarrer le contrôle' }));
  const result = await screen.findByRole('combobox', { name: 'V1 · Point de recette' });
  expect(result).toHaveValue('pending');
  const { inspections } = await fetchLiftingRegister(client, demoVessel.id, 'lifting');
  const entries = await fetchInspectionEntries(client, inspections[0].id);
  expect(entries.find((entry) => entry.item_snapshot.description === 'MATÉRIEL DE RECETTE')).toMatchObject({
    condition: 'pending',
    checks: { V1: 'pending', EG: 'na', ID: 'na' },
    item_snapshot: { accessory_code: category.accessory_code, material_type: category.name_fr, control_points: points },
  });
});
