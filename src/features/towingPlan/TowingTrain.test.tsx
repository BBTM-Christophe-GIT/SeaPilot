import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { marker, newTowingPlan, readTowingPlan, symbols, type Marker, type TowingDraft } from './towingPlanModel';
import { junctionShackle } from './towingJunction';
import { SymbolDesignContext } from './towingSymbolCatalog';
import { TowingTrain } from './TowingTrain';

const cableImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC';

const button = (name: string | RegExp) => screen.getByRole('button', { name });

function interactiveTrain(initial: TowingDraft, disabled = false) {
  let latest = initial;
  function Train() {
    const [plan, setPlan] = useState(initial);
    return <TowingTrain plan={plan} items={[]} disabled={disabled} settings={{}} change={patch => {
      latest = { ...plan, ...patch };
      setPlan(latest);
    }}/>;
  }
  render(<Train/>);
  return () => readTowingPlan(latest, initial.vessel);
}

it('déplace le premier repère au clavier avec ses matériels sans déplacer le treuil ni modifier les autres lignes', async () => {
  const user = userEvent.setup();
  const wire: Marker = { ...marker('wire'), details: 'Détail conservé', items: [
    { id: 21, service: 2, assignment: 4, reference: 'R21', kind: 'towing', swl: '2 t', description: 'Remorque' },
  ] };
  const markers = [wire, marker('line'), marker('hook'), marker('winch')];
  const extraLines = [[marker('chain')]];
  const otherLayout = { tug: { x: 45, y: 25 }, rise: 3 };
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers, extraLines,
    layout: { lines: [{ divisions: [0.3, 0.6] }, otherLayout] } });

  expect(button('Monter le repère 01')).toBeDisabled();
  expect(button('Descendre le repère 03')).toBeDisabled();
  expect(button('Monter le repère 04')).toBeDisabled();
  expect(button('Supprimer le repère 04')).toBeDisabled();
  button('Descendre le repère 01').focus();
  await user.keyboard('{Enter}');
  expect(button('Descendre le repère 02')).toHaveFocus();
  expect(plan().markers).toEqual([markers[1], wire, markers[2], markers[3]]);
  expect(plan().extraLines).toEqual(extraLines);
  expect(plan().layout?.lines?.[1]).toEqual(otherLayout);
  expect(plan().layout?.lines?.[0].divisions).toBeUndefined();
  fireEvent.click(button('Monter le repère 02'));
  expect(plan().markers).toEqual(markers);
  expect(button(/01.*Câble acier/)).toHaveFocus();
});

it('garde la patte d’oie en tête et confirme le retrait de ses seules manilles de brin', () => {
  const markers = [marker('bridle'), junctionShackle('port'), junctionShackle('starboard'),
    marker('plate'), junctionShackle(), marker('wire'), marker('winch')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers, extraLines: [[marker('line')]],
    layout: { lines: [{ angle: 54, divisions: [0.5] }, { rise: 2 }] } });
  expect(button('Descendre le repère 01')).toBeDisabled();
  expect(button('Descendre le repère 02')).toBeDisabled();
  expect(button('Monter le repère 03')).toBeDisabled();
  expect(button('Monter le repère 04')).toBeDisabled();
  fireEvent.click(button('Supprimer le repère 01'));
  expect(screen.getByRole('dialog')).toHaveTextContent('Les deux manilles de brin associées seront également retirées');
  fireEvent.click(button('Annuler'));
  expect(plan().markers).toEqual(markers);
  fireEvent.click(button('Supprimer le repère 01'));
  fireEvent.click(button('Supprimer le repère'));
  expect(plan().markers).toEqual(markers.slice(3));
  expect(plan().layout?.lines?.[0].angle).toBeUndefined();
  expect(plan().layout?.lines?.[1]).toEqual({ rise: 2 });
  expect(button(/05.*Cordage/)).toBeVisible();
});

