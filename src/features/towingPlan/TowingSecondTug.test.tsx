import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchVesselGear, downloadVesselProfile } from '../fleet/vesselGear';
import { TowingPositionTools, TowingQuayTools } from './TowingDockTools';
import { TowingSecondTug } from './TowingSecondTug';
import { drawingKey, needsDrawingFiles, planFiles } from './towingDrawingSources';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan } from './towingPlanExport';
import { newTowingPlan, readTowingPlan, type TowingDraft } from './towingPlanModel';
import { fetchTowingPlanVessels, fetchTowingPlanInventory, type LiftingVessel } from './towingPlanQueries';
import { isSecondTug, type SecondTug } from './towingSecondTugModel';

vi.mock('../fleet/vesselGear', () => ({ fetchVesselGear: vi.fn(), downloadVesselProfile: vi.fn() }));
vi.mock('./towingPlanAssets', () => ({ loadTowingAssets: vi.fn() }));
vi.mock('./towingPlanQueries', async load => ({
  ...await load<typeof import('./towingPlanQueries')>(), fetchTowingPlanVessels: vi.fn(), fetchTowingPlanInventory: vi.fn(),
}));
vi.mock('./towingPlanDrawing', () => ({ makeTowingDrawing: vi.fn() }));
vi.mock('./towingPlanAnnexes', () => ({ assembleTowingPlanParts: vi.fn(), assembleTowingPlanPdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])) }));

const client = {} as SupabaseClient;
const main: LiftingVessel = {
  id: 2, company_id: 7, name: 'LE ROZEL', acronym: 'RZL', registration_number: '', call_sign: '', registration_port: '',
};
const suroit = { ...main, id: 3, name: 'SUROÎT', length_overall: '22,4 m' };
const landemer = { ...main, id: 5, name: 'LANDEMER' };
const fleet = [landemer, main, suroit];
const planPath = '3/00481333-f8c5-4948-abb2-b065fbb31b33.png';
const profilePath = '3/36e48cfc-3810-4a2d-bcee-85a08e021d88.jpg';
const generic: SecondTug = { kind: 'generic', name: 'Second', side: 'port', offset: 0, lengthM: 27, beamM: 10 };
const second: SecondTug = { ...generic, kind: 'fleet', name: 'SUROIT', id: 3, planPath, profilePath };
const vessel = { vessel: main, items: [], entries: [], latestInspection: null };
const draft = (secondTug?: SecondTug): TowingDraft => ({ ...newTowingPlan(main.name), secondTug });
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (value: string) => change('Deuxième remorqueur', value);

function mount(initial?: SecondTug) {
  const update = vi.fn();
  const vessels = [...fleet, { ...main, id: 10, company_id: 10 }, { ...main, id: 11, active: false }];
  function Editor() {
    const [plan, setPlan] = useState(draft(initial));
    return <TowingSecondTug client={client} vesselId={main.id} vessels={vessels} plan={plan} disabled={false}
      hasDrawing={plan.secondTug?.kind === 'fleet'} onChange={secondTug => { update(secondTug); setPlan({ ...plan, secondTug }); }}/>;
  }
  render(<Editor/>);
  expect(fetchVesselGear).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Deuxième remorqueur', { selector: 'summary' }));
  return update;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchVesselGear).mockImplementation(async (_, id) => ({
    gear: [], planPath: id === 3 ? planPath : undefined, profilePath: id === 3 ? profilePath : undefined,
  }));
  vi.mocked(fetchTowingPlanVessels).mockResolvedValue(fleet);
  vi.mocked(fetchTowingPlanInventory).mockResolvedValue(vessel);
  vi.mocked(loadTowingAssets).mockResolvedValue({});
});

