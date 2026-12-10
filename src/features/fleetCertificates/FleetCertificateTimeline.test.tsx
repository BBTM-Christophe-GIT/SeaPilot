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
  id: 42, vesselId: goury.id, vesselName: goury.name, vesselAcronym: goury.acronym, categoryKey: '06-incendie', categoryLabel: '06 - Incendie',
  documentTitle: 'Visite Extinction Fixe', expiresOn: '2027-01-21',
} as FleetCertificateRecord;
const raft = {
  ...extinguisher, id: 43, vesselId: suroit.id, vesselName: suroit.name, vesselAcronym: suroit.acronym, categoryKey: '07-lsa', categoryLabel: '07 - LSA',
  documentTitle: 'Radeau de survie bâbord',
};


const waterReport = {
  ...extinguisher, id: 60, categoryKey: 'analyse-eau', categoryLabel: 'Analyse de l’eau',
  documentTitle: 'Analyse d’eau – Bulletin', expiresOn: '2026-01-01',
};
const waterReportVariant = {
  ...waterReport, id: 61, vesselId: suroit.id, vesselName: suroit.name, vesselAcronym: suroit.acronym,
  documentTitle: "SUROIT – ANALYSE D'EAU BULLETIN - 2027.pdf", expiresOn: '2027-01-21',
};
const waterReportLast = {
  ...waterReport, id: 62, documentTitle: 'GRY - analyse d’eau bulletin', expiresOn: '2027-12-31',
};
const waterReports = [waterReportLast, waterReportVariant, waterReport];

