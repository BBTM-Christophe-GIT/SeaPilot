import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { previewSupabaseClient as demo } from '../../../preview/previewSupabaseClient';
import { EquipmentPanel } from './EquipmentPanel';
import { equipmentOptions, equipmentSection, type EquipmentData } from './equipmentModel';
import { equipmentSfi } from './equipmentSfi';
import { searchVessel } from '../searchVessel';
import { fetchEquipment, fetchWinchPositions, placeLine, storeEquipmentFile } from './equipmentQueries';

const port = 'Treuil de pont bâbord';
const starboard = 'Treuil de pont tribord';
const meshNames = [port, starboard, 'Bloc – moteur principal', 'Culasses & collecteurs – moteur principal',
  'Groupe électrogène auxiliaire', 'Pompe d’assèchement n°1', 'Pompe d’assèchement n°2'];
const gearId = 'c3b00286-ca77-40df-a812-953e8f9775c3';
const inventory: EquipmentData = {
  engine: 'Moteur 700 kW', gensets: null, documents: [], canAssign: true,
  gear: [{ kind: 'winch', id: gearId, brand: 'Test', model: 'WT1', swlTonnes: null }],
  lines: [
    { id: 8, reference: 'R08', description: 'Remorque textile', service_version: 2, assignment_version: 3, inspection_due_on: '2021-12-17', winch: null },
    { id: 9, reference: 'R09', description: 'Câble', service_version: 1, assignment_version: 2, inspection_due_on: null, winch: port },
  ],
};

