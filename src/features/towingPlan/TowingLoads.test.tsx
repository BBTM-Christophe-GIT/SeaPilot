import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { TowingMarkerDialog } from './TowingMarkerDialog';
import { TowingJunctionDialog } from './TowingJunctionDialog';
import { equipmentSnapshot, marker, markerBreaking, markerCapacity, newTowingPlan, readTowingPlan, type Marker } from './towingPlanModel';
import type { TowingPlanItem } from './towingPlanQueries';
import { breakingComparison, componentLoad, swlTonnes } from './towingLoads';
import { TowingStrengthPanel } from './TowingStrengthPanel';
import { planBreaking, trainStrength } from './towingStrength';
import { junctionConnector } from './towingJunction';

function material(id: number, patch: Partial<TowingPlanItem> = {}): TowingPlanItem {
  return { id, company_id: 1, vessel_id: 2, kind: 'towing', reference: 'R' + id, description: 'Remorque ' + id, active: true,
    material_type: 'Remorque', towing_type: 'textile_line', swl_tonnes: 2.5, mbl_tonnes: null, length_m: 12.5,
    serial_number: '', service_version: 1, assignment_version: 1, location: '', notes: '', source_label: '',
    updated_at: '', latestEntry: null, certificates: [], ...patch };
}
const winch = marker('winch');
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const field = (name: string) => screen.getByLabelText(name);
const change = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const rope = material(2, { kind: 'lifting', material_type: 'Élingue', accessory_code: 'SL', mbl_factor: 7 });

function edit(inventory: TowingPlanItem[], row = marker('line')) {
  const save = vi.fn<(rows: Marker[]) => void>();
  const view = render(<TowingMarkerDialog rows={[row, winch]} offset={0} index={0} adding={false}
    vessel="SUROIT" taken={[]} inventory={inventory} settings={{}} onSave={save} onClose={vi.fn()}/>);
  return { ...view, apply: () => {
    fireEvent.click(button('Appliquer'));
    return save.mock.calls[0][0][0];
  } };
}

it('déplie les catégories et conserve les corrections du plan sans altérer la fiche du registre', async () => {
  const user = userEvent.setup();
  const { apply, unmount } = edit([material(1), rope]);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(button(/Élingues/)).toHaveAttribute('aria-expanded', 'false');
  await user.click(button(/Élingues/));
  await user.click(button(/^R2/));
  expect(field('CRM / MBL')).toHaveValue('');
  expect(screen.queryByLabelText('Coefficient de sécurité')).not.toBeInTheDocument();
  expect(field('Longueur (m)')).toHaveValue('12,5');
  change('CMU / SWL', '4,5');
  expect(field('CRM / MBL')).toHaveValue('');
  change('CRM / MBL', '29,41995 kN');
  change('Longueur (m)', '10,5');
  const row = apply();
  expect(markerCapacity(row)).toBe('≈ 5 t');
  expect(row.lengthM).toBe(10.5);
  expect(row.items[0]).toMatchObject({ swl: '2,5 t', lengthM: 12.5, mbl: '' });
  expect(row.items[0]).not.toHaveProperty('factor');
  const plan = { ...newTowingPlan('SUROIT'), markers: [row, winch] };
  const saved = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
  expect(trainStrength(saved.markers).tonnes).toBeCloseTo(3);
  unmount();
  edit([material(1), rope], saved.markers[0]);
  expect(field('CRM / MBL')).toHaveValue('3 tf');
  expect(field('Longueur (m)')).toHaveValue('10,5');
  expect(screen.queryByRole('button', { name: /Recalculer/ })).not.toBeInTheDocument();
  await user.click(button(/Valeurs du registre/));
  expect(field('CRM / MBL')).toHaveValue('');
  expect(field('CMU / SWL')).toHaveValue('≈ 3 t');
  fireEvent.focus(field('CMU / SWL'));
  expect(field('CMU / SWL')).toHaveValue('2,5 t');
});

it('conserve la CRM lors d’une correction de CMU et réinitialise la longueur après retrait', () => {
  const { apply } = edit([material(1, { mbl_tonnes: 8.5 })]);
  fireEvent.click(button(/^R1/));
  expect(field('CRM / MBL')).toHaveValue('8,5 tf');
  change('CMU / SWL', '1,5');
  expect(field('CRM / MBL')).toHaveValue('8,5 tf');
  fireEvent.click(button('Retirer le n° R1'));
  expect(field('Longueur (m)')).toHaveValue('');
  fireEvent.click(button(/^R1/));
  expect(field('CMU / SWL')).toHaveValue('≈ 3 t');
  expect(markerBreaking(apply())).toBe('8,5 tf');
});

it('distingue la correction de chaque pièce et retient la moins résistante', () => {
  const { apply } = edit([material(1, { mbl_tonnes: 12.5 }), material(2)]);
  fireEvent.click(button(/^R1/));
  fireEvent.click(button(/^R2/));
  change('CRM / MBL · N° R2', '6,25');
  const row = apply();
  expect(markerBreaking(row)).toBe('12,5 tf / 6,25 tf');
  expect(trainStrength([row])).toEqual({ tonnes: 6.25, weakest: 'Cordage · R2' });
});