it('conserve le dernier repère principal et passe par la confirmation de ligne pour le dernier repère secondaire', () => {
  const markers = [marker('bridle'), junctionShackle('port'), junctionShackle('starboard'), marker('winch')];
  const other = [marker('chain'), marker('hook')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers, extraLines: [[marker('line')], other],
    layout: { lines: [{ angle: 30 }, { rise: 2 }, { rise: 5 }] } });
  expect(button('Supprimer le repère 01')).toBeDisabled();
  fireEvent.click(button('Supprimer le repère 02'));
  fireEvent.click(button('Supprimer le repère'));
  expect(plan().markers).toEqual([markers[0], markers[2], markers[3]]);
  expect(button('Supprimer la ligne 2')).toBeEnabled();
  fireEvent.click(button('Supprimer le repère 04'));
  expect(screen.getByRole('dialog', { name: 'Supprimer la ligne 2 ?' })).toHaveTextContent('La ligne deviendra vide');
  fireEvent.click(button('Supprimer la ligne'));
  expect(plan().extraLines).toEqual([other]);
  expect(plan().layout?.lines).toEqual([{ angle: 30 }, { rise: 5 }]);
  fireEvent.click(button('Descendre le repère 04'));
  expect(plan().extraLines).toEqual([[other[1], other[0]]]);
  fireEvent.click(button('Supprimer le repère 04'));
  fireEvent.click(button('Supprimer le repère'));
  expect(plan().extraLines).toEqual([[other[0]]]);
});

it('applique aussi les limites de déplacement et de retrait dans la fiche d’un repère', () => {
  const markers = [marker('line'), marker('wire'), marker('winch')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers });
  fireEvent.click(button(/01.*Cordage/));
  fireEvent.click(button('Reculer le repère'));
  expect(button('Reculer le repère')).toBeDisabled();
  expect(within(screen.getByLabelText('Symbole')).queryByRole('option', { name: 'Patte d’oie' })).not.toBeInTheDocument();
  fireEvent.click(button('Appliquer'));
  expect(plan().markers).toEqual([markers[1], markers[0], markers[2]]);
  fireEvent.click(button('Supprimer le repère 01'));
  fireEvent.click(button('Supprimer le repère'));
  expect(button('Supprimer le repère 01')).toBeDisabled();
  fireEvent.click(button(/01.*Cordage/));
  expect(screen.queryByRole('button', { name: 'Retirer du plan' })).not.toBeInTheDocument();
});

it('désactive les actions de la carte quand le plan ne peut pas être modifié', () => {
  interactiveTrain(newTowingPlan('LE ROZEL'), true);
  for (const action of ['Monter', 'Descendre', 'Supprimer']) expect(button(action + ' le repère 03')).toBeDisabled();
});

it.each(['line', 'dyneema', 'dyneema_eye', 'wire', 'chain'] as const)('conserve la longueur du %s sur son repère et dans une version enregistrée', symbol => {
  const markers = [marker(symbol), marker('winch')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers });
  fireEvent.click(button(/^01/));
  const field = screen.getByLabelText('Longueur (m)');
  expect(field).toHaveValue('');
  fireEvent.change(field, { target: { value: '12,75' } });
  fireEvent.click(button('Appliquer'));
  expect(plan().markers[0].lengthM).toBe(12.75);
  expect(button(/^01/)).toHaveTextContent('12,75 m');
  fireEvent.click(button(/^01/));
  expect(screen.getByLabelText('Longueur (m)')).toHaveValue('12,75');
  fireEvent.change(screen.getByLabelText('Longueur (m)'), { target: { value: '' } });
  fireEvent.click(button('Appliquer'));
  expect(plan().markers[0].lengthM).toBeUndefined();
});

it('bloque les mesures invalides et retire la longueur si le repère devient une pièce rigide', () => {
  const markers = [{ ...marker('wire'), lengthM: 32 }, marker('winch')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers });
  fireEvent.click(button(/^01/));
  const field = screen.getByLabelText('Longueur (m)');
  for (const value of ['0', '-1', '12 m', '1e3', '100000.1', '0,0']) {
    fireEvent.change(field, { target: { value } });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(button('Appliquer')).toBeDisabled();
  }
  fireEvent.change(field, { target: { value: '100000' } });
  expect(button('Appliquer')).toBeEnabled();
  for (const value of ['hook', 'plate', 'shackle']) {
    fireEvent.change(screen.getByLabelText('Symbole'), { target: { value } });
    expect(screen.queryByLabelText('Longueur (m)')).not.toBeInTheDocument();
  }
  fireEvent.click(button('Appliquer'));
  expect(plan().markers[0].lengthM).toBeUndefined();
  fireEvent.click(button(/^02/));
  expect(screen.queryByLabelText('Longueur (m)')).not.toBeInTheDocument();
});

