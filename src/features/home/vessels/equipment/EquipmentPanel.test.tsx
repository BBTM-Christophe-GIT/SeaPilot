import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { previewSupabaseClient as demo } from '../../../preview/previewSupabaseClient';
import { EquipmentPanel } from './EquipmentPanel';
import { EquipmentTree } from './EquipmentTree';
import { equipmentOptions, equipmentSection, type EquipmentData } from './equipmentModel';
import { equipmentSfi } from './equipmentSfi';
import { searchVessel } from '../searchVessel';
import { fetchEquipment, fetchWinchPositions, placeLine, saveEquipmentSfi, storeEquipmentFile } from './equipmentQueries';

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
  it('choisit un libellé français à la souris ou au clavier et attend la validation avant de sauvegarder', async () => {
    const { client, rpc } = fixture();
    const user = userEvent.setup();
    render(<EquipmentPanel client={client} section="machinery" vesselId={4} pickedName="Circuit" modelNames={meshNames} />);
    await user.click(await screen.findByRole('button', { name: 'Attribuer un code SFI' }));
    const field = screen.getByRole('combobox', { name: 'Code SFI' });
    const list = await screen.findByRole('listbox', { name: 'Codes SFI' });
    expect(list.children.length).toBeLessThan(100);
    fireEvent.change(field, { target: { value: 'pompe de cale' } });
    await user.click(screen.getByRole('option', { name: '803.001 Pompes de cale' }));
    expect(field).toHaveValue('803.001');
    expect(field).toHaveAttribute('aria-expanded', 'false');
    expect(rpc).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Code SFI enregistré.');
    expect(screen.getByText('Pompes de cale')).toBeVisible();
    expect(screen.getByText('80 · Ballast et assèchement')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Modifier le code SFI' }));
    const edit = screen.getByRole('combobox', { name: 'Code SFI' });
    await screen.findByRole('listbox');
    fireEvent.change(edit, { target: { value: 'inexistantzz' } });
    expect(screen.getByText(/Aucun résultat/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    fireEvent.change(edit, { target: { value: 'pompe incendie' } });
    await user.keyboard('{ArrowDown}{Enter}');
    expect(edit).toHaveValue('813.001');
    expect(rpc).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Code SFI enregistré.');
    expect(screen.getByText('Pompes incendie')).toBeVisible();
    expect(screen.queryByText('Pompes de cale')).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith('home_set_equipment_sfi', {
      p_vessel_id: 4, p_equipment: 'Circuit', p_code: '813.001', p_expected_code: '803.001',
    });
  });

  it('attribue, retrouve, modifie et retire un code sans modifier le nom ni les pièces jointes', async () => {
    const user = userEvent.setup();
    const renderPanel = () => render(<EquipmentPanel client={demo} section="machinery" vesselId={1}
      pickedName="Circuit" modelNames={['Circuit', 'Moteur principal']} />);
    const edit = () => user.click(screen.getByRole('button', { name: 'Modifier le code SFI' }));
    const input = () => screen.getByRole('combobox', { name: 'Code SFI' });
    const panel = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Attribuer un code SFI' }));
    await user.type(input(), '71.xx');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.clear(input());
    await user.type(input(), '721.001{Enter}');
    expect(await screen.findByText('72 · Refroidissement')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Circuit' })).toBeVisible();
    panel.unmount();
    expect((await fetchEquipment(demo, 5, 'machinery')).sfi).toEqual([]);
    renderPanel();
    await screen.findByText('72 · Refroidissement');
    expect(await screen.findByText('Pompes principales de refroidissement à eau de mer')).toBeVisible();
    await edit();
    expect(input()).toHaveValue('721.001');
    await user.clear(input());
    await user.type(input(), '813.001.003');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('81 · Sécurité et lutte contre l’incendie')).toBeVisible();
    expect(screen.getByText('813.001.003')).toBeVisible();
    expect(screen.getByText('Code personnalisé')).toBeVisible();
    expect(screen.queryByText('Pompes incendie')).toBeNull();
    await edit();
    await user.click(screen.getByRole('button', { name: 'Remettre dans « À classer »' }));
    await screen.findByRole('button', { name: 'Attribuer un code SFI' });
    expect(screen.queryByText('Code personnalisé')).toBeNull();
    expect((await fetchEquipment(demo, 1, 'machinery')).sfi).toEqual([]);
  });

  it('conserve la clé 3D et utilise la dernière valeur manuelle pour le contrôle de concurrence', async () => {
    const { client, rpc } = fixture();
    render(<EquipmentPanel client={client} section="machinery" vesselId={4} pickedName={meshNames[2]} modelNames={meshNames} />);
    const edit = () => screen.findByRole('button', { name: 'Modifier le code SFI' });
    fireEvent.click(await edit());
    const input = screen.getByRole('combobox', { name: 'Code SFI' });
    expect(input).toHaveValue('601.001');
    fireEvent.change(input, { target: { value: '625' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Code SFI enregistré.');
    expect(await screen.findByText('Installations de génératrices et de moteurs électriques')).toBeVisible();
    expect(rpc).toHaveBeenLastCalledWith('home_set_equipment_sfi', {
      p_vessel_id: 4, p_equipment: 'Moteur principal', p_code: '625', p_expected_code: null,
    });
    fireEvent.click(await edit());
    fireEvent.click(screen.getByRole('button', { name: 'Revenir au code automatique 601.001' }));
    await screen.findByText('Classement automatique rétabli.');
    expect(rpc).toHaveBeenLastCalledWith('home_set_equipment_sfi', {
      p_vessel_id: 4, p_equipment: 'Moteur principal', p_code: null, p_expected_code: '625',
    });
    expect(screen.getByRole('heading', { name: 'Moteur principal' })).toBeVisible();
    expect(screen.getByText('601.001')).toBeVisible();
    expect(await screen.findByText('Moteur diesel principal complet')).toBeVisible();
    const stale = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: '40001' } }) } as unknown as SupabaseClient;
    await expect(saveEquipmentSfi(stale, 4, 'Moteur principal', '62', '625')).rejects.toThrow('a changé');
  });

  it('retrouve le classement manuel des maillages, saisies libres et fiches sans exposer de module masqué', () => {
    const data: EquipmentData = { ...inventory, lines: [], gear: [{ ...inventory.gear[0], kind: 'crane' }],
      sfi: [{ equipment: 'Moteur principal', code: '625.001' }, { equipment: gearId, code: '331.001' },
        { equipment: 'Machine libre', code: '991.002' }] };
    const find = (code: string) => searchVessel(code, [], [], ['machinery'], meshNames, data).machinery;
    expect(find('601.001').size).toBe(0);
    expect(find('625.001').get('Moteur principal')?.name).toBe(meshNames[2]);
    const labels = { '625.001': 'Génératrices principales de propulsion électrique' };
    expect(searchVessel('generatrices', [], [], ['machinery'], meshNames, data, labels).machinery.get('Moteur principal')?.code)
      .toBe('625.001');
    expect(searchVessel('generatrices', [], [], ['winch'], meshNames, data, labels).total).toBe(0);
    expect(find('SFI 331.001').get(gearId)?.label).toBe('Grue · Fiche flotte');
    expect(find('991.002').get('Machine libre')?.label).toBe('Machine libre');
    expect(searchVessel('991.002', [], [], ['winch'], meshNames, data).total).toBe(0);
    expect(equipmentOptions(data, 'machinery', []).some(item => item.id === 'Machine libre')).toBe(true);
  });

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

  it('trie les branches par famille SFI et les équipements par code puis numéro', () => {
    const onOpen = vi.fn();
    render(<EquipmentTree data={{ ...inventory, lines: [] }} folded={[]} onFold={vi.fn()} onOpen={onOpen}
      modelNames={[...meshNames, 'Radar de navigation', 'Pompe d’assèchement n°10']} />);
    expect(screen.getAllByRole('button', { expanded: true }).map(node => node.querySelector('span')?.textContent?.split(' · ')[0]))
      .toEqual(['41', '60', '65', '80', 'À classer']);
    const pumps = screen.getAllByRole('button', { name: /Pompe d’assèchement/ });
    expect(pumps.map(node => node.querySelector('span')?.firstChild?.textContent))
      .toEqual(['Pompe d’assèchement n°1', 'Pompe d’assèchement n°2', 'Pompe d’assèchement n°10']);
    fireEvent.click(pumps[0]);
    expect(onOpen).toHaveBeenCalledWith(meshNames[5]);
    fireEvent.click(screen.getByRole('button', { name: 'Autre équipement…' }));
    expect(onOpen).toHaveBeenLastCalledWith('');
  });

  it('affiche la fiche choisie avec son repère 3D ou permet de saisir un autre équipement', async () => {
    const { client } = fixture();
    const onLocate = vi.fn();
    const { rerender } = render(<EquipmentPanel client={client} section="machinery" vesselId={4} onLocate={onLocate}
      pickedName={meshNames[5]} modelNames={[...meshNames, 'Radar de navigation', 'Pompe d’assèchement n°10']} />);
    expect(await screen.findByRole('heading', { name: meshNames[5] })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Équipement' })).toBeNull();
    expect(await screen.findByText('Pompes de cale')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Localiser sur le navire' }));
    expect(onLocate).toHaveBeenCalledWith(meshNames[5]);
    rerender(<EquipmentPanel client={client} section="machinery" vesselId={4} pickedName="Circuit" />);
    expect(await screen.findByText('À classer')).toBeVisible();
    expect(screen.queryByText('Pompes de cale')).toBeNull();
    rerender(<EquipmentPanel client={client} section="machinery" vesselId={4} pickedName="" />);
    expect(await screen.findByLabelText('Nom ou repère de l’équipement')).toBeVisible();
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
    const { container, rerender } = render(<EquipmentPanel client={client} section="machinery" vesselId={4}
      pickedName={meshNames[2]} modelNames={meshNames} />);
    expect(await screen.findByRole('heading', { name: 'Moteur principal' })).toBeVisible();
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
    rerender(<EquipmentPanel client={client} section="machinery" vesselId={4} pickedName={meshNames[5]} modelNames={meshNames} />);
    await screen.findByRole('heading', { name: meshNames[5] });
    await waitFor(() => expect(screen.queryByText('schema.pdf')).not.toBeInTheDocument());
    await expect(storeEquipmentFile(client, 4, 'machinery', 'Pompe', 'Photo', pdf('plan.pdf', '%PDF-1.7%'))).rejects.toThrow('image');
  });
})