it('demande un motif propre à chaque hausse et le conserve dans le plan sans modifier le registre', () => {
  const inventory = [material(1, { mbl_tonnes: 10 }), material(2, { mbl_tonnes: 8 })];
  const original = structuredClone(inventory);
  const { apply, unmount } = edit(inventory);
  fireEvent.click(button(/^R1/));
  fireEvent.click(button(/^R2/));
  change('CRM / MBL · N° R1', '98,0665 kN');
  change('CRM / MBL · N° R2', '7');
  expect(screen.queryByLabelText(/Justification de la hausse/)).toBeNull();
  expect(button('Appliquer')).toBeEnabled();
  change('CRM / MBL · N° R1', '11');
  change('CRM / MBL · N° R2', '98,0665 kN');
  expect(screen.getByText('R1 · CRM du registre 10 tf · CRM retenue 11 tf')).toBeVisible();
  expect(button('Appliquer')).toBeDisabled();
  change('Justification de la hausse · R1', 'Certificat A');
  change('Justification de la hausse · R2', '   ');
  expect(button('Appliquer')).toBeDisabled();
  change('Justification de la hausse · R2', 'Certificat B');
  expect(button('Appliquer')).toBeEnabled();
  change('CRM / MBL · N° R1', '12');
  expect(field('Justification de la hausse · R1')).toHaveValue('');
  expect(field('Justification de la hausse · R2')).toHaveValue('Certificat B');
  expect(button('Appliquer')).toBeDisabled();
  change('Justification de la hausse · R1', 'Certificat C');
  const row = apply();
  unmount();
  const plan = { ...newTowingPlan('SUROIT'), markers: [row, winch] };
  const saved = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
  expect(saved.markers[0].items[0]).toMatchObject({ mbl: '10 tf', adjustment: { breaking: '12 tf', breakingReason: 'Certificat C' } });
  expect(saved.markers[0].items[1]).toMatchObject({ mbl: '8 tf', adjustment: { breaking: '98,0665 kN', breakingReason: 'Certificat B' } });
  expect(trainStrength(saved.markers).tonnes).toBeCloseTo(10);
  expect(inventory).toEqual(original);
  render(<TowingStrengthPanel disabled plan={saved} change={vi.fn()}/>);
  expect(screen.getByText('CRM du registre 10 tf · CRM retenue 12 tf')).toBeVisible();
  expect(screen.getByText('Justification de la hausse · Certificat B')).toBeVisible();
});

it('relit les hausses anciennes sans inventer de motif et permet de rétablir les valeurs du registre', () => {
  const item = material(3, { mbl_tonnes: 10 });
  const old = { ...marker('line'), items: [{ ...equipmentSnapshot(item), adjustment: { breaking: '12 tf' } }] };
  const plan = { ...newTowingPlan('SUROIT'), markers: [old, winch] };
  const saved = readTowingPlan(JSON.parse(JSON.stringify(plan)), plan.vessel);
  expect(trainStrength(saved.markers).tonnes).toBe(12);
  const { apply } = edit([item], saved.markers[0]);
  expect(button('Appliquer')).toBeDisabled();
  expect(field('Justification de la hausse · R3')).toHaveValue('');
  fireEvent.click(button('Valeurs du registre'));
  expect(screen.queryByLabelText(/Justification de la hausse/)).toBeNull();
  expect(trainStrength([apply()]).tonnes).toBe(10);
  expect(trainStrength(saved.markers).tonnes).toBe(12);
});

it('affiche la limite fabricant retenue pour une jonction malgré la saisie plus élevée', () => {
  const item = { ...equipmentSnapshot(material(8, { kind: 'lifting', mbl_tonnes: 20 })),
    bridleMbl: 8.5, adjustment: { breaking: '12 tf' } };
  const row = { ...junctionConnector('shackle'), items: [item] };
  expect(breakingComparison(row, item)).toMatchObject({
    summary: 'CRM du registre 8,5 tf · saisie 12 tf · CRM retenue 8,5 tf', needsReason: true,
  });
  expect(planBreaking(row)).toBe('8,5 tf');
});

it('convertit les unités et garde le frein hors du calcul', () => {
  expect(swlTonnes('98,0665 kN')).toBeCloseTo(10);
  expect(swlTonnes('25 kg')).toBeUndefined();
  expect(componentLoad({ ...marker('wire'), capacity: '0,29 t' }).breaking).toBe('');
  expect(trainStrength([{ ...marker('wire'), capacity: '5 t' }]).reason).toMatch(/MBL manquante/);
  expect(planBreaking({ ...winch, capacity: '3 t', breaking: '12 tf' })).toBe('');
});

