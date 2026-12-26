// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { marineBulletin } from './marineBulletin';

const coast = 'BMSCOTE-01-02';
const at = (hours: number) => Date.UTC(2026, 11, 26, hours);
const iso = (hours: number) => new Date(at(hours)).toISOString();
const header = {
  domain_id: ['BMSCOTE-01', coast], begin_time: '', end_time: '', bloc_title: '',
  text_items: [{ title: 'Origine Météo-France ' }, { title: 'BMS Côte numéro 233' },
    { title: 'Annule et remplace le BMS numéro 232' }],
};
const block = {
  domain_id: ['BMSCOTE-01', coast], begin_time: iso(10), end_time: iso(25), bloc_title: 'Baie de Somme',
  text_items: [{ text: 'Valable du 26 à 10H UTC au 27 à 01H UTC.' }, { text: 'Vent de sud-ouest.' }, { text: '' }],
};
const report = {
  report_type: 'marine', report_subtype: 'BMS_cote_fr', domain_id: coast, report_title: 'BMS COTE ATLANTIQUE',
  update_time: at(5) / 1000, end_validity_time: at(25) / 1000, text_bloc_item: [header, block],
};

describe('Bulletins météo spéciaux Météo-France', () => {
  it('conserve le nouvel avis dès sa publication et retire le bulletin à son échéance UTC', () => {
    expect(marineBulletin(report, coast, at(7))).toEqual({
      number: '233', issuedAt: iso(5), startsAt: iso(10), expiresAt: iso(25),
      text: 'BMS COTE ATLANTIQUE\n\nOrigine Météo-France\nBMS Côte numéro 233\nAnnule et remplace le BMS numéro 232'
        + '\n\nBaie de Somme\nValable du 26 à 10H UTC au 27 à 01H UTC.\nVent de sud-ouest.',
    });
    expect(marineBulletin(report, coast, at(25))).toBeNull();
  });

  it('retient la fin locale au large même si le bulletin général reste en vigueur', () => {
    const zone = 'BMSLARGE-02-04';
    const domain_id = ['BMSLARGE-02', zone];
    const large = {
      ...report, domain_id: zone, report_subtype: 'BMS_large_fr', report_title: 'BMS LARGE MANCHE',
      text_bloc_item: [
        { ...header, domain_id, text_items: [{ title: 'BMS large Manche Est et Sud Mer du Nord numéro 87' }] },
        { ...block, domain_id, bloc_title: 'ANTIFER', begin_time: '', end_time: iso(18) },
      ],
    };
    expect(marineBulletin(large, zone, at(12))).toMatchObject({ number: '87', startsAt: null, expiresAt: iso(18) });
    expect(marineBulletin(large, zone, at(18))).toBeNull();
  });

  it('conserve les informations complémentaires sur la mer sans prolonger l’alerte', () => {
    const note = {
      domain_id: block.domain_id, bloc_title: 'Informations complémentaires',
      text_items: [{}, { text: 'Mer très forte.' }],
    };
    const coastReport = { ...report, text_bloc_item: [header, block, note] };
    expect(marineBulletin(coastReport, coast, at(12))?.text).toContain('Informations complémentaires\nMer très forte.');
    expect(marineBulletin(coastReport, coast, at(25))).toBeNull();
    expect(() => marineBulletin({ ...report, text_bloc_item: [header, note] }, coast, at(12))).toThrow();
  });

  it('isole chaque secteur méditerranéen et conserve les reprises annoncées', () => {
    const zone = 'BMSCOTE-02-01', other = 'BMSCOTE-02-02';
    const local = { ...block, domain_id: ['BMSCOTE-02', zone], bloc_title: 'Languedoc', end_time: iso(13) };
    const med = {
      ...report, domain_id: 'BMSCOTE-02', report_title: 'BMS COTE MEDITERRANEE',
      text_bloc_item: [
        { ...header, domain_id: ['BMSCOTE-02'] }, local,
        { ...block, domain_id: ['BMSCOTE-02', other], bloc_title: 'Provence' },
        { ...local, begin_time: iso(16), end_time: iso(20), text_items: [{ text: 'Reprise du vent.' }] },
      ],
    };
    const bulletin = marineBulletin(med, zone, at(14));
    expect(bulletin).toMatchObject({ startsAt: iso(10), expiresAt: iso(20) });
    expect(bulletin?.text).toContain('Reprise du vent.');
    expect(bulletin?.text).not.toContain('Provence');
    expect(marineBulletin(med, zone, at(20))).toBeNull();
    expect(marineBulletin(med, 'BMSCOTE-02-03', at(12))).toBeNull();
  });

  it('respecte un avis explicite d’annulation', () => {
    const notice = { ...header, text_items: [{ title: 'Avis d’annulation du BMS côtier numéro 233' }] };
    expect(marineBulletin({ ...report, text_bloc_item: [notice] }, coast, at(12))).toBeNull();
  });

  it('distingue une réponse illisible ou incohérente de l’absence de BMS', () => {
    for (const invalid of [
      null, {}, { ...report, report_subtype: 'BMS_large_fr' }, { ...report, domain_id: 'BMSCOTE-01-01' },
      { ...report, update_time: at(13) / 1000 }, { ...report, text_bloc_item: [header] },
      ...[{ domain_id: ['BMSCOTE-01-04'] }, { text_items: [] }, { end_time: '' }, { end_time: iso(9) },
        { end_time: '2026-02-30T06:00:00Z' }].map(change => ({ ...report, text_bloc_item: [header, { ...block, ...change }] })),
    ]) expect(() => marineBulletin(invalid, coast, at(12))).toThrow();
  });
});