describe('Deuxième remorqueur', () => {
  it('renomme, dimensionne et positionne le générique sans charger de fichiers', async () => {
    const update = mount();
    choose('generic');
    change('Nom du deuxième remorqueur', '  ABEILLE 2  ');
    change('Longueur du deuxième remorqueur (m)', '30');
    change('Largeur du deuxième remorqueur (m)', '10.5');
    change('Décalage du deuxième remorqueur', '-40');
    change('Orientation du deuxième remorqueur', '180');
    change('Côté du deuxième remorqueur', 'starboard');
    const tug = update.mock.lastCall?.[0];
    expect(tug).toEqual({ kind: 'generic', name: 'ABEILLE 2', side: 'starboard', offset: -40, orientation: 180, lengthM: 30, beamM: 10.5 });
    expect(readTowingPlan(JSON.parse(JSON.stringify(draft(tug))), main.name).secondTug).toEqual(tug);
    expect(needsDrawingFiles(draft(tug))).toBe(false);
    expect(drawingKey(draft(tug))).toBe(drawingKey(draft()));
    expect(loadTowingAssets).not.toHaveBeenCalled();
    choose('');
    expect(update).toHaveBeenLastCalledWith(undefined);
    await waitFor(() => expect(screen.queryByText('Chargement des fiches de la flotte…')).not.toBeInTheDocument());
  });

  it('permet de mettre les deux navires à l’échelle même sans remorqué ni quai', () => {
    const onChange = vi.fn();
    const tools = (plan: TowingDraft) => <>
      <TowingPositionTools plan={plan} disabled={false} onChange={onChange}/>
      <TowingQuayTools plan={plan} disabled={false} onChange={onChange}/>
    </>;
    const { rerender } = render(tools(draft(generic)));
    change('Longueur du remorqueur (m)', '21.5');
    expect(onChange).toHaveBeenLastCalledWith({ tugLengthM: 21.5 });
    const quay = { side: 'port', spacingM: 8 } as const;
    rerender(tools({ ...draft(generic), layout: { tugLengthM: 21.5, quay } }));
    expect(screen.getByLabelText('Longueur du remorqueur (m)')).toHaveValue(21.5);
    rerender(tools({ ...draft(generic), layout: { tugLengthM: 21.5, quay: { ...quay, hidden: true } } }));
    expect(screen.getByLabelText('Longueur du remorqueur (m)')).toBeVisible();
  });

  it('propose les autres remorqueurs actifs de la même flotte, par longueur décroissante', async () => {
    const update = mount();
    await waitFor(() => expect(screen.getByRole('option', { name: suroit.name })).toBeEnabled());
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([
      'Aucun', 'Générique · Remorqueur portuaire', suroit.name, landemer.name,
    ]);
    choose('3');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'fleet', id: 3, name: 'SUROIT', lengthM: 22.4, orientation: 180, planPath, profilePath,
    }));
    expect(screen.queryByLabelText('Nom du deuxième remorqueur')).not.toBeInTheDocument();
    choose('5');
    expect(screen.getByRole('button', { name: 'Ajouter LANDEMER' })).toBeDisabled();
    change('Longueur du deuxième remorqueur (m)', '20.1');
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter LANDEMER' }));
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ id: 5, name: 'LANDEMER', lengthM: 20.1 }));
  });

  it('attend une action explicite pour remplacer les chemins d’une ancienne version', async () => {
    const update = mount({ ...second, planPath: undefined });
    fireEvent.click(await screen.findByText('Actualiser les dessins de SUROIT'));
    expect(update).toHaveBeenCalledExactlyOnceWith(second);
  });

  it('permet de récupérer une fiche indisponible', async () => {
    vi.mocked(fetchVesselGear).mockRejectedValueOnce(new Error('indisponible'));
    mount();
    await screen.findByRole('alert');
    expect(screen.getByRole('option', { name: suroit.name })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(screen.getByRole('option', { name: suroit.name })).toBeEnabled());
  });

  it.each([
    { ...generic, name: ' ' }, { ...generic, kind: 'bogus' }, { ...generic, id: 3 }, { ...generic, side: 'other' },
    { ...generic, offset: 101 }, { ...generic, offset: -101 }, { ...generic, orientation: 90 }, { ...generic, beamM: 99 },
    { ...generic, lengthM: 0 }, { ...generic, lengthM: '20' }, { ...second, planPath: '3/../test.png' },
    { ...second, id: 4 }, { ...second, id: undefined }, { ...generic, profilePath },
  ])('refuse une configuration de deuxième remorqueur incorrecte %#', invalid => {
    expect(isSecondTug(invalid)).toBe(false);
    expect(() => readTowingPlan({ ...draft(), secondTug: invalid }, main.name)).toThrow(/format/);
  });
});

describe('Sources du deuxième remorqueur', () => {
  const drawing = new Uint8Array([1]);
  const profile = new Uint8Array([2]);

  it('récupère les deux images privées de la version et les transmet à l’export', async () => {
    const plan = draft(second);
    expect(needsDrawingFiles(plan)).toBe(true);
    expect(drawingKey(plan)).not.toBe(drawingKey(draft()));
    expect(drawingKey(plan)).toBe(drawingKey(draft({ ...second, offset: 20 })));
    vi.mocked(downloadVesselProfile).mockImplementation(async (_, id, path) => {
      expect(id).toBe(3);
      return path === planPath ? drawing : profile;
    });
    const files = await planFiles(client, main, plan, {});
    expect(files).toMatchObject({ secondDrawing: drawing, secondProfileImage: profile });
    expect(loadTowingAssets).not.toHaveBeenCalled();
    await exportTowingPlan(client, plan, vessel, files, 'pdf');
    expect(vi.mocked(makeTowingDrawing).mock.lastCall?.slice(7, 9)).toEqual([drawing, profile]);
    await expect(exportTowingPlan(client, plan, vessel, { ...files, secondProfileImage: drawing }, 'pdf')).rejects.toThrow('deuxième remorqueur');
  });

  it('utilise le dessin partagé en l’absence de plan dans la fiche et respecte l’annexe principale', async () => {
    const plan = draft({ ...second, planPath: undefined, profilePath: undefined });
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing, apave: drawing });
    const files = await planFiles(client, main, plan, { apave: profile });
    expect(files.secondDrawing).toEqual(drawing);
    expect(files.apave).toEqual(profile);
    expect(loadTowingAssets).toHaveBeenCalledWith(client, second.id);
    expect(downloadVesselProfile).not.toHaveBeenCalled();
  });

  it('refuse les doublons et interrompt l’export d’un remorqueur devenu indisponible', async () => {
    await expect(planFiles(client, main, draft({ ...second, id: main.id }), {})).rejects.toThrow('deux remorqueurs différents');
    vi.mocked(fetchTowingPlanVessels).mockResolvedValue([main]);
    await expect(exportTowingPlan(client, draft(second), vessel, {}, 'pdf')).rejects.toThrow('deuxième remorqueur');
    expect(downloadVesselProfile).not.toHaveBeenCalled();
  });
});
