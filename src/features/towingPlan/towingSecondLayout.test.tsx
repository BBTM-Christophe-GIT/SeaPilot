import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TowingLayoutEditor } from './TowingLayoutEditor';
import { TowingLayoutPaper } from './TowingLayoutPaper';
import { connectionAnchor, imagePoint, rail, sheetLayout, sheetPoint, type Frame } from './towingLayout';
import { marker, newTowingPlan, readTowingPlan, type PlanLayout, type TowingDraft } from './towingPlanModel';

vi.mock('./TowingLayoutPaper', () => ({ TowingLayoutPaper: vi.fn(() => null) }));

const ratios = { tug: .32, side: .35, target: .3, targetSide: .13 };
const target = {
  kind: 'towed', name: 'Chaland', id: 8, rotation: 0, x: 45, y: 134, lengthOverallM: 44,
  path: '8/a41344a2-a9f1-4ae3-9059-f48864852c0a.png',
  profilePath: '8/f8eb47d1-1abf-46a9-9b2c-7f24a400b307.jpg',
} as const;
const tug = { kind: 'generic', name: 'Assistant', side: 'port', offset: 0, lengthM: 28, beamM: 11 } as const;

function draft(layout: PlanLayout = {}): TowingDraft {
  return {
    ...newTowingPlan('LE ROZEL'), target, profilePath: 'profil.png', view: 'both',
    layout: { tugLengthM: 25, ...layout }, secondTug: tug, secondTrain: [
      marker('bridle'), { ...marker('shackle'), junction: 'shackle' }, marker('wire'), marker('winch'),
    ],
  };
}

const top = (f: Frame) => f.y - f.h * (.5 - (f.margin?.top ?? 0));
const bottom = (f: Frame) => f.y + f.h * (.5 - (f.margin?.bottom ?? 0));
const left = (f: Frame) => f.x - f.w * (.5 - (f.margin?.left ?? 0));
const right = (f: Frame) => f.x + f.w * (.5 - (f.margin?.right ?? 0));

describe('Formation avec un train par remorqueur', () => {
  it.each(['port', 'starboard'] as const)('dispose le deuxième train à %s sans renuméroter les autres lignes', side => {
    const plan = draft({ lines: [{}, {}, {}, {
      tug: { x: 22, y: 30 }, tugSide: { x: 67, y: 75 }, port: { x: 60, y: 12 }, plateOffset: 4,
    }] });
    plan.extraLines = [[marker('line')], [marker('chain')]];
    for (const offset of [-100, 0, 100]) {
      plan.secondTug = { ...tug, side, offset, orientation: 180 };
      const margin = { top: .07, bottom: .1, left: .03, right: .12 };
      const sheet = sheetLayout(plan, { ...ratios, secondMargin: margin, secondSideMargin: margin });
      for (const view of [sheet.main, sheet.upper!]) {
        const { second, lanes, tow } = view;
        const lane = lanes[3];
        expect(lanes.map(l => l.second)).toEqual([false, false, false, true]);
        expect(lane.rows).toBe(plan.secondTrain);
        expect(lane.settings).toBe(plan.layout!.lines![3]);
        expect(lane.winch).toEqual(sheetPoint(second!, view.profile ? lane.settings.tugSide! : lane.settings.tug!));
        expect(rail(lane, view.end, false).sequence.map(row => row.symbol)).toEqual(['wire']);
        expect(right(tow!)).toBeLessThan(view.left);
        expect(view.end - view.left).toBeGreaterThan(145);
        expect(view.end).toBeLessThan(left(second!));
        expect(view.end).toBeLessThan(left(view.tug!));
        expect(right(second!)).toBeLessThan(405);
        const upper = side === 'port' ? second! : view.tug!;
        const lower = side === 'port' ? view.tug! : second!;
        expect(bottom(upper)).toBeLessThan(top(lower));
        expect(top(upper)).toBeGreaterThanOrEqual(view.profile ? 46 : 94);
        expect(bottom(lower)).toBeLessThanOrEqual(view.profile ? 95 : 195);
        expect(lane.y < lanes[0].y).toBe(side === 'port');
        expect(new Set(lanes.map(l => l.y)).size).toBe(4);
        if (!view.profile) expect(imagePoint(tow!, connectionAnchor(tow!, view, lane, 'port', false))).toEqual(lane.settings.port);
      }
    }
  });

  it('sépare les ancrages de l’assistant si seul le profil du premier remorqueur est affiché', () => {
    const plan = draft({ targetView: 'both', lines: [{}, { tug: { x: 30, y: 30 }, tugSide: { x: 80, y: 80 } }] });
    plan.view = 'profile';
    const { main, upper } = sheetLayout(plan, ratios);
    expect(main.tug).toBeUndefined();
    expect(main.profile).toBe(false);
    expect(main.lanes[1].winch).toEqual(sheetPoint(main.second!, { x: 30, y: 30 }));
    expect(upper!.lanes[1].winch).toEqual(sheetPoint(upper!.second!, { x: 80, y: 80 }));
  });

  it('conserve les deux treuils au-delà du détail et aligne les trois ponts à quai en profil', () => {
    const sheet = sheetLayout(draft({ quay: { side: 'starboard', spacingM: 12 } }), ratios);
    const profile = sheet.upper!;
    expect(profile.end).toBeLessThan(left(profile.second!));
    expect(right(profile.second!)).toBeLessThan(left(profile.tug!));
    expect(sheetPoint(profile.second!, { x: 50, y: 65 }).y).toBeCloseTo(profile.deck!);
    expect(sheetPoint(profile.tug!, { x: 50, y: 65 }).y).toBeCloseTo(profile.deck!);
    expect(profile.tow!.y).toBeCloseTo(profile.deck!);
  });

  it.each([{ alongside: 'starboard' }, { push: { contact: true, gapM: 5 } }] as PlanLayout[])(
    'choisit le bord du deuxième remorqueur pour les connexions rapprochées %j', layout => {
      const { main } = sheetLayout(draft(layout), ratios);
      const tow = main.tow!, lane = main.lanes[1];
      const a = connectionAnchor(tow, main, lane, 'port', false);
      const b = connectionAnchor(tow, main, lane, 'starboard', false);
      expect(lane.winch.y).toBeLessThan(a.y);
      expect(a.y).toBeLessThan(tow.y);
      expect(b.y).toBe(a.y);
      expect(b.x).toBeGreaterThan(a.x);
      expect(main.lanes[0].winch.y).toBeGreaterThan(b.y);
    });
});

