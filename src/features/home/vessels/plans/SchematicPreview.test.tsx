import { fireEvent, render, screen } from '@testing-library/react';
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createEquipmentSchematic } from './equipmentSchematic';
import { SchematicPreview, schematicOptions } from './SchematicPreview';

describe('schémas des équipements documentés', () => {
  it.each(schematicOptions)('construit une géométrie finie pour $value', ({ value }) => {
    const model = createEquipmentSchematic(value);
    const size = new Box3().setFromObject(model).getSize(new Vector3());
    expect(size.toArray().every(n => Number.isFinite(n) && n > 0)).toBe(true);
    expect(model.children.length).toBeGreaterThan(1);
  });

  it('tourne la vue sans WebGL et remplace le précédent schéma', () => {
    const { rerender } = render(<SchematicPreview type="gearbox" name="Réducteur" />);
    const view = screen.getByRole('img', { name: /Réducteur/ });
    const first = view.innerHTML;
    expect(view.querySelector('path')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /droite/ }));
    expect(view.innerHTML).not.toBe(first);
    rerender(<SchematicPreview type="pump" name="Pompe" />);
    expect(view.querySelectorAll('svg')).toHaveLength(1);
    expect(view.innerHTML).not.toContain('NaN');
  });
});