it('reprend les longueurs des deux brins et de la liaison et recalcule la projection selon l’angle', () => {
  const save = vi.fn<(rows: Marker[]) => void>();
  const inventory = [material(1, { mbl_tonnes: 12.5 }), material(2, { mbl_tonnes: 12.5 }), material(3, { length_m: 42 })];
  render(<TowingJunctionDialog rows={[marker('bridle'), marker('line'), winch]} inventory={inventory}
    maximum={10} taken={[]} settings={{}} onSave={save} onClose={vi.fn()}/>);
  change('Matériel du brin bâbord', '1');
  change('Matériel du brin tribord', '2');
  change('Matériel de sortie', '3');
  expect(field('Longueur de chaque brin (m)')).toHaveValue('12,5');
  expect(field('Longueur de la liaison en sortie (m)')).toHaveValue('42');
  change('Écartement des points de connexion (m)', '12,5');
  expect(screen.getByText(/CRM dans l’axe des deux brins/)).toHaveTextContent('21,65 tf');
  fireEvent.click(button('Appliquer l’assemblage'));
  const [bridle, line] = save.mock.calls[0][0];
  expect(line.lengthM).toBe(42);
  const fitting = { ...junctionConnector('shackle'), items: [equipmentSnapshot(material(8, {
    kind: 'lifting', material_type: 'Manilles', swl_tonnes: 4, mbl_tonnes: 20, length_m: null,
  }))] };
  expect(trainStrength([bridle, fitting]).tonnes).toBe(20);
  expect(planBreaking(fitting, bridle)).toBe('≈ 20 tf');
  bridle.bridle!.spacing = 20;
  expect(trainStrength([bridle, fitting]).tonnes).toBeCloseTo(15, 8);
  expect(planBreaking(bridle)).toMatch(/≈ (14,99|15) tf/);
  bridle.bridle!.limit = 90;
  expect(planBreaking(bridle)).toBe('');
  expect(trainStrength([bridle, fitting]).reason).toMatch(/dépasse/);
});

it('ignore les anciens coefficients et reprend la longueur uniquement sur le même service', () => {
  const snapshot = { ...equipmentSnapshot(rope), factor: 7, lengthM: undefined, adjustment: { factor: 4, capacity: '6 t' } };
  const old = { ...marker('line'), factor: 2, items: [snapshot] };
  expect(markerBreaking(old)).toBe('');
  const first = edit([rope], old);
  expect(field('Longueur (m)')).toHaveValue('12,5');
  expect(screen.queryByLabelText('Coefficient de sécurité')).not.toBeInTheDocument();
  first.unmount();
  const second = edit([rope], { ...old, lengthM: 10 });
  expect(field('Longueur (m)')).toHaveValue('10');
  second.unmount();
  edit([{ ...rope, service_version: 2 }], old);
  expect(field('Longueur (m)')).toHaveValue('');
  expect(field('CRM / MBL')).toHaveValue('');
  expect(old.items[0].lengthM).toBeUndefined();
});

it('convertit la CRM en tf sans déduire une CMU sur une pièce du registre', () => {
  const cable = material(6, { swl_tonnes: null, mbl_tonnes: 426 / 9.80665, mbl_factor: 5 });
  const { apply } = edit([cable]);
  expect(button(/^R6/)).toHaveTextContent('CRM 43,44 tf');
  expect(button(/^R6/)).not.toHaveTextContent('CMU');
  fireEvent.click(button(/^R6/));
  expect(field('CRM / MBL')).toHaveValue('43,439911 tf');
  expect(field('CMU / SWL')).toHaveValue('');
  const row = apply();
  expect(row.items[0].swl).toBe('');
  expect(markerCapacity(row)).toBe('');
  expect(markerBreaking(row)).toBe('43,44 tf');
  expect(trainStrength([row]).tonnes).toBeCloseTo(426 / 9.80665, 12);
});

it('convertit les kN d’un repère libre et permet d’effacer chaque saisie séparément', () => {
  const { apply } = edit([]);
  change('CRM / MBL', '426 kN');
  fireEvent.blur(field('CRM / MBL'));
  expect(field('CRM / MBL')).toHaveValue('43,439911 tf');
  expect(field('CMU / SWL')).toHaveValue('');
  change('CMU / SWL', '6,5');
  fireEvent.blur(field('CMU / SWL'));
  expect(field('CMU / SWL')).toHaveValue('≈ 7 t');
  expect(field('CRM / MBL')).toHaveValue('43,439911 tf');
  change('CRM / MBL', '');
  expect(field('CMU / SWL')).toHaveValue('≈ 7 t');
  const row = apply();
  expect(row.capacity).toBe('6,5 t');
  expect(markerBreaking(row)).toBe('');
});

it('ne transforme pas un frein ou une CRM invalide en CMU', () => {
  expect(markerCapacity({ ...marker('wire'), capacity: '0,32 t' })).toBe('< 1 t');
  expect(markerCapacity({ ...marker('wire'), breaking: '1,5 tf' })).toBe('');
  expect(markerCapacity({ ...winch, breaking: '426 kN' })).toBe('');
  expect(markerCapacity({ ...marker('line'), breaking: '400 kg' })).toBe('');
  expect(markerCapacity({ ...marker('line'), breaking: '10 tf' })).toBe('');
});