const current = () => vi.mocked(TowingLayoutPaper).mock.lastCall![0].plan;
const button = (name: string) => screen.getByRole('button', { name });
const selectSecond = () => fireEvent.change(screen.getByLabelText('Ligne à régler'), { target: { value: '1' } });
function Editor({ initial }: { initial: TowingDraft }) {
  const [plan, setPlan] = useState(initial);
  return <TowingLayoutEditor plan={plan} assets={{}} disabled={false} onChange={patch => setPlan({ ...plan, ...patch })}
    onSelectGear={vi.fn()} onValidityChange={vi.fn()}/>;
}

describe('Poignées du deuxième train', () => {
  it('règle les deux connexions en plan, leur projection commune et les treuils, puis réinitialise seulement le profil sélectionné', async () => {
    const first = { tug: { x: 45, y: 50 }, portSide: { x: 90, y: 25 } };
    const plan = draft({ lines: [first] });
    render(<Editor initial={plan}/>);
    await screen.findByRole('button', { name: 'Déplacer · Vue en plan · Remorqueur · LE ROZEL' });
    selectSecond();
    expect(screen.getByRole('option', { name: 'Ligne 2 · Assistant' })).toBeVisible();
    for (const name of ['Vue en plan · Remorqué · Bâbord', 'Vue en plan · Remorqué · Tribord',
      'Vue en plan · Remorqueur · Assistant', 'Vue de profil · Remorqueur · Assistant', 'Vue de profil · Remorqué · Patte d’oie']) {
      const pin = button('Déplacer · ' + name);
      fireEvent.focus(pin);
      const x = pin.style.left;
      fireEvent.keyDown(pin, { key: 'ArrowLeft', shiftKey: true });
      expect(pin.style.left).not.toEqual(x);
    }
    const saved = readTowingPlan(JSON.parse(JSON.stringify(current())), plan.vessel);
    const [main, second] = saved.layout!.lines!;
    expect(main).toEqual(first);
    expect(second.portSide).toEqual(second.starboardSide);
    expect(second.port).not.toEqual(second.starboard);
    expect(second.tug).toBeDefined();
    expect(second.tugSide).toBeDefined();
    fireEvent.click(button('Rétablir les connexions de cette vue'));
    expect(current().layout!.lines).toEqual([first, { port: second.port, starboard: second.starboard, tug: second.tug }]);
    fireEvent.click(button('Train de remorque'));
    fireEvent.keyDown(button('Déplacer · Manille de jonction'), { key: 'ArrowRight', shiftKey: true });
    expect(current().layout!.lines![1].plateOffset).toBeCloseTo(2);
    fireEvent.change(screen.getByLabelText('Longueur des brins (m)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Écartement (m)'), { target: { value: '10' } });
    expect(current().secondTrain![0].bridle).toMatchObject({ port: 12, starboard: 12, spacing: 10 });
    expect(current().markers).toEqual(plan.markers);
  });

  it('déplace à la souris la connexion de profil agrandie sans déplacer le point en plan', async () => {
    const port = { x: 90, y: 30 };
    const plan = draft({ lines: [{}, { port, portSide: { x: 85, y: 40 } }] });
    render(<Editor initial={plan}/>);
    await screen.findByRole('button', { name: 'Déplacer · Vue en plan · Remorqueur · LE ROZEL' });
    selectSecond();
    fireEvent.click(button('Agrandir le profil'));
    const pin = button('Déplacer · Vue de profil · Remorqué · Patte d’oie');
    const panel = pin.parentElement!;
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 2400, 960));
    pin.setPointerCapture = vi.fn();
    const pointer = { pointerId: 7, isPrimary: true, clientX: 1800, clientY: 100, button: 0 };
    fireEvent.pointerDown(pin, pointer);
    fireEvent.pointerMove(pin, { ...pointer, clientX: 1780 });
    expect(pin.setPointerCapture).toHaveBeenCalledWith(7);
    const [main, second] = current().layout!.lines!;
    expect(main).toEqual({});
    expect(second.portSide!.x).toBeLessThan(85);
    expect(second.portSide!.y).toBe(40);
    expect(second.starboardSide).toEqual(second.portSide);
    expect(second.port).toEqual(port);
  });

  it('ouvre directement les connexions du second train en pousseur, avec une ligne simple', async () => {
    const plan = draft({ push: { contact: true, gapM: 5 } });
    plan.secondTrain = [marker('line'), marker('winch')];
    render(<Editor initial={plan}/>);
    fireEvent.click(button('Connexions'));
    const pin = await screen.findByRole('button', { name: 'Déplacer · Vue de profil · Remorqué' });
    expect(screen.getByLabelText('Ligne à régler')).toHaveValue('1');
    fireEvent.keyDown(pin, { key: 'ArrowLeft' });
    expect(current().layout!.lines![1].singleSide).toBeDefined();
    expect(current().layout!.lines![0]).toEqual({});
    expect(current().layout!.lines![1].single).toBeUndefined();
  });
});
