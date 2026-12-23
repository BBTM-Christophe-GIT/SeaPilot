import {
  BedDouble, BookOpen, Compass, FileBadge, HardHat, Landmark, Leaf, LifeBuoy,
  Map, Scale, ScrollText, ShieldCheck, Ship, Stethoscope, WineOff,
} from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { regulatoryIcon } from './regulatoryIcon';

describe('regulatory link icons', () => {
  it.each([
    ['Pôle réglementation de la sécurité maritime', Landmark],
    ['Division 160 - Gestion de la Sécurité', ShieldCheck],
    ['Division 213 - Prévention de la Pollution', Leaf],
    ['Division 214 - Protection des travailleurs et appareils de levage', HardHat],
    ['Division 222 - Conception et Exploitation des navires de charge', Ship],
    ['Arrêté du 4 mai 2020 sur le contrôle alcoolémique à bord du navire', WineOff],
    ['Division 341 - Système de visualisation des cartes électroniques', Compass],
    ['Division 215 - Habitabilité', BedDouble],
    ['Division 217 - Dispositions sanitaires et médicales', Stethoscope],
    ['SÉCURITÉ des équipages', ShieldCheck],
  ] as const)('illustrates %s', (title, icon) => {
    expect(regulatoryIcon({ title, category: 'safety' })).toBe(icon);
  });

  it.each([
    ['Code des Transports', Scale],
    ['Résolution A. 765 (18) relative aux directives sur la sécurité des navires et autres objets flottants remorqués', ScrollText],
    ['Attestation Remorquage', FileBadge],
    ['Zones maritimes pour navires Fluviaux', Map],
  ] as const)('distinguishes %s', (title, icon) => {
    expect(regulatoryIcon({ title, category: 'transport' })).toBe(icon);
  });

  it('uses the category for unrecognized titles', () => {
    expect(regulatoryIcon({ title: 'Nouvelle référence', category: 'safety' })).toBe(LifeBuoy);
    expect(regulatoryIcon({ title: 'Nouvelle référence', category: 'transport' })).toBe(BookOpen);
  });
});