it('partage la longueur de sortie avec le repère et réactive le calcul lors de la modification des dimensions de la patte d’oie', () => {
  const markers = [marker('bridle'), marker('wire'), marker('winch')];
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), markers, layout: { lines: [{ angle: 90 }] } });
  fireEvent.click(button('Assembler la patte d’oie · Ligne 1'));
  const field = screen.getByLabelText('Longueur de la liaison en sortie (m)');
  fireEvent.change(field, { target: { value: '0' } });
  expect(button('Appliquer l’assemblage')).toBeDisabled();
  fireEvent.change(field, { target: { value: '60.5' } });
  fireEvent.change(screen.getByLabelText('Longueur de chaque brin (m)'), { target: { value: '15' } });
  fireEvent.change(screen.getByLabelText('Écartement des points de connexion (m)'), { target: { value: '12' } });
  fireEvent.click(button('Appliquer l’assemblage'));
  expect(plan().markers[1].lengthM).toBe(60.5);
  expect(plan().layout?.lines?.[0].angle).toBeUndefined();
  expect(button(/^01/)).toHaveTextContent('2 × 15 m');
  expect(button(/^01/)).toHaveTextContent('47,16°');
  fireEvent.click(button(/^02/));
  expect(screen.getByLabelText('Longueur (m)')).toHaveValue('60,5');
  fireEvent.change(screen.getByLabelText('Longueur (m)'), { target: { value: '80' } });
  fireEvent.click(button('Appliquer'));
  fireEvent.click(button('Assembler la patte d’oie · Ligne 1'));
  expect(screen.getByLabelText('Longueur de la liaison en sortie (m)')).toHaveValue('80');
  fireEvent.change(screen.getByLabelText('Liaison en sortie'), { target: { value: '' } });
  expect(screen.queryByLabelText('Longueur de la liaison en sortie (m)')).not.toBeInTheDocument();
  expect(button('Appliquer l’assemblage')).toBeEnabled();
});

it('partage la longueur des deux brins entre le repère et la fenêtre d’assemblage', () => {
  const plan = interactiveTrain(newTowingPlan('LE ROZEL'));
  fireEvent.click(button('Assembler la patte d’oie · Ligne 1'));
  const apply = button('Appliquer l’assemblage');
  fireEvent.change(screen.getByLabelText('Longueur de chaque brin (m)'), { target: { value: '12,5' } });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Écartement des points de connexion (m)'), { target: { value: '12,5' } });
  expect(screen.getByRole('dialog')).toHaveTextContent('Angle inclus · 60°');
  fireEvent.click(apply);
  expect(plan().markers[0].bridle).toMatchObject({ port: 12.5, starboard: 12.5, spacing: 12.5 });
  fireEvent.click(button(/01.*Patte d’oie/));
  expect(screen.getByLabelText('Longueur de chaque brin (m)')).toHaveValue('12,5');
  fireEvent.change(screen.getByLabelText('Longueur de chaque brin (m)'), { target: { value: '8' } });
  fireEvent.click(button('Appliquer'));
  expect(plan().markers[0].bridle).toMatchObject({ port: 8, starboard: 8, spacing: 12.5 });
});

function renderTrain(markers: Marker[]) {
  const plan = { ...newTowingPlan('LE ROZEL'), markers };
  const change = vi.fn<(patch: Partial<TowingDraft>) => void>();
  render(<SymbolDesignContext.Provider value={{
    wire: { label: 'Acier galvanisé', image: cableImage }, line: { label: 'Aussière' }, dyneema: { label: 'Tresse HMPE' },
    shackle: { label: 'Maillon' }, plate: { label: 'Plaque à trois trous' },
  }}>
    <TowingTrain plan={plan} items={[]} disabled={false} settings={{}} change={change}/>
  </SymbolDesignContext.Provider>);
  return () => change.mock.calls.at(-1)?.[0].markers;
}

it('affiche le nom du catalogue et conserve le nom standard à l’enregistrement du repère', () => {
  const saved = renderTrain([marker('line'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Aussière/ }));
  const name = screen.getByLabelText('Nom du repère');
  const selector = screen.getByLabelText('Symbole');
  expect(name).toHaveValue('Aussière');
  expect(within(selector).getByRole('option', { selected: true })).toHaveTextContent('Automatique · Aussière');
  fireEvent.change(selector, { target: { value: 'wire' } });
  expect(name).toHaveValue('Acier galvanisé');
  expect(screen.getByRole('dialog').querySelector('svg image')).toHaveAttribute('href', cableImage);
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'wire', name: symbols.wire });
});

