import { strengthLabels } from './towingStrengthLabels';
import { describe, expect, it } from 'vitest';
import { junctionConnector, junctionShackle } from './towingJunction';
import { marker, newTowingPlan, type Equipment, type Marker } from './towingPlanModel';
import { trainStrength } from './towingStrength';

function item(id: number, mbl?: string): Equipment {
  return { id, kind: 'towing', reference: 'R' + id, description: 'Essai', service: 1, assignment: 1, mbl, swl: '1 t' };
}

const winch = { ...marker('winch'), breaking: '2 tf' };
const tow = { ...marker('wire'), items: [item(10, '50 tf')] };
const plate = { ...marker('plate'), items: [item(11, '55 tf')] };

function bridle(spacing = 12): Marker {
  return {
    ...marker('bridle'), bridle: { port: 12, starboard: 12, spacing },
    items: [{ ...item(1, '10 tf'), bridleSide: 'port' }, { ...item(2, '15 tf'), bridleSide: 'starboard' }],
  };
}

describe('Résistance théorique d’une ligne en traction statique', () => {
  it('retient la MBL la plus basse en série, sans utiliser le frein du treuil ni les CMU', () => {
    const row = { ...marker('line'), items: [item(3, '35 tf'), item(4, '20 tf')] };
    expect(trainStrength([tow, row, winch])).toEqual({ tonnes: 20, weakest: 'Cordage · R4' });
    expect(trainStrength([tow])).toEqual({ tonnes: 50, weakest: 'Câble acier · R10' });
  });

  it('ne remplace pas une MBL du registre par une valeur manuelle supérieure', () => {
    expect(trainStrength([{ ...tow, breaking: '100 tf' }])).toEqual({ tonnes: 50, weakest: 'Câble acier · R10' });
    expect(trainStrength([{ ...tow, breaking: '25 tf' }])).toEqual({ tonnes: 25, weakest: 'Câble acier' });
  });

  it.each([
    ['7.5 tf', 7.5], ['4,6tf', 4.6], ['1\u202f200,045 tf', 1200.045],
    ['98,0665 kN', 10], ['1 000,5\u00a0kN', 1000.5 / 9.80665],
  ] as const)('accepte une résistance unitaire explicite « %s »', (breaking, expected) => {
    expect(trainStrength([{ ...marker('hook'), breaking }]).tonnes).toBeCloseTo(expected, 9);
  });

  it.each(['', '0 tf', '0,0 kN', '-3 tf', '1e6 tf', '2', '15 t', '10 kn', '8 m', '10 tf / 15 tf',
    '10 tf / pièce', '1 2 tf', '1,2.3 tf', 'CMU 12 tf', '5 tf env.', 'Infinity tf', '9'.repeat(310) + ' tf'])(
    'ne fournit aucune valeur pour « %s »', breaking => {
      const result = trainStrength([{ ...marker('hook'), breaking, capacity: '12 tf' }, tow]);
      expect(result.tonnes).toBeUndefined();
      expect(result.reason).toMatch(/MBL.*Croc/);
    },
  );

  it('ne confond pas une valeur globale avec la MBL manquante d’une des pièces', () => {
    const row = { ...marker('line'), items: [item(3, '11 tf'), item(4)], breaking: '10 tf' };
    expect(trainStrength([row]).reason).toMatch(/MBL manquante.*R4/);
    expect(trainStrength([{ ...row, items: [item(4)] }]).tonnes).toBe(10);
    expect(trainStrength([{ ...row, items: [item(4, '4,0 t')] }]).reason).toMatch(/tf ou kN.*R4/);
  });

  it('bloque les lignes vides, les points fixes seuls ou intermédiaires et les doublons', () => {
    expect(trainStrength([]).reason).toBeTruthy();
    expect(trainStrength([winch]).reason).toBeTruthy();
    expect(trainStrength([winch, tow]).reason).toMatch(/ordre/);
    expect(trainStrength([tow, tow]).reason).toMatch(/plusieurs fois.*R10/);
    expect(trainStrength([tow, bridle()]).reason).toMatch(/ordre/);
    expect(trainStrength([tow, junctionShackle('port')]).reason).toMatch(/ordre/);
  });
});

