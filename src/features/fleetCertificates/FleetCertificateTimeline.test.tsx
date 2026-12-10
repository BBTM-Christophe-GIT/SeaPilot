import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import { FleetCertificateTimeline } from './FleetCertificateTimeline';
import { buildFleetCertificateTimeline, getFleetCertificateTimelineKind } from './fleetCertificateTimelineModel';

const exportPng = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./fleetCertificateTimelineImage', () => ({ exportFleetCertificateTimelinePng: exportPng }));

const goury = { id: 1, name: 'GOURY', companyId: 1, acronym: 'GRY', lengthOverall: '30.62', vesselType: 'maritime', assetKind: 'vessel' } satisfies FleetCertificateVessel;
const suroit = { ...goury, id: 2, name: 'SUROIT', acronym: 'SUR', lengthOverall: '18.60' };
const office = { ...goury, id: 3, name: 'Bureaux', acronym: 'BUR', lengthOverall: null, assetKind: 'office' } satisfies FleetCertificateVessel;
const vesselList = [office, suroit, goury];
const year = '2026';
const today = `${year}-12-10`;
const extinguisher = {
  id: 42, vesselId: goury.id, vesselName: goury.name, categoryKey: '06-incendie', categoryLabel: '06 - Incendie',
  documentTitle: 'Visite Extinction Fixe', expiresOn: '2027-01-21',
} as FleetCertificateRecord;
const raft = {
  ...extinguisher, id: 43, vesselId: suroit.id, vesselName: suroit.name, categoryKey: '07-lsa', categoryLabel: '07 - LSA',
  documentTitle: 'Radeau de survie bâbord',
};

describe('Frise des échéances de la flotte', () => {
  it.each([
    ['Incendie', 'Installation fixe d’extinction', 'extinction-fixe'],
    ['Incendie', 'Contrôle des extincteurs', 'extincteur'],
    ['LSA', 'Contrôle du radeau', 'radeau'],
    ['LSA', 'V.F.I.', 'vfi'],
    ['Incendie', 'Appareil Respiratoire Isolant', 'ari'],
    ['LSA', 'Combinaisons d’immersion', 'combinaison'],
    ['15 - Dotation Médicale', 'Dossier 2026', 'pharmacie'],
    ['07.9 - Défibrilateur', 'Révision du défibrillateur', 'defibrillateur'],
    ['Société de classification DNV', 'Certificat', 'pavillon'],
    ['08.1 - Grue', 'Contrôle annuel', 'levage'],
    ['Analyse de l’eau', 'Bulletin', 'eau'],
    ['A.N.F.R.', 'Attestation', 'anfr'],
    ['eCMID', 'Import', 'ecmid'],
    ['Assurance', 'Attestation', 'assurance'],
    ['Incendie', 'Contrôle annuel', 'document'],
    ['06.1 - Extincteurs portatifs', 'Contrôle annuel', 'document'],
    ['07.1 - Radeaux / HRU', 'Contrôle annuel', 'document'],
  ])('reconnaît la catégorie %s pour le titre %s', (category, title, kind) => {
    expect(getFleetCertificateTimelineKind(category, title)).toBe(kind);
  });

  it('désenchevêtre les repères et conserve le classement des navires', () => {
    const model = buildFleetCertificateTimeline({
      certificates: [raft, extinguisher, { ...raft, id: 44, expiresOn: '2028-01-01' }],
      fleetCertificates: [raft, extinguisher],
      vessels: vesselList, today, width: 350, expanded: true,
    });
    const [summary, ...lanes] = model.rows;
    expect(lanes.map(lane => lane.name)).toEqual([goury.name, suroit.name]);
    expect(model.months.flatMap(month => month.yearLabel ?? [])).toEqual(['2026', '2027']);
    expect(summary.markers).toHaveLength(2);
    expect(summary.markers[0].x).toBe(summary.markers[1].x);
    expect(summary.markers[0].y).toBeLessThan(summary.markers[1].y);
  });

  it('affiche les documents anciens rattachés par nom seul', () => {
    const legacy = { ...raft, vesselId: null };
    const external = { ...extinguisher, id: 44, vesselId: null, vesselName: 'Navire archivé' };
    const model = buildFleetCertificateTimeline({
      certificates: [legacy, external], fleetCertificates: [legacy, external],
      vessels: vesselList, today, width: 350, expanded: true,
    });
    expect(model.rows.find(row => row.name === suroit.name)?.markers[0]?.certificate).toBe(legacy);
    expect(model.rows.find(row => row.name === external.vesselName)?.markers[0]?.certificate).toBe(external);
  });

  it('ouvre le document au clavier et conserve les autres voies du graphique quand un navire est sélectionné', () => {
    const onSelectDocument = vi.fn();
    const onSelectVessel = vi.fn();
    render(<FleetCertificateTimeline certificates={[extinguisher]} fleetCertificates={[extinguisher, raft]}
      onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel}
      selectedCertificateId={42} selectedVesselName={goury.name} today={today} vessels={vesselList} />);

    const marker = screen.getByRole('button', { name: /Visite Extinction Fixe.*OMI FES009/ });
    expect(marker).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(marker, { key: 'Enter' });
    expect(onSelectDocument).toHaveBeenCalledWith(extinguisher);
    fireEvent.click(screen.getByRole('button', { name: 'Par navire' }));
    expect(screen.getByRole('button', { name: goury.name })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: suroit.name }));
    expect(onSelectVessel).toHaveBeenCalledWith(suroit.name);
    fireEvent.click(screen.getByRole('button', { name: /Radeau de survie.*OMI LSS003/ }));
    expect(onSelectDocument).toHaveBeenLastCalledWith(raft);
    expect(screen.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('exporte le SVG complet en PNG avec le périmètre et les années', async () => {
    render(<FleetCertificateTimeline certificates={[raft]} onSelectDocument={vi.fn()} onSelectVessel={vi.fn()}
      selectedCertificateId={null} selectedVesselName={suroit.name} today={today} vessels={vesselList} />);
    fireEvent.click(screen.getByRole('button', { name: 'Exporter PNG' }));
    await waitFor(() => expect(exportPng).toHaveBeenCalledWith(
      screen.getByRole('group', { name: 'Échéances de 2026 à 2027' }),
      'Frise des échéances', 'SUROIT · 2026–2027', 'seapilot-frise-echeances-2026-12-10.png',
    ));
  });
});
