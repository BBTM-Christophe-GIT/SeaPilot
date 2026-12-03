vi.mock('./organigrammeMedia', () => ({ loadOrgVesselIcons: async (vessels: unknown[]) => vessels }));
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { OrganigrammePage } from './OrganigrammePage';
import { ORG_COLORS } from './organigrammeDiagram';
import { ORG_DEMO, ORG_LINKS_DEMO, ORG_VESSEL_FILTER_DEMO } from './organigrammeFixtures';
import type { RoleKey } from '../permissions/roles';

function setup(roles: RoleKey[] = ['direction'], rpc = vi.fn().mockResolvedValue({ data: ORG_DEMO, error: null })) {
  render(<MemoryRouter><Routes><Route element={<Outlet context={{ roles, client: { rpc }, previewMode: false }} />}><Route index element={<OrganigrammePage />} /></Route></Routes></MemoryRouter>);
  return rpc;
}
describe('OrganigrammePage', () => {
  it('creates, renames and switches independent charts', async () => {
    let charts = ORG_DEMO.charts;
    const rpc = setup(['direction'], vi.fn().mockImplementation(async (name, args) => {
      if (name === 'create_organigramme_chart') {
        if (charts.some((chart) => chart.name === args.p_name)) return { data: null, error: { code: '23505' } };
        charts = [...charts, { id: 42, name: args.p_name }];
        return { data: 42, error: null };
      }
      if (name === 'rename_organigramme_chart') {
        charts = charts.map((chart) => chart.id === args.p_chart_id ? { ...chart, name: args.p_name } : chart);
        return { data: null, error: null };
      }
      const chartId = args.p_chart_id;
      const primary = chartId === 0;
      return { data: { ...ORG_DEMO, chartId, charts, memberships: primary ? ORG_DEMO.memberships : [], support: primary ? ORG_DEMO.support : [] }, error: null };
    }));
    await screen.findByRole('img');
    const select = screen.getByRole('combobox', { name: 'Organigramme à afficher' });
    const diagram = () => decodeURIComponent(screen.getByRole('img').getAttribute('src')!);
    expect(select).toHaveValue('0');
    expect(diagram()).toContain('GOURY');

    fireEvent.click(screen.getByRole('button', { name: 'Nouvel organigramme' }));
    const draft = screen.getByLabelText('Nom de l’organigramme');
    fireEvent.change(draft, { target: { value: 'Organigramme principal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Un organigramme porte déjà ce nom.');
    expect(draft).toHaveValue('Organigramme principal');
    fireEvent.change(draft, { target: { value: ' Équipe hiver ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));
    await waitFor(() => expect(select).toHaveValue('42'));
    await screen.findByRole('img');
    expect(diagram()).not.toContain('GOURY');
    expect(rpc).toHaveBeenCalledWith('create_organigramme_chart', { p_name: 'Équipe hiver' });

    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    fireEvent.change(screen.getByLabelText('Nom de l’organigramme'), { target: { value: 'Armement hiver' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le nom' }));
    await screen.findByRole('option', { name: 'Armement hiver' });
    expect(rpc).toHaveBeenCalledWith('rename_organigramme_chart', { p_chart_id: 42, p_name: 'Armement hiver' });
    fireEvent.change(select, { target: { value: '0' } });
    await waitFor(() => expect(diagram()).toContain('GOURY'));
  });

  it('duplicates the selected chart under a new name and opens the copy', async () => {
    const source = { id: 17, name: 'Équipe hiver' };
    let charts = [...ORG_DEMO.charts, source];
    const rpc = setup(['direction'], vi.fn().mockImplementation(async (functionName, args) => {
      if (functionName === 'duplicate_organigramme_chart') {
        if (charts.some((chart) => chart.name === args.p_name)) return { data: null, error: { code: '23505' } };
        charts = [...charts, { id: 18, name: args.p_name }];
        return { data: 18, error: null };
      }
      return { data: { ...ORG_DEMO, chartId: args.p_chart_id, charts }, error: null };
    }));
    await screen.findByRole('img');
    const selected = screen.getByRole('combobox', { name: 'Organigramme à afficher' });
    await act(async () => { fireEvent.change(selected, { target: { value: '17' } }); });
    fireEvent.click(screen.getByRole('button', { name: 'Dupliquer' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Dupliquer l’organigramme' }));
    const input = dialog.getByLabelText('Nom de l’organigramme');
    const submit = dialog.getByRole('button', { name: 'Dupliquer' });
    expect(dialog.getByText(/Équipe hiver/)).toBeInTheDocument();
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Équipe hiver' } });
    await act(async () => { fireEvent.click(submit); });
    expect(dialog.getByRole('alert')).toHaveTextContent('Un organigramme porte déjà ce nom.');
    expect(selected).toHaveValue('17');

    fireEvent.change(input, { target: { value: ' Équipe printemps ' } });
    await act(async () => { fireEvent.click(submit); });
    expect(rpc).toHaveBeenCalledWith('duplicate_organigramme_chart', { p_chart_id: 17, p_name: 'Équipe printemps' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(selected).toHaveValue('18');
    expect(within(selected).getByRole('option', { name: 'Équipe hiver' })).toBeInTheDocument();
    expect(rpc).toHaveBeenLastCalledWith('organigramme_snapshot_v4', expect.objectContaining({ p_chart_id: 18 }));
  });

  it('keeps the offshore president in the top orange card of the forecast chart only once', async () => {
    const forecast = { id: 42, name: 'Prévisionnel' };
    const charts = [...ORG_DEMO.charts, forecast];
    const people = ORG_DEMO.people.map((person) => person.id === 1 ? { ...person, population: 'offshore' } : person);
    const rpc = setup(['direction'], vi.fn()
      .mockResolvedValueOnce({ data: { ...ORG_DEMO, charts }, error: null })
      .mockResolvedValueOnce({ data: { ...ORG_DEMO, chartId: forecast.id, charts, people }, error: null }));
    await screen.findByRole('img');

    const select = screen.getByRole('combobox', { name: 'Organigramme à afficher' });
    fireEvent.change(select, { target: { value: String(forecast.id) } });
    await screen.findByRole('img', { name: 'Organigramme par navire et bordée' });
    expect(within(select).getByRole('option', { name: 'Prévisionnel', selected: true })).toBeVisible();
    expect(rpc).toHaveBeenLastCalledWith('organigramme_snapshot_v4', expect.objectContaining({ p_chart_id: forecast.id }));

    for (const [view, imageName] of [
      ['Par fonction', 'Organigramme par fonction'],
      ['Par navire', 'Organigramme par navire et bordée'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: view }));
      const source = screen.getByRole('img', { name: imageName }).getAttribute('src')!;
      const svg = new DOMParser().parseFromString(decodeURIComponent(source.split(',')[1]), 'image/svg+xml');
      const labels = [...svg.querySelectorAll('text')];
      const president = labels.filter((label) => label.textContent === 'Camille DUMONT');
      expect(president).toHaveLength(1);
      expect(president[0].previousElementSibling?.getAttribute('fill')).toBe(ORG_COLORS.leader);
      expect(labels.some((label) => label.textContent === 'Sans affectation')).toBe(true);
      const unassigned = labels.find((label) => label.textContent === 'Chloé GARCIA');
      expect(unassigned).toBeDefined();
      expect(Number(president[0].getAttribute('y'))).toBeLessThan(Number(unassigned!.getAttribute('y')));
    }
  });

  it('toggles red contract dates and CDD card outlines in both presentations', async () => {
    setup();
    await screen.findByRole('img');
    const checkbox = screen.getByRole('checkbox', { name: 'Mettre en évidence les CDD et les fins de contrat' });
    const svg = () => new DOMParser().parseFromString(decodeURIComponent(screen.getByRole('img').getAttribute('src')!.split(',')[1]), 'image/svg+xml');
    const expectFormatting = (enabled: boolean) => {
      const document = svg();
      const date = [...document.querySelectorAll('text')].find((text) => text.textContent === 'Fin de contrat 31/12/2026');
      const outlines = [...document.querySelectorAll('rect[stroke-dasharray]')];
      if (enabled) {
        expect(date?.getAttribute('fill')).toBe(ORG_COLORS.dpaInk);
        expect(outlines.map((outline) => {
          const y = Number(outline.getAttribute('y'));
          const bottom = y + Number(outline.getAttribute('height'));
          const center = Number(outline.getAttribute('x')) + Number(outline.getAttribute('width')) / 2;
          return [...document.querySelectorAll('text')].find((text) => Number(text.getAttribute('x')) === center && Number(text.getAttribute('y')) > y && Number(text.getAttribute('y')) < bottom)?.textContent;
        }).sort()).toEqual(['Arthur PETIT', 'Élodie MARTIN']);
      } else {
        expect(date).toBeUndefined();
        expect(outlines).toHaveLength(0);
      }
    };
    expect(checkbox).not.toBeChecked();
    expectFormatting(false);
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expectFormatting(true);
    fireEvent.click(screen.getByRole('button', { name: 'Par fonction' }));
    expectFormatting(true);
    fireEvent.click(checkbox);
    expectFormatting(false);
  });

  it('previews selectable export fields and retains choices between presentations, documents and refreshes', async () => {
    const rpc = setup(); await screen.findByRole('img');
    const svg = () => decodeURIComponent(screen.getByRole('img').getAttribute('src')!);
    expect(svg()).not.toContain('personne.2@example.invalid');
    expect(svg()).not.toContain('00 00 00 00 02');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure les e-mails dans les exports' }));
    expect(svg()).toContain('personne.2@example.invalid');
    expect(svg()).not.toContain('00 00 00 00 02');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure les téléphones dans les exports' }));
    expect(svg()).toContain('00 00 00 00 02');
    for (const label of ['fonctions', 'navires', 'bordées']) fireEvent.click(screen.getByRole('checkbox', { name: `Inclure les ${label} dans les exports` }));
    for (const view of ['Par navire', 'Par fonction']) {
      fireEvent.click(screen.getByRole('button', { name: view }));
      expect(svg()).not.toMatch(/Capitaine|GOURY|Bordée 1/);
      expect(svg()).toContain('Élodie MARTIN');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Liste du personnel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Organigramme' }));
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeEnabled());
    expect(screen.getByRole('checkbox', { name: 'Inclure les e-mails dans les exports' })).toBeChecked();
    expect(svg()).not.toMatch(/Capitaine|GOURY|Bordée 1/);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure les e-mails dans les exports' }));
    expect(svg()).not.toContain('@example.invalid');
    expect(svg()).toContain('00 00 00 00 02');
  });
  it('blocks an incomplete portrait export but permits an explicit export without photos', async () => {
    setup(['direction'], vi.fn().mockResolvedValue({ data: { ...ORG_DEMO, people: ORG_DEMO.people.map((person) => person.id === 2 ? { ...person, photoPath: '2/unavailable.jpg' } : person) }, error: null }));
    await screen.findByRole('img');
    expect(screen.getByText(/1 photo\(s\) indisponible/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure les photos dans les exports' }));
    expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Exporter l’image' })).toBeEnabled();
  });
  it('keeps the chart first, opens a drawer, removes the watch view and expands the canvas', async () => {
    setup(); await screen.findByRole('img');
    const chart = screen.getByRole('region', { name: 'Aperçu de l’organigramme' });
    const settings = screen.getByRole('complementary', { name: 'Réglages de l’organigramme' });
    expect(chart.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Par bordée' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Composer les bordées' }));
    expect(screen.getByRole('dialog', { name: 'Composer les bordées' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir l’organigramme' }));
    expect(screen.queryByRole('complementary', { name: 'Réglages de l’organigramme' })).not.toBeInTheDocument();
    expect(chart).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Afficher les réglages' }));
    expect(screen.getByRole('checkbox', { name: 'Inclure les photos dans les exports' })).toBeChecked();
  });
  it('selects several ships, retains the selection across views and refreshes, and distinguishes none from all', async () => {
    const rpc = setup(['direction'], vi.fn().mockResolvedValue({ data: ORG_VESSEL_FILTER_DEMO, error: null }));
    await screen.findByRole('img');
    const filter = within(screen.getByRole('group', { name: /Navires à afficher/ }));
    expect(filter.getAllByRole('checkbox').map((input) => input.closest('label')!.textContent)).toEqual(['GOURY', 'NAVIRE CÔTIER', 'LE ROZEL']);
    const svg = () => decodeURIComponent(screen.getByRole('img').getAttribute('src')!);
    expect(svg()).not.toContain('NAVIRE VIDE');
    fireEvent.click(filter.getByRole('button', { name: 'Aucun navire' }));
    expect(filter.getAllByRole('checkbox').every((input) => !(input as HTMLInputElement).checked)).toBe(true);
    fireEvent.click(filter.getByRole('checkbox', { name: 'GOURY' }));
    fireEvent.click(filter.getByRole('checkbox', { name: 'LE ROZEL' }));
    for (const view of ['Par navire', 'Par fonction']) {
      fireEvent.click(screen.getByRole('button', { name: view }));
      expect(svg()).toContain('GOURY'); expect(svg()).toContain('LE ROZEL'); expect(svg()).not.toContain('NAVIRE CÔTIER');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(filter.getByRole('checkbox', { name: 'GOURY' })).toBeEnabled());
    expect(filter.getByRole('checkbox', { name: 'GOURY' })).toBeChecked();
    expect(filter.getByRole('checkbox', { name: 'LE ROZEL' })).toBeChecked();
    expect(filter.getByRole('checkbox', { name: 'NAVIRE CÔTIER' })).not.toBeChecked();
    fireEvent.click(filter.getByRole('checkbox', { name: 'GOURY' }));
    fireEvent.click(filter.getByRole('checkbox', { name: 'LE ROZEL' }));
    expect(svg()).not.toContain('GOURY'); expect(svg()).not.toContain('LE ROZEL');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Direction & Administration' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Intervenants externes' }));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeDisabled();
    fireEvent.click(filter.getByRole('button', { name: 'Tous les navires' }));
    expect(svg()).toContain('NAVIRE CÔTIER'); expect(svg()).not.toContain('NAVIRE VIDE');
    expect(screen.getByRole('checkbox', { name: 'Sans affectation' })).toBeEnabled();
  });
  it('removes an emptied ship on refresh and lets its crew be composed again', async () => {
    const rpc = setup(); await screen.findByRole('img');
    const emptied = { ...ORG_DEMO, memberships: ORG_DEMO.memberships.filter((row) => row.vesselId !== 2) };
    rpc.mockResolvedValue({ data: emptied, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'LE ROZEL' })).not.toBeInTheDocument());
    expect(decodeURIComponent(screen.getByRole('img').getAttribute('src')!)).not.toContain('LE ROZEL');
    fireEvent.click(screen.getByRole('button', { name: 'Composer les bordées' }));
    expect(within(screen.getByRole('combobox', { name: 'Navire de la bordée' })).getByRole('option', { name: 'LE ROZEL' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    rpc.mockResolvedValue({ data: ORG_DEMO, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
    expect(await screen.findByRole('checkbox', { name: 'LE ROZEL' })).toBeChecked();
    expect(decodeURIComponent(screen.getByRole('img').getAttribute('src')!)).toContain('LE ROZEL');
  });
  it('keeps hierarchy ranks editable without showing their labels in the diagram', async () => {
    let data = ORG_DEMO;
    const rpc = setup(['direction'], vi.fn().mockImplementation(async (name, args) => {
      if (name === 'save_organigramme_responsibility') data = { ...data, support: data.support.map((entry) => entry.id === args.p_id ? { ...entry, rank: args.p_rank } : entry) };
      return { data, error: null };
    }));
    await screen.findByRole('img'); fireEvent.click(screen.getByRole('button', { name: 'Modifier la structure' }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Jules ROUX' }));
    fireEvent.change(screen.getByLabelText('Rang hiérarchique'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_organigramme_responsibility', expect.objectContaining({ p_rank: '4', p_position: 1 })));
    await screen.findByText('Directeur QHSE / Chef de Projet · Rang 4');
    expect(decodeURIComponent(screen.getByRole('img').getAttribute('src')!)).not.toMatch(/Rang|Support/);
  });
  it('keeps independent contact selections when switching documents and blocks their exports on refresh failure', async () => {
    const rpc = setup(); await screen.findByRole('img');
    fireEvent.click(screen.getByRole('button', { name: 'Liste du personnel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tout désélectionner' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure Alice LAURENT' }));
    fireEvent.click(screen.getByRole('button', { name: 'Numéros d’urgence' }));
    expect(screen.getByRole('checkbox', { name: 'Inclure Camille DUMONT' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Inclure Alice LAURENT' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Organigramme' }));
    expect(screen.getByRole('img')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Liste du personnel' }));
    expect(screen.getByRole('checkbox', { name: 'Inclure Alice LAURENT' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Inclure Camille DUMONT' })).not.toBeChecked();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
    fireEvent.click(screen.getByRole('button', { name: 'Actualiser' }));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Exporter le personnel en PDF' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exporter les deux listes' })).toBeDisabled();
  });
  it('persists a renamed category and updates its controls and diagram after reloading', async () => {
    let data = ORG_LINKS_DEMO;
    const rpc = setup(['direction'], vi.fn().mockImplementation(async (name, args) => {
      if (name === 'save_organigramme_category') data = { ...data, categoryLabels: { external: args.p_label } };
      return { data, error: null };
    }));
    await screen.findByRole('img'); fireEvent.click(screen.getByRole('button', { name: 'Modifier la structure' }));
    fireEvent.change(screen.getByLabelText('Nouveau nom'), { target: { value: 'Partenaires' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le nom' })); });
    const settings = within(screen.getByRole('complementary', { name: 'Réglages de l’organigramme' }));
    expect(settings.getByRole('checkbox', { name: 'Partenaires' })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('save_organigramme_category', { p_chart_id: 0, p_key: 'external', p_label: 'Partenaires' });
    expect(decodeURIComponent(screen.getByRole('img').getAttribute('src')!)).toContain('Partenaires');
  });
  it.each([
    ['category', '', 'office'], ['group', 'vessel-1', '1-Bordée 1'], ['person', '', '2'],
  ])('saves a %s link with stable identity and displays it after refresh', async (kind, section, key) => {
    let data = ORG_DEMO;
    const rpc = setup(['admin'], vi.fn().mockImplementation(async (name, args) => {
      if (name === 'save_organigramme_link') data = { ...data, links: [{ id: 99, sourceCategory: args.p_source, targetKind: args.p_kind, targetKey: args.p_key, targetSection: args.p_section, label: args.p_label }] };
      return { data, error: null };
    }));
    await screen.findByRole('img'); fireEvent.click(screen.getByRole('button', { name: 'Modifier la structure' }));
    fireEvent.change(screen.getByLabelText('Type de cible'), { target: { value: kind } });
    fireEvent.change(screen.getByLabelText('Cible du lien'), { target: { value: JSON.stringify([kind, section, key]) } });
    fireEvent.change(screen.getByLabelText('Libellé du lien (facultatif)'), { target: { value: 'Accompagnement' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ajouter le lien' })); });
    expect(rpc).toHaveBeenCalledWith('save_organigramme_link', { p_chart_id: 0, p_id: null, p_source: 'external', p_kind: kind, p_key: key, p_section: section, p_label: 'Accompagnement' });
    expect(decodeURIComponent(screen.getByRole('img').getAttribute('src')!)).toContain('Accompagnement');
    fireEvent.click(screen.getByRole('button', { name: /^Modifier le lien vers/ }));
    fireEvent.change(screen.getByLabelText('Libellé du lien (facultatif)'), { target: { value: 'Conseil' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le lien' })); });
    expect(rpc).toHaveBeenCalledWith('save_organigramme_link', expect.objectContaining({ p_id: 99, p_label: 'Conseil' }));
  });
  it('retains the draft and shows a save error without reporting success', async () => {
    setup(['direction'], vi.fn().mockImplementation(async (name) => name === 'organigramme_snapshot_v4' ? { data: ORG_DEMO, error: null } : { data: null, error: { message: 'denied' } }));
    await screen.findByRole('img'); fireEvent.click(screen.getByRole('button', { name: 'Modifier la structure' }));
    fireEvent.change(screen.getByLabelText('Nouveau nom'), { target: { value: 'Partenaires' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le nom' }));
    await screen.findByRole('alert'); expect(screen.getByLabelText('Nouveau nom')).toHaveValue('Partenaires');
    expect(screen.queryByText('Nom de catégorie enregistré.')).not.toBeInTheDocument();
  });
  it.each(['armement', 'capitaine', 'marin'] as const)('never requests data for an actual %s role fixture', (role) => {
    const rpc = setup([role]); expect(screen.getByRole('alert')).toHaveTextContent('réservé'); expect(rpc).not.toHaveBeenCalled();
  });
  it('switches views and hides vessel names in the displayed export source', async () => {
    setup();
    await screen.findByRole('img', { name: 'Organigramme par navire et bordée' });
    fireEvent.click(screen.getByRole('button', { name: 'Par fonction' }));
    expect(screen.getByRole('img', { name: 'Organigramme par fonction' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Afficher les navires'));
    const img = screen.getByRole('img', { name: 'Organigramme par fonction, sans navires' });
    expect(decodeURIComponent(img.getAttribute('src')!)).not.toContain('GOURY');
    expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeEnabled();
  });
  it('reports RPC errors, blocks export and recovers with retry', async () => {
    const rpc = setup(['admin'], vi.fn().mockResolvedValueOnce({ data: null, error: { message: 'denied' } }).mockResolvedValue({ data: ORG_DEMO, error: null }));
    await screen.findByRole('alert'); expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await screen.findByRole('img'); expect(rpc).toHaveBeenCalledTimes(2);
  });
  it('reloads on date changes and when returning to the page', async () => {
    const rpc = setup(); await screen.findByRole('img');
    fireEvent.change(screen.getByLabelText('Date de situation'), { target: { value: '2026-08-01' } });
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith('organigramme_snapshot_v4', { p_chart_id: 0, p_as_of: '2026-08-01' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter le PDF' })).toBeEnabled());
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(3));
  });
  it('saves external-party responsibilities through the authorized RPC', async () => {
    const rpc = setup(); await screen.findByRole('img');
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la structure' }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Cabinet test' } });
    fireEvent.change(screen.getByLabelText('Fonction ou accompagnement'), { target: { value: 'Assistance technique' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_organigramme_responsibility', expect.objectContaining({ p_name: 'Cabinet test', p_function_label: 'Assistance technique', p_category: 'external' })));
  });
});
