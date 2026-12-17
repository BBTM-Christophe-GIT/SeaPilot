import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import type { FleetCertificateFinding } from './fleetCertificateFindings';
import { indexFleetCertificateCategories } from './fleetCertificateCategories';
import {
  buildFleetCertificateLibraryTree,
  FleetCertificateLibraryTree,
} from './FleetCertificateLibraryTree';

const certificate = {
  id: 42,
  vesselId: 7,
  vesselName: 'SUROIT',
  categoryKey: '07-1-radeaux-hru',
  categoryLabel: '07.1 - Radeaux / HRU',
  documentTitle: 'Radeau de survie bâbord',
  expiresOn: '2027-08-19',
} as FleetCertificateRecord;

const prescription = {
  id: 8, findingType: 'prescription', title: 'Remplacer la sangle', status: 'assigned', treatmentDueOn: '2027-07-14',
} as FleetCertificateFinding;
const observation = { ...prescription, id: 9, findingType: 'observation', title: 'Vérifier le support' } as const;

describe('fleet certificate library tree', () => {
  it('shows a renamed archived category and its parent from the document’s own vessel catalog', () => {
    const fluvial = {
      ...certificate, companyId: 1, vesselType: 'fluvial' as const,
      categoryKey: 'controle', categoryLabel: 'Ancien libellé',
    };
    const categoryIndex = indexFleetCertificateCategories([
      { id: 1, companyId: 1, vesselType: 'maritime', key: 'controle', label: 'Contrôle maritime', isActive: true },
      { id: 2, companyId: 1, vesselType: 'fluvial', key: 'controle', label: 'Contrôle fluvial', parentKey: 'navigation', isActive: false },
      { id: 3, companyId: 1, vesselType: 'fluvial', key: 'navigation', label: 'Navigation fluviale', isActive: false },
    ]);
    const tree = buildFleetCertificateLibraryTree([fluvial], new Map(), categoryIndex);

    expect(tree[0].categories[0]).toMatchObject({
      label: 'Navigation fluviale',
      subcategories: [{ label: 'Contrôle fluvial', certificates: [fluvial] }],
    });
  });

  it('garde le parent des documents filtrés sans créer de lignes pour les catégories vides du catalogue', () => {
    const scoped = { name: 'SUROIT', vesselId: 7 };
    const catalog = indexFleetCertificateCategories([
      { id: 1, companyId: 1, vesselType: 'maritime', key: '07-lsa', label: 'LSA', isActive: true },
      { id: 2, companyId: 1, vesselType: 'maritime', key: '07-1-radeaux-hru', label: 'Radeaux', parentKey: '07-lsa', isActive: true },
      { id: 3, companyId: 1, vesselType: 'maritime', key: '07-3-combinaison-survie', label: 'Combinaisons', parentKey: '07-lsa', isActive: true },
      { id: 4, companyId: 1, vesselType: 'maritime', key: '06-incendie', label: 'Incendie', isActive: true },
    ]);
    const visible = { ...certificate, companyId: 1 };
    const legacy = { ...visible, id: 43, vesselId: null, vesselName: 'Suroît' };
    const tree = buildFleetCertificateLibraryTree([visible, legacy], new Map(), catalog, scoped);

    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ name: 'SUROIT', vesselId: 7, documentCount: 2 });
    expect(tree[0].categories).toEqual([
      expect.objectContaining({ label: 'LSA', certificates: [], subcategories: [
        expect.objectContaining({ label: 'Radeaux', certificates: [visible, legacy] }),
      ] }),
    ]);
    expect(buildFleetCertificateLibraryTree([], new Map(), catalog, scoped)).toEqual([]);
  });

  it('part de l’arbre intégralement replié et déplie manuellement chaque niveau', async () => {
    const user = userEvent.setup();
    render(<FleetCertificateLibraryTree
      certificates={[certificate]}
      compact
      findingCountByCertificate={new Map([[42, 1]])}
      findingsByCertificate={new Map([[42, [prescription]]])}
      formatDate={(value) => value}
      onAddFinding={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onDownload={vi.fn()}
      onOpenFinding={vi.fn()}
      onRenew={vi.fn()}
      onSchedule={vi.fn()}
      onSelect={vi.fn()}
      revealMatches={false}
    />);

    const vessel = screen.getByRole('treeitem', { name: 'Navire SUROIT' });
    expect(vessel).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('treeitem', { name: 'Catégorie 07 - LSA' })).not.toBeInTheDocument();
    await user.click(within(vessel).getByRole('button', { name: /SUROIT/ }));
    const category = within(vessel).getByRole('treeitem', { name: 'Catégorie 07 - LSA' });
    expect(category).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(category).getByRole('button', { name: /07 - LSA/ }));
    const child = within(category).getByRole('treeitem', { name: 'Sous-catégorie 07.1 - Radeaux / HRU' });
    expect(child).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(child).getByRole('button', { name: /07\.1 - Radeaux/ }));
    const document = within(child).getByRole('treeitem', { name: 'Document Radeau de survie bâbord' });
    const preview = within(document).getByRole('button', { name: 'Prévisualiser Radeau de survie bâbord' });
    const download = within(document).getByRole('button', { name: 'Télécharger Radeau de survie bâbord' });
    expect(preview).toHaveAttribute('aria-expanded', 'false');
    expect(within(document).getAllByRole('button')).toEqual([preview, download]);
    expect(within(document).queryByRole('region', { name: /Prescriptions de/ })).not.toBeInTheDocument();
  });

  it('places an LSA subcategory beneath its parent category', () => {
    const tree = buildFleetCertificateLibraryTree([certificate], new Map([[42, 2]]));

    expect(tree).toHaveLength(1);
    expect(tree[0].categories).toHaveLength(1);
    expect(tree[0].categories[0]).toMatchObject({
      categoryKey: '07-lsa',
      label: '07 - LSA',
      certificates: [],
      actionCount: 2,
    });
    expect(tree[0].categories[0].subcategories[0]).toMatchObject({
      categoryKey: '07-1-radeaux-hru',
      label: '07.1 - Radeaux / HRU',
      certificates: [expect.objectContaining({ id: 42 })],
      actionCount: 2,
    });
  });

  it('déplie les écarts depuis le document en prévisualisant celui-ci sans basculer depuis les autres commandes', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onDownload = vi.fn();
    const onToggleSelection = vi.fn();
    const onOpenFinding = vi.fn();
    const onSchedule = vi.fn();
    const onDelete = vi.fn();
    const onRenew = vi.fn();
    const onAddFinding = vi.fn();
    const onEdit = vi.fn();
    const downloadable = { ...certificate, status: 'valid' as const, expiresOn: '2099-08-19', storageBucket: 'documents', storagePath: 'fleet/certificate.pdf' };
    const other = { ...certificate, id: 43, documentTitle: 'Radeau de survie tribord' };
    render(<FleetCertificateLibraryTree
      canManage
      certificates={[downloadable, other]}
      compact
      findingCountByCertificate={new Map([[42, 2]])}
      findingsByCertificate={new Map([[42, [prescription, observation]]])}
      formatDate={(value) => value}
      onAddFinding={onAddFinding}
      onEdit={onEdit}
      onDelete={onDelete}
      onDownload={onDownload}
      onOpenFinding={onOpenFinding}
      onRenew={onRenew}
      onSchedule={onSchedule}
      onSelect={onSelect}
      onToggleSelection={onToggleSelection}
      revealMatches
    />);

    const row = screen.getByRole('button', { name: 'Prévisualiser Radeau de survie bâbord' });
    const unrelatedRow = screen.getByRole('button', { name: 'Prévisualiser Radeau de survie tribord' });
    const groupName = 'Prescriptions de Radeau de survie bâbord';
    const groupId = row.getAttribute('aria-controls');
    expect(groupId).toBeTruthy();
    expect(document.getElementById(groupId!)).toHaveAttribute('hidden');
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(unrelatedRow).not.toHaveAttribute('aria-expanded');
    expect(row).toHaveAccessibleDescription('Valide 2099-08-19');
    expect(row.querySelector('svg.lucide-file-text')).not.toBeInTheDocument();

    const checkbox = screen.getByRole('checkbox', { name: 'Sélectionner Radeau de survie bâbord' });
    const header = row.parentElement!;
    const actions = [
      ['Programmer une visite pour', onSchedule], ['Supprimer', onDelete], ['Renouveler', onRenew],
      ['Modifier', onEdit], ['Déclarer un écart pour', onAddFinding], ['Télécharger', onDownload],
    ] as const;
    const download = within(header).getByRole('button', { name: 'Télécharger Radeau de survie bâbord' });
    expect([...header.children]).toEqual([checkbox.parentElement, row, download.parentElement]);
    expect(screen.getByRole('checkbox', { name: 'Sélectionner Radeau de survie tribord' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Télécharger Radeau de survie tribord' })).toBeDisabled();

    await user.click(checkbox);
    expect(onToggleSelection).toHaveBeenCalledWith(downloadable.id);
    for (const [label, action] of actions) {
      await user.click(within(header).getByRole('button', { name: `${label} Radeau de survie bâbord` }));
      expect(action).toHaveBeenCalledWith(downloadable);
    }
    expect(onSelect).not.toHaveBeenCalled();
    expect(row).toHaveAttribute('aria-expanded', 'false');

    row.focus();
    await user.keyboard('{Enter}');
    const group = screen.getByRole('region', { name: groupName });
    expect(group).toHaveAttribute('id', groupId);
    expect(group.parentElement).toBe(header.parentElement);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(onSelect).toHaveBeenNthCalledWith(1, downloadable);
    expect(within(group).getByRole('button', { name: /Vérifier le support/ })).toBeVisible();
    await user.click(within(group).getByRole('button', { name: /Remplacer la sangle/ }));
    expect(onOpenFinding).toHaveBeenCalledWith(downloadable, prescription.id);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(row).toHaveAttribute('aria-expanded', 'true');

    await user.click(row);
    expect(onSelect).toHaveBeenNthCalledWith(2, downloadable);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: groupName })).not.toBeInTheDocument();
    expect(document.getElementById(groupId!)).toHaveAttribute('hidden');
  });

  it('garde le rendu des écarts dans le mode historique', () => {
    const onSelect = vi.fn();
    render(<FleetCertificateLibraryTree
      certificates={[certificate]}
      findingCountByCertificate={new Map([[42, 1]])}
      findingsByCertificate={new Map([[42, [prescription]]])}
      formatDate={(value) => value}
      onDownload={vi.fn()}
      onOpenFinding={vi.fn()}
      onSelect={onSelect}
      revealMatches
    />);
    const group = screen.getByRole('region', { name: 'Prescriptions de Radeau de survie bâbord' });
    expect(within(group).getByRole('button', { name: /Remplacer la sangle/ })).toBeVisible();
    const row = screen.getByRole('button', { name: 'Prévisualiser Radeau de survie bâbord' });
    expect(row).not.toHaveAttribute('aria-expanded');
    expect(row.querySelector('svg.lucide-file-text')).toBeInTheDocument();
    expect(group.parentElement).toBe(row.parentElement?.parentElement);
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith(certificate);
    expect(group).toBeVisible();
  });

  it('renders the subcategory and its document inside the parent category', () => {
    const onSelectCategory = vi.fn();
    render(<FleetCertificateLibraryTree
      certificates={[certificate]}
      findingCountByCertificate={new Map()}
      formatDate={(value) => value}
      onDownload={vi.fn()}
      onSelect={vi.fn()}
      onSelectCategory={onSelectCategory}
      revealMatches
    />);

    const parent = screen.getByRole('treeitem', { name: 'Catégorie 07 - LSA' });
    const subcategory = within(parent).getByRole('treeitem', { name: 'Sous-catégorie 07.1 - Radeaux / HRU' });
    expect(within(subcategory).getByRole('treeitem', { name: 'Document Radeau de survie bâbord' })).toBeInTheDocument();

    fireEvent.click(within(parent).getByRole('button', { name: /07 - LSA/ }));
    expect(onSelectCategory).toHaveBeenCalledWith('SUROIT', '07-lsa', '07 - LSA');
  });
});
