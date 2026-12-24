import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { todayQhsePolicyDate, type QhsePolicyAdditionalOwner as Pilot } from '../qhsePolicy/qhsePolicyModel';
import { KpiPilotList } from './KpiPilotList';
import { KpiTaskPilots } from './KpiTaskPilots';

const options = {
  vessels: [{ id: 1, label: 'GOURY' }, { id: 2, label: 'LE ROZEL' }],
  people: [{ id: 11, label: 'Zoé MARTIN' }, { id: 12, label: 'Éric DUPONT' }, { id: 13, label: 'Michel RENARD' },
    { id: 14, label: 'Jean BLANC' }, { id: 15, label: 'Aïcha ROUX' }],
};
const today = todayQhsePolicyDate();
const assignment = { starts_on: today, ends_on: today, vessel_id: 1 };
const rows: Record<string, unknown[]> = {
  people: [
    { id: 11, role_label: 'Navigant', function_label: 'Chef mécanicien' },
    { id: 12, role_label: 'Navigant', grade_label: 'Sédentaire', function_label: 'Administration' },
    { id: 13, role_label: 'Navigant', function_label: 'Président' },
    { id: 14, role_label: 'Stagiaire', function_label: 'Stagiaire' },
    { id: 15, function_label: 'Matelot' },
    { id: 16, function_label: 'Fonction confidentielle' },
  ],
  planning_assignments: [
    { ...assignment, crew_person_id: 11 },
    { ...assignment, crew_person_id: 12 },
    { ...assignment, crew_person_id: 13 },
    { ...assignment, crew_person_id: 14, confirmation_status: 'cancelled' },
    { ...assignment, crew_person_id: 15, ends_on: '2000-01-01' },
    { ...assignment, crew_person_id: 16 },
  ],
  planning_periods: [{ ...assignment, person_id: 14, vessel_id: 2 }],
  planning_days: [{ work_date: today, person_id: 15, vessel_id: 2, function_label: 'Matelot qualifié' }],
};

function directory(denied = false) {
  const from = vi.fn((table: string) => {
    const query = { select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), lte: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue(denied ? { data: null, error: { code: '42501' } } : { data: rows[table], error: null }) };
    return query;
  });
  return { client: { from } as unknown as SupabaseClient, from };
}

function fixture(initial: Pilot[] = [], denied = false) {
  const { client, from } = directory(denied);
  const changed = vi.fn();
  const submit = vi.fn();
  function Form() {
    const [value, setValue] = useState(initial);
    return <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <KpiTaskPilots client={client} options={options} suggestions={['Atelier', 'Capitaines GOURY', '  ']}
        value={value} onChange={(next) => { setValue(next); changed(next); }} />
      <button type="submit">Enregistrer</button>
    </form>;
  }
  render(<Form />);
  return { user: userEvent.setup(), changed, submit, from };
}