describe('Projection de la patte d’oie symétrique', () => {
  it('projette la résistance du brin le plus faible avec le demi-angle calculé des deux longueurs et de l’écartement', () => {
    const result = trainStrength([bridle(), plate, tow, winch]);
    expect(result.weakest).toBe('Brin bâbord · R1');
    expect(result.tonnes).toBeCloseTo(10 * Math.sqrt(3), 9); // angle inclus de 60°
    expect(trainStrength([bridle(12 * Math.sqrt(3)), plate, tow]).tonnes).toBeCloseTo(10, 9); // 120°
    expect(trainStrength([bridle(12 * Math.sqrt(2)), plate, tow]).tonnes).toBeCloseTo(10 * Math.sqrt(2), 9);
  });

  it('retrouve le côté d’un brin même si le matériel tribord est enregistré en premier', () => {
    const row = bridle();
    row.items.reverse();
    row.items[0].mbl = '9,80665 kN';
    const result = trainStrength([row, plate, tow]);
    expect(result.weakest).toBe('Brin tribord · R2');
    expect(result.tonnes).toBeCloseTo(Math.sqrt(3), 9);
  });

  it('projette les manilles des deux brins et garde en série la plaque, la manille de sortie et le câble', () => {
    const port = { ...junctionShackle('port'), breaking: '9 tf' };
    const starboard = { ...junctionShackle('starboard'), breaking: '8 tf' };
    const outlet = { ...junctionShackle(), breaking: '14 tf' };
    const rows = [bridle(), port, starboard, plate, outlet, tow];
    expect(trainStrength(rows).tonnes).toBeCloseTo(8 * Math.sqrt(3), 9);
    expect(trainStrength(rows).weakest).toBe('Manille tribord');
    port.breaking = '7 tf';
    expect(trainStrength(rows).tonnes).toBeCloseTo(7 * Math.sqrt(3), 9);
    outlet.breaking = '12 tf';
    expect(trainStrength(rows)).toEqual({ tonnes: 12, weakest: 'Manille de sortie' });
    expect(trainStrength([bridle(), { ...plate, breaking: '10 tf' }, tow]).tonnes).toBe(10);
    expect(trainStrength([bridle(), plate, { ...tow, breaking: '9 tf' }]).tonnes).toBe(9);
  });

  it('exige deux matériels distincts avec leur MBL et une affectation cohérente', () => {
    const row = bridle();
    const [a, b] = row.items;
    const run = (items: Equipment[], breaking = '') => trainStrength([{ ...row, items, breaking }, plate, tow]);
    expect(run([a], '8 tf').reason).toMatch(/chaque brin/);
    expect(run([a, b], '9 tf').reason).toMatch(/MBL globale/);
    expect(run([a, { ...b, mbl: undefined }]).reason).toMatch(/MBL manquante.*tribord.*R2/);
    expect(run([a, { ...b, bridleSide: 'port' }]).reason).toMatch(/affectation/);
    expect(run([a, { ...b, id: a.id }]).reason).toMatch(/plusieurs fois/);
  });

  it('exige la plaque représentée et la MBL de chaque accessoire choisi', () => {
    expect(trainStrength([bridle(), tow]).reason).toMatch(/plaque/);
    expect(trainStrength([bridle(), marker('plate'), tow]).reason).toMatch(/MBL manquante.*Plaque/);
    expect(trainStrength([bridle(), junctionShackle('port'), plate, tow]).reason).toMatch(/MBL manquante.*bâbord/);
  });

  it('ne transpose pas la MBL axiale d’une manille à la jonction des deux brins', () => {
    const connector = { ...junctionConnector('shackle'), items: [item(20, '16 tf')], breaking: '15 tf' };
    const outlet = { ...junctionShackle(), breaking: '9 tf' };
    const result = trainStrength([bridle(), connector, outlet, tow]);
    expect(result.tonnes).toBeUndefined();
    expect(result.reason).toMatch(/Manille de jonction.*deux brins/);
    expect(trainStrength([tow, connector]).reason).toMatch(/ordre/);
    expect(trainStrength([bridle(), plate, outlet, tow]).tonnes).toBe(9);
  });

  it('refuse la géométrie incomplète, aplatie, asymétrique ou hors limite renseignée', () => {
    const row = bridle();
    const run = (patch: Marker['bridle']) => trainStrength([{ ...row, bridle: { ...row.bridle, ...patch } }, plate, tow]);
    expect(run({ spacing: undefined }).reason).toMatch(/écartement/);
    expect(run({ spacing: 24 }).reason).toMatch(/écartement/);
    expect(run({ starboard: 10 }).reason).toMatch(/différentes/);
    expect(run({ limit: 0 }).reason).toMatch(/invalide/);
    expect(run({ limit: 59.9 }).reason).toMatch(/dépasse/);
    expect(run({ limit: 60 }).tonnes).toBeCloseTo(10 * Math.sqrt(3), 9);
  });
});

it('affiche les centièmes exacts et tronque les décimales suivantes sans majorer', () => {
  const values = ['1,15 tf', '7,899 tf', '0,007 tf'];
  const rows = values.map(breaking => [{ ...marker('wire'), breaking }]);
  const labels = strengthLabels({ ...newTowingPlan('LE ROZEL'), markers: rows[0], extraLines: rows.slice(1) });
  expect(labels.map(r => r.value)).toEqual(['1,15 tf', '7,89 tf', '< 0,01 tf']);
});