it('reconnaît le nom automatique des anciens câbles au changement de symbole', () => {
  const saved = renderTrain([marker('wire', 'Câble'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Acier galvanisé/ }));
  fireEvent.change(screen.getByLabelText('Symbole'), { target: { value: 'line' } });
  expect(screen.getByLabelText('Nom du repère')).toHaveValue('Aussière');
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'line', name: symbols.line });
});

it('préserve les noms libres et les modifications locales lors du changement de symbole', () => {
  const saved = renderTrain([marker('wire', 'Remorque de secours'), marker('winch')]);
  fireEvent.click(screen.getByRole('button', { name: /01.*Remorque de secours/ }));
  const name = screen.getByLabelText('Nom du repère');
  const selector = screen.getByLabelText('Symbole');
  fireEvent.change(selector, { target: { value: 'line' } });
  expect(name).toHaveValue('Remorque de secours');
  fireEvent.change(name, { target: { value: 'Remorque courte' } });
  fireEvent.change(selector, { target: { value: 'dyneema' } });
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
  expect(saved()?.[0]).toMatchObject({ symbol: 'dyneema', name: 'Remorque courte' });
});

it('reprend le catalogue dans l’assemblage sans figer ses libellés dans les données du plan', () => {
  const saved = renderTrain([marker('bridle'), marker('winch')]);
  const assemble = screen.getByRole('button', { name: 'Assembler la patte d’oie · Ligne 1' });
  expect(assemble).toHaveTextContent('Assembler la patte d’oie');
  fireEvent.click(assemble);
  expect(screen.getByRole('dialog', { name: 'Assembler la patte d’oie' })).toBeVisible();
  for (const label of ['Type du brin bâbord', 'Type du brin tribord', 'Liaison en sortie']) {
    const selector = screen.getByLabelText(label);
    expect(within(selector).getByRole('option', { name: 'Tresse HMPE' })).toHaveValue('dyneema');
    fireEvent.change(selector, { target: { value: 'dyneema' } });
  }
  fireEvent.click(screen.getByLabelText('Maillon bâbord'));
  fireEvent.click(screen.getByLabelText(/Identifier la plaque · Plaque à trois trous/));
  fireEvent.click(screen.getByLabelText('Maillon de sortie'));
  fireEvent.click(screen.getByRole('button', { name: 'Appliquer l’assemblage' }));
  expect(saved()?.[0].legSymbols).toEqual(['dyneema', 'dyneema']);
  expect(saved()?.map(row => row.name)).toEqual([
    symbols.bridle, 'Manille bâbord', symbols.plate, 'Manille de sortie', symbols.dyneema, symbols.winch,
  ]);
});

it('insère et supprime les lignes du premier navire sans transférer les ancrages du deuxième', () => {
  const secondTrain = [marker('dyneema'), marker('winch')];
  const anchor = { single: { x: 90, y: 33 }, singleSide: { x: 60, y: 78 } };
  const plan = interactiveTrain({ ...newTowingPlan('LE ROZEL'), secondTrain,
    secondTug: { kind: 'generic', name: 'ASSISTANT', side: 'port', lengthM: 25, beamM: 9, offset: 0 },
    layout: { lines: [{}, anchor] } });
  fireEvent.click(button('Ajouter une ligne'));
  fireEvent.click(button('Appliquer'));
  expect(plan().secondTrain).toEqual(secondTrain);
  expect(plan().extraLines).toHaveLength(1);
  expect(plan().layout?.lines).toEqual([{}, {}, anchor]);
  expect(button('Supprimer le repère 08')).toBeDisabled();
  fireEvent.click(button('Supprimer la ligne 2'));
  fireEvent.click(button('Supprimer la ligne'));
  expect(plan().layout?.lines).toEqual([{}, anchor]);
  expect(button('Supprimer le repère 07')).toBeDisabled();
  fireEvent.click(button('Ajouter un repère à la ligne 2'));
  fireEvent.change(screen.getByLabelText('Symbole'), { target: { value: 'wire' } });
  fireEvent.click(button('Appliquer'));
  expect(plan().secondTrain?.map(row => row.symbol)).toEqual(['dyneema', 'wire', 'winch']);
  expect(plan().markers).toEqual(newTowingPlan('LE ROZEL').markers);
  expect(plan().layout?.lines?.[1]).toMatchObject(anchor);
  fireEvent.click(button('Supprimer le deuxième train'));
  fireEvent.click(button('Supprimer la ligne'));
  expect(plan().secondTrain).toBeUndefined();
  expect(plan().secondTug?.name).toBe('ASSISTANT');
  expect(plan().layout?.lines).toEqual([{}]);
});
