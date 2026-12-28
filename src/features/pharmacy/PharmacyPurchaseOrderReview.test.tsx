import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PharmacyPurchaseOrderReview } from './PharmacyPurchaseOrderReview';
import type { PharmacyPurchaseOrderLine } from './pharmacyPurchaseOrderLines';

function line(designation: string, fields: Partial<PharmacyPurchaseOrderLine> = {}): PharmacyPurchaseOrderLine {
  return { orderKey: designation, designation, brand: '', strength: '', requiredStrength: '', packaging: '',
    reason: 'Complément', quantity: null, quantityNeedsReview: true, canSkipReview: true, unit: 'boîte', ...fields };
}

function review(lines: PharmacyPurchaseOrderLine[]) {
  const submit = vi.fn();
  render(<PharmacyPurchaseOrderReview vesselName="Test" lines={lines} busy={false} error="" onClose={vi.fn()} onSubmit={submit} />);
  return { user: userEvent.setup(), submit };
}

describe('PharmacyPurchaseOrderReview', () => {
  it('reveals uncounted references on search or request and retains a manually ordered reference', async () => {
    const { user, submit } = review([
      line('Compresse', { uncounted: true, stockQuantity: 'Sans fiche', catalogCode: 'E001' }),
      line('Antiseptique', { quantity: 1 }),
      line('Sérum', { uncounted: true, dueSoon: { date: '2026-11-18', label: '18/11/2026' } }),
    ]);
    expect(screen.getAllByRole('spinbutton')).toHaveLength(2);
    expect(screen.getAllByRole('spinbutton')[0]).toHaveAccessibleName(/Sérum/);
    const checkbox = screen.getByRole('checkbox', { name: 'Afficher les articles non comptés (1)' });
    await user.click(checkbox);
    expect(screen.getByText('Sans fiche')).toBeVisible();
    await user.click(checkbox);
    const search = screen.getByRole('searchbox');
    await user.type(search, 'e001');
    const manual = screen.getByRole('spinbutton', { name: /Compresse/ });
    expect(manual).not.toBeRequired();
    await user.type(manual, '2');
    await user.clear(search);
    expect(manual).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Sur le bon (2)' }));
    await user.click(screen.getByRole('button', { name: 'Émettre le PDF signé' }));
    expect(submit).toHaveBeenCalledWith(new Map([[0, '2']]));
  });

  it('shows pending orders without preselecting them, including uncounted references', async () => {
    const { user, submit } = review([
      line('Solution', { pendingIssuer: 'Capitaine Test', quantity: 2 }),
      line('Bandage', { pendingIssuer: 'Équipe Test', uncounted: true }),
      line('Gants', { quantity: 1 }),
    ]);
    expect(screen.getByText('En Commande · Capitaine Test')).toBeVisible();
    expect(screen.getByText('En Commande · Équipe Test')).toBeVisible();
    expect(screen.getByRole('spinbutton', { name: /Solution/ })).toHaveValue(null);
    expect(screen.getByRole('spinbutton', { name: /Bandage/ })).not.toBeRequired();
    await user.click(screen.getByRole('button', { name: 'Sur le bon (1)' }));
    expect(screen.getByRole('spinbutton')).toHaveAccessibleName(/Gants/);
    await user.click(screen.getByRole('button', { name: 'Émettre le PDF signé' }));
    expect(submit).toHaveBeenCalledWith(new Map([[0, ''], [1, '']]));
  });
});