describe('Pilotes d’une tâche de maturité', () => {
  it('présente le même classement en lecture seule et recherche sans recharger le répertoire', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: options, error: null });
    const client = Object.assign(directory().client, { rpc });
    const { rerender } = render(<KpiPilotList client={client} search="" />);
    const goury = within(await screen.findByRole('region', { name: 'GOURY' }));
    expect(goury.getByText('Zoé MARTIN')).toBeVisible();
    expect(goury.getByText('Capitaines GOURY')).toBeVisible();
    expect(goury.getByText('Équipages GOURY')).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Bureaux' })).getByText('Éric DUPONT')).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<KpiPilotList client={client} search="rozel matelot aicha" />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Aïcha ROUX')).toBeVisible();
    rerender(<KpiPilotList client={client} search="introuvable" />);
    expect(screen.getByRole('status')).toHaveTextContent('Aucun pilote trouvé.');
    expect(rpc).toHaveBeenCalledExactlyOnceWith('qhse_policy_owner_options');
    const denied = directory();
    const other = Object.assign(denied.client, { rpc: vi.fn().mockResolvedValue({ error: { code: '42501' } }) });
    rerender(<KpiPilotList client={other} search="" />);
    expect(screen.queryByText('Zoé MARTIN')).not.toBeInTheDocument();
    expect(await screen.findByText('La liste des pilotes est indisponible.')).toBeVisible();
    expect(denied.from).not.toHaveBeenCalled();
  });

  it('classe les personnes autorisées par navire et fonction ou dans les bureaux et combine plusieurs pilotes', async () => {
    const { user, from, changed } = fixture();
    expect(from).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Choisir les pilotes' }));
    const goury = within(await screen.findByRole('group', { name: 'GOURY' }));
    const rozel = within(screen.getByRole('group', { name: 'LE ROZEL' }));
    const offices = within(screen.getByRole('group', { name: 'Bureaux' }));
    expect(goury.getAllByRole('checkbox')).toHaveLength(4);
    expect(goury.getByText('Chef Mécanicien')).toBeVisible();
    expect(rozel.getByText('Stagiaire')).toBeVisible();
    expect(rozel.getByText('Matelot Qualifié')).toBeVisible();
    expect(offices.getByText('Éric DUPONT')).toBeVisible();
    expect(offices.getByText('Michel RENARD')).toBeVisible();
    expect(screen.queryByText('Fonction confidentielle')).not.toBeInTheDocument();
    await user.click(goury.getByRole('checkbox', { name: 'Chefs Mécaniciens GOURY' }));
    await user.click(rozel.getByRole('checkbox', { name: 'Équipages LE ROZEL' }));
    await user.click(goury.getByRole('checkbox', { name: 'Zoé MARTIN' }));
    expect(changed).toHaveBeenLastCalledWith([
      { kind: 'office', id: null, label: 'Chefs Mécaniciens GOURY' },
      { kind: 'vessel', id: 2, label: 'Équipages LE ROZEL' },
      { kind: 'person', id: 11, label: 'Zoé MARTIN' },
    ]);
    await user.click(screen.getByRole('button', { name: 'Replier la liste' }));
    await user.click(screen.getByRole('button', { name: 'Retirer Équipages LE ROZEL' }));
    expect(changed).toHaveBeenLastCalledWith([
      { kind: 'office', id: null, label: 'Chefs Mécaniciens GOURY' }, { kind: 'person', id: 11, label: 'Zoé MARTIN' },
    ]);
  });

  it('recherche sans accents, conserve les affectations et accepte un bureau libre sans soumettre le formulaire', async () => {
    const retained: Pilot = { id: 85, kind: 'person', label: 'Ancien responsable' };
    const { user, changed, submit } = fixture([retained]);
    const toggle = screen.getByRole('button', { name: 'Choisir les pilotes' });
    await user.click(toggle);
    const search = screen.getByRole('searchbox');
    await user.type(search, 'zoe mecani goury');
    expect(await screen.findByRole('checkbox', { name: 'Zoé MARTIN' })).toBeVisible();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await user.clear(search);
    await user.type(search, 'Bureau du port{Enter}');
    expect(submit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Ajouter « Bureau du port »/ }));
    expect(changed).toHaveBeenLastCalledWith([retained, { kind: 'office', id: null, label: 'Bureau du port' }]);
    await user.type(search, 'bureau du port');
    expect(screen.queryByRole('button', { name: /Ajouter/ })).toBeNull();
    await user.keyboard('{Escape}');
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('garde le répertoire autorisé et les suggestions si le détail RH et planning est inaccessible', async () => {
    const { user } = fixture([], true);
    await user.click(screen.getByRole('button', { name: 'Choisir les pilotes' }));
    expect(await screen.findByRole('checkbox', { name: 'Atelier' })).toBeVisible();
    expect(screen.getAllByRole('checkbox', { name: 'Capitaines GOURY' })).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: 'Éric DUPONT' })).toBeVisible();
    expect(screen.queryByText('Administration')).toBeNull();
  });
});
