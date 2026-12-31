import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PlanCategoryField } from './PlanCategoryField';

it('propose les familles de plans sans document et garde les catégories libres sans doublon', async () => {
  const change = vi.fn();
  const user = userEvent.setup();
  render(<PlanCategoryField label="Catégorie" initial="" categories={['Stabilité', 'Patrimoine', 'Patrimoine']}
    busy={false} onChange={change} />);
  const field = screen.getByLabelText('Catégorie');
  expect(within(field).getAllByRole('option', { name: 'Stabilité' })).toHaveLength(1);
  expect(within(field).getAllByRole('option', { name: 'Patrimoine' })).toHaveLength(1);
  await user.selectOptions(field, 'Coque et structure');
  expect(change).toHaveBeenLastCalledWith('Coque et structure');
  await user.selectOptions(field, '');
  expect(change).toHaveBeenLastCalledWith('');
  const input = screen.getByLabelText('Nom de la catégorie');
  await user.type(input, ' Plans  spéciaux ');
  expect(change).toHaveBeenLastCalledWith('Plans spéciaux');
  await user.clear(input);
  await user.type(input, 'stabilité');
  expect(change).toHaveBeenLastCalledWith('Stabilité');
});