describe('Calendrier des Visites de la flotte', () => {
  it.each([
    ['Incendie', 'Installation fixe d’extinction', 'extinction-fixe'],
    ['Incendie', 'Contrôle des extincteurs', 'extincteur'],
    ['LSA', 'Contrôle du radeau', 'radeau'],
    ['LSA', 'V.F.I.', 'vfi'],
    ['Incendie', 'Appareil Respiratoire Individuel', 'casque-pompier'],
    ['Incendie', 'Appareils respiratoires individuels', 'casque-pompier'],
    ['Incendie', 'ARI - Appareil Respiratoire Individuel', 'casque-pompier'],
    ['Incendie', 'Appareil Respiratoire Isolant', 'casque-pompier'],
    ['Incendie', 'Appareils respiratoires isolants', 'casque-pompier'],
    ['Incendie', 'ARI', 'casque-pompier'],
    ['Incendie', 'Contrôle des A.R.I.', 'casque-pompier'],
    ['Incendie', 'Inventaire des ARIs', 'casque-pompier'],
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
    const secondRaft = { ...raft, id: 44, documentTitle: 'Radeau de survie tribord' };
    const documents = [raft, secondRaft, extinguisher, { ...raft, id: 45, expiresOn: '2028-01-01' }];
    const model = buildFleetCertificateTimeline({
      certificates: documents, fleetCertificates: documents,
      vessels: vesselList, today, width: 350, expanded: true,
    });
    const [, ...lanes] = model.rows;
    expect(lanes.map(lane => lane.name)).toEqual([goury.name, suroit.name]);
    expect(model.months.flatMap(month => month.yearLabel ?? [])).toEqual(['2026', '2027']);
    const [port, starboard] = lanes[1].markers;
    expect(lanes[1].markers).toHaveLength(2);
    expect(port.x).toBe(starboard.x);
    expect(port.y).toBeLessThan(starboard.y);
  });

  it('regroupe les occurrences d’un même document sur toute la période avec le type et la catégorie', () => {
    const distinctTitle = { ...waterReport, id: 63, documentTitle: 'Analyse d’eau – Contrôle' };
    const distinctCategory = { ...waterReport, id: 64, categoryKey: 'contre-analyse-eau', categoryLabel: 'Contre-analyse de l’eau' };
    const documents = [
      ...waterReports, distinctTitle, distinctCategory,
      { ...waterReport, id: 65, expiresOn: '2025-12-31' },
      { ...waterReport, id: 66, expiresOn: '2028-01-01' },
      { ...waterReport, id: 67, expiresOn: '' },
    ];
    const model = buildFleetCertificateTimeline({
      certificates: documents, fleetCertificates: documents,
      vessels: vesselList, today, width: 350, expanded: false,
    });
    const [summary] = model.rows;
    expect(summary.isSummary).toBe(true);
    expect(summary.markers).toHaveLength(3);
    const group = summary.markers.find(marker => marker.occurrences.length === 3);
    expect(group?.occurrences.map(({ certificate }) => certificate.id)).toEqual([60, 61, 62]);
    expect(summary.markers.filter(marker => marker.occurrences.length === 1).map(marker => marker.certificate.id).sort())
      .toEqual([63, 64]);
    expect(summary.markers.every(marker => marker.x >= model.left && marker.x <= model.right)).toBe(true);
  });

  it('borne la hauteur de synthèse lorsque beaucoup de documents distincts arrivent à la même date', () => {
    const dense = Array.from({ length: 600 }, (_, index) => ({
      ...waterReport, id: 100 + index, documentTitle: `Bulletin d’analyse ${index + 1}`,
    }));
    const model = (certificates: readonly FleetCertificateRecord[]) => buildFleetCertificateTimeline({
      certificates, fleetCertificates: certificates, vessels: vesselList, today, width: 350, expanded: false,
    });
    const single = model([waterReport]);
    const packed = model(dense.slice(0, 60));
    const full = model(dense);
    expect(full.rows[0].markers).toHaveLength(dense.length);
    expect(full.rows[0].height).toBe(packed.rows[0].height);
    expect(full.rows[0].height).toBeLessThanOrEqual(single.rows[0].height + 22);
    expect(new Set(full.rows[0].markers.map(marker => marker.y)).size).toBeLessThanOrEqual(2);
  });

  it.each(['clic', 'Entrée'])('ouvre les lignes de toute la flotte depuis la synthèse par %s', (trigger) => {
    const onSelectDocument = vi.fn();
    const onSelectVessel = vi.fn();
    render(<FleetCertificateTimeline certificates={waterReports} fleetCertificates={[...waterReports, raft]}
      onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel}
      selectedCertificateId={null} selectedVesselName="" today={today} vessels={vesselList} />);

    const marker = screen.getByRole('button', { name: /Analyse d[’']eau.*3 occurrences/i });
    expect(screen.getAllByRole('button', { name: /3 occurrences/ })).toHaveLength(1);
    expect(marker).toHaveAttribute('data-icon', 'eau');
    expect(marker.querySelector('[data-occurrence-count]')).toHaveTextContent('3');
    expect(marker.querySelector('title')?.textContent).toEqual(expect.stringContaining('1 janvier 2026 · GOURY'));
    expect(marker.querySelector('title')?.textContent).toEqual(expect.stringContaining('21 janvier 2027 · SUROIT'));
    expect(marker.querySelector('title')?.textContent).toEqual(expect.stringContaining('31 décembre 2027 · GOURY'));
    expect(marker).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: suroit.name })).not.toBeInTheDocument();

    if (trigger === 'clic') fireEvent.click(marker);
    else fireEvent.keyDown(marker, { key: 'Enter' });

    expect(screen.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: goury.name })).toBeVisible();
    expect(screen.getByRole('button', { name: suroit.name })).toBeVisible();
    expect(screen.getByRole('button', { name: /Radeau de survie.*SUROIT/ })).toBeVisible();
    expect(onSelectDocument).not.toHaveBeenCalled();
    expect(onSelectVessel).not.toHaveBeenCalled();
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
    fireEvent.click(screen.getByRole('button', { name: 'Par navire' }));
    expect(screen.getByRole('button', { name: suroit.name })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter PNG' }));
    await waitFor(() => expect(exportPng).toHaveBeenCalledWith(
      expect.any(SVGSVGElement),
      'Calendrier des Visites', 'SUROIT · 2026–2027', 'seapilot-calendrier-visites-2026-12-10.png',
      expect.arrayContaining([expect.objectContaining({ name: 'SUROIT' })]),
    ));
  });
});