function fixture(canAssign = true) {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === 'home_vessel_equipment') {
      return { data: { ...inventory, lines: args.p_section === 'winch' ? inventory.lines : [], canAssign }, error: null };
    }
    if (name === 'home_add_equipment_file') return { data: crypto.randomUUID(), error: null };
    return { data: true, error: null };
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('Équipements du navire', () => {
  it('distingue les fonctions proches selon le code SFI et respecte le filtre dans la recherche', () => {
    const parts = ['Hélice', 'Hélice d’étrave', 'Propulseur Voith tribord', 'Mèche de safran', 'Pompe incendie',
      'Pompe incendie de secours', 'Vanne de section CO₂', 'Moteur hors-bord', 'Grue Heila — poste de commande'];
    expect(parts.map(part => equipmentSfi(part)?.code)).toEqual([
      '631.001', '404.001', '635.001', '402.001', '813.001', '813.031', '815', '628.001', '331.010',
    ]);
    expect([...searchVessel('SFI 404.001', [], [], ['machinery'], parts).machinery.keys()]).toEqual(['Hélice d’étrave']);
    expect(searchVessel('404', [], [], ['winch'], parts).total).toBe(0);
    expect(equipmentSfi('Pompe')).toBeUndefined();
    expect(equipmentSfi('Circuit')).toBeUndefined();
  });

  it('trie par famille puis par code SFI sans changer la pièce sélectionnée ni son repère 3D', async () => {
    const { client } = fixture();
    const onLocate = vi.fn();
    render(<EquipmentPanel client={client} section="machinery" vesselId={4} onLocate={onLocate}
      pickedName={meshNames[5]} modelNames={[...meshNames, 'Radar de navigation', 'Pompe d’assèchement n°10']} />);
    const select = await screen.findByRole('combobox', { name: 'Équipement' }) as HTMLSelectElement;
    expect(Array.from(select.querySelectorAll('optgroup'), group => group.label.split(' · ')[0]))
      .toEqual(['SFI 41', 'SFI 60', 'SFI 65', 'SFI 80', 'À classer']);
    expect(Array.from(select.options, option => option.textContent).filter(label => label?.startsWith('803.001')))
      .toEqual(['803.001 · Pompe d’assèchement n°1', '803.001 · Pompe d’assèchement n°2', '803.001 · Pompe d’assèchement n°10']);
    expect(select).toHaveValue(meshNames[5]);
    fireEvent.click(screen.getByRole('button', { name: 'Localiser sur le navire' }));
    expect(onLocate).toHaveBeenCalledWith(meshNames[5]);
    fireEvent.change(select, { target: { value: 'Circuit' } });
    expect(screen.getByText('SFI · À classer')).toBeVisible();
    fireEvent.change(select, { target: { value: '' } });
    expect(screen.getByLabelText('Nom ou repère de l’équipement')).toBeVisible();
  });

  it('conserve le lien du registre de démonstration et la position du treuil à la réouverture', async () => {
    const data = await fetchEquipment(demo, 1, 'winch');
    expect(data.registerVesselId).toBe(91001);
    expect(data.lines).toHaveLength(1);
    const landemer = await fetchEquipment(demo, 5, 'winch');
    expect(landemer.registerVesselId).toBe(91005);
    expect(landemer.lines).toHaveLength(1);
    await placeLine(demo, 1, port, null, data.lines[0]);
    expect((await fetchWinchPositions(demo, 1)).get(data.lines[0].id)).toBe(port);
    await placeLine(demo, 1, port, data.lines[0].id);
  });

  it('identifie les maillages sans confondre un treuil et sa poutre ni fusionner deux pompes', () => {
    expect(equipmentSection('Poutre transversale des treuils')).toBeNull();
    expect(equipmentSection(port)).toBe('winch');
    expect(equipmentSection('Culasses & collecteurs – moteur principal')).toBe('machinery');
    const options = equipmentOptions(inventory, 'machinery', meshNames);
    expect(options.filter(item => item.label.includes('Moteur principal'))).toHaveLength(1);
    expect(options.filter(item => item.label.startsWith('Pompe'))).toHaveLength(2);
    expect(options.find(item => item.label === 'Moteur principal')?.detail).toBe('Moteur 700 kW');
  });

  it('place puis retire une remorque pour le capitaine habilité, sans écraser un autre treuil', async () => {
    const user = userEvent.setup();
    const { client, rpc } = fixture();
    const onChange = vi.fn();
    const locate = vi.fn();
    render(<MemoryRouter><EquipmentPanel client={client} section="winch" vesselId={4}
      pickedName={starboard} modelNames={meshNames} onChangeWinch={onChange} onLocate={locate} /></MemoryRouter>);
    expect(await screen.findByRole('combobox', { name: 'Treuil' })).toHaveValue(starboard);
    await user.click(screen.getByRole('button', { name: 'Localiser sur le navire' }));
    expect(locate).toHaveBeenCalledWith(starboard);
    expect(screen.getByRole('option', { name: /R09/ })).toBeDisabled();
    const line = screen.getByRole('combobox', { name: 'Remorque' });
    await user.selectOptions(line, '8');
    expect(screen.getByText('Contrôle échu le 17/12/2021')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Placer la remorque' }));
    expect(await screen.findByText('Remorque placée.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('home_place_line', {
      p_vessel_id: 4, p_winch: starboard, p_expected: null, p_item_id: 8, p_service_version: 2, p_assignment_version: 3,
    });
    expect(screen.getByRole('link')).toHaveAttribute('href', '/modules/lifting/remorques?vessel=4&item=8');
    await user.selectOptions(line, '');
    await user.click(screen.getByRole('button', { name: 'Libérer le treuil' }));
    expect(await screen.findByText('Treuil libéré.')).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('home_place_line', expect.objectContaining({ p_expected: 8, p_item_id: null }));
    expect(onChange).toHaveBeenCalledTimes(2);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Treuil' }), gearId);
    expect(screen.queryByRole('button', { name: 'Localiser sur le navire' })).not.toBeInTheDocument();
  });

  it('montre au marin la remorque sans autoriser la modification du registre', async () => {
    const { client } = fixture(false);
    render(<MemoryRouter><EquipmentPanel client={client} section="winch" vesselId={4} pickedName={port} /></MemoryRouter>);
    const line = await screen.findByRole('combobox', { name: 'Remorque' });
    expect(line).toBeDisabled();
    expect(line).toHaveValue('9');
    expect(await fetchWinchPositions(client, 4)).toEqual(new Map([[9, port]]));
  });

  it('classe plusieurs fichiers sur le seul équipement sélectionné et garde les pièces valides', async () => {
    const { client, rpc } = fixture();
    const { container } = render(<EquipmentPanel client={client} section="machinery" vesselId={4}
      pickedName={meshNames[2]} modelNames={meshNames} />);
    const select = await screen.findByRole('combobox', { name: 'Équipement' });
    expect(select).toHaveValue('Moteur principal');
    fireEvent.change(screen.getByRole('combobox', { name: 'Classement' }), { target: { value: 'Manuel' } });
    const pdf = (name: string, content: string) => new File([content], name, { type: 'application/pdf' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: {
      files: [pdf('schema.pdf', '%PDF-1.7%'), pdf('vide.pdf', ''), pdf('usage.pdf', '%PDF-1.7 usage')],
    } });
    expect(await screen.findByRole('alert')).toHaveTextContent('vide.pdf');
    expect(screen.getByRole('button', { name: 'schema.pdf' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'usage.pdf' })).toBeVisible();
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenLastCalledWith('home_add_equipment_file', expect.objectContaining({
      p_vessel_id: 4, p_equipment: 'Moteur principal', p_category: 'Manuel', p_name: 'usage.pdf',
    }));
    fireEvent.change(select, { target: { value: 'Pompe d’assèchement n°1' } });
    await waitFor(() => expect(screen.queryByText('schema.pdf')).not.toBeInTheDocument());
    await expect(storeEquipmentFile(client, 4, 'machinery', 'Pompe', 'Photo', pdf('plan.pdf', '%PDF-1.7%'))).rejects.toThrow('image');
  });
})
