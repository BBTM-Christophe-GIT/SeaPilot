import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import type { FleetCertificateVisit } from './fleetCertificateVisits';
import { FleetCertificateTimeline } from './FleetCertificateTimeline';
import { buildFleetCertificateTimeline, getFleetCertificateTimelineKind } from './fleetCertificateTimelineModel';

const exportPng = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined));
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
const visit: FleetCertificateVisit = {
  companyId: 1, updatedAt: '2026-12-01T10:00:00Z',
  id: 501, certificateId: extinguisher.id, vesselName: goury.name, categoryLabel: extinguisher.categoryLabel,
  documentTitle: extinguisher.documentTitle, scheduledStart: '2026-12-15T09:00:00Z', scheduledEnd: '',
  location: 'Cherbourg', purpose: 'Visite annuelle', notes: '', status: 'planned', assignments: [],
};

function renderMarkers(certificates: FleetCertificateRecord[], visits: FleetCertificateVisit[] = []) {
  const timeline = (appointments: FleetCertificateVisit[]) => <FleetCertificateTimeline certificates={certificates} visits={appointments} vessels={vesselList}
    expanded onExpandedChange={vi.fn()} onSelectDocument={vi.fn()} onSelectVessel={vi.fn()}
    selectedCertificateId={null} selectedVesselName="" today={today} />;
  const view = render(timeline(visits));
  return { ...view, updateVisits: (next: FleetCertificateVisit[]) => view.rerender(timeline(next)) };
}

describe('Calendrier des Visites de la flotte', () => {
  it.each([
    ['Incendie', 'Installation fixe d’extinction', 'extinction-fixe'],
    ['Incendie', 'Contrôle des extincteurs', 'extincteur'],
    ['Incendie', 'Extinction portative', 'extincteur'],
    ['Incendie', 'Extinction portatif', 'extincteur'],
    ['Incendie', 'EXTÍNCTIONS PORTATIVES', 'extincteur'],
    ['Incendie', 'Extinctions portatifs', 'extincteur'],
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

  it.each([
    ['2026-12-09', 'valid', 'expired'],
    [today, 'expired', 'renew_due'],
    ['2027-03-10', 'valid', 'renew_due'],
    ['2027-03-11', 'renew_due', null],
    ['2026-12-09', 'missing', null],
    ['2026-12-09', 'pending_validation', null],
  ] as const)('calcule le halo du %s malgré le statut enregistré %s', (expiresOn, status, expected) => {
    renderMarkers([{ ...extinguisher, expiresOn, status }]);
    const marker = screen.getByRole('button', { name: /Visite Extinction Fixe/ });
    expect(marker.getAttribute('data-deadline')).toBe(expected);
    expect(marker.querySelectorAll('[data-deadline-halo]')).toHaveLength(expected ? 1 : 0);
    if (expected) expect(marker.querySelector('[data-deadline-halo]')).toHaveAttribute('stroke', expected === 'expired' ? '#ed342c' : '#ef8200');
    expect(marker.querySelector('[data-planned-visit]')).toBeNull();
  });

  it('associe les visites au bon document et conserve les deux alertes dans le PNG', async () => {
    exportPng.mockClear();
    renderMarkers([extinguisher, waterReport, raft], [
      visit,
      { ...visit, id: 502, certificateId: waterReport.id, status: 'confirmed' },
      { ...visit, id: 503, certificateId: raft.id, status: 'completed' },
      { ...visit, id: 504, scheduledStart: '2026-12-19T13:00:00Z' },
    ]);
    for (const [title, status] of [[/Visite Extinction Fixe/, 'renew_due'], [/Analyse d’eau/, 'expired']] as const) {
      const marker = screen.getByRole('button', { name: title });
      expect(marker).toHaveAttribute('aria-label', expect.stringContaining('Visite planifiée'));
      expect(marker.querySelector('title')).toHaveTextContent('Visite planifiée');
      expect(marker).toHaveAttribute('data-deadline', status);
      expect(marker.querySelector('[data-deadline-halo="planned"]')).toHaveAttribute('stroke', 'var(--sp-success, #25815f)');
      expect(marker.querySelectorAll('[data-planned-visit]')).toHaveLength(1);
    }
    expect(screen.getByRole('button', { name: /Radeau de survie/ }).querySelector('[data-planned-visit]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter PNG' }));
    await waitFor(() => expect(exportPng).toHaveBeenCalledOnce());
    const snapshot = exportPng.mock.lastCall?.at(0) as SVGSVGElement;
    expect(snapshot.querySelectorAll('[data-planned-visit]')).toHaveLength(2);
    expect(snapshot.querySelectorAll('[data-deadline-halo]')).toHaveLength(3);
    expect(snapshot.querySelectorAll('[data-deadline-halo="planned"]')).toHaveLength(2);
  });

  it('propose la pause même si la seule animation est une visite planifiée hors période de renouvellement', () => {
    const { container } = renderMarkers([waterReportLast], [{ ...visit, certificateId: waterReportLast.id }]);
    const marker = screen.getByRole('button', { name: /GRY.*Visite planifiée/ });
    expect(marker).not.toHaveAttribute('data-deadline');
    expect(marker.querySelector('[data-deadline-halo="planned"]')).toHaveAttribute('stroke', 'var(--sp-success, #25815f)');
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre les halos' }));
    expect(container.querySelector('.fcx-timeline-graphic')).toHaveAttribute('data-halos-paused', 'true');
  });

  it.each([
    ['cancelled', visit.scheduledStart, '', false],
    ['planned', '2026-12-09T22:59:00Z', '', false],
    ['planned', '2026-12-09T23:00:00Z', '', true],
    ['confirmed', '2026-12-09T16:00:00Z', '2026-12-10T02:00:00Z', true],
  ] as const)('vérifie la visite %s du %s au %s à la date de Paris', (status, scheduledStart, scheduledEnd, visible) => {
    const { container } = renderMarkers([extinguisher], [{ ...visit, status, scheduledStart, scheduledEnd }]);
    expect(container.querySelectorAll('[data-icon] [data-planned-visit]')).toHaveLength(visible ? 1 : 0);
    expect(container.querySelector('[data-deadline-halo]')).toHaveAttribute('data-deadline-halo', visible ? 'planned' : 'renew_due');
  });

  it.each([
    ['2026-12-09', '#ed342c'],
    ['2027-01-21', '#ef8200'],
    ['2027-12-31', null],
  ] as const)('retrouve le halo de l’échéance du %s uniquement après la dernière annulation', (expiresOn, color) => {
    const confirmed: FleetCertificateVisit = { ...visit, id: 502, status: 'confirmed', scheduledStart: '2026-12-19T13:00:00Z' };
    const { updateVisits } = renderMarkers([{ ...extinguisher, expiresOn }]);
    const marker = () => screen.getByRole('button', { name: /Visite Extinction Fixe/ });
    const initialLabel = marker().getAttribute('aria-label');
    const initialPosition = marker().getAttribute('transform');

    updateVisits([confirmed, visit]);
    expect(marker()).toHaveAccessibleName(/Visite planifiée le 15 décembre 2026/);
    expect(marker().querySelector('[data-deadline-halo="planned"]')).toBeInTheDocument();
    updateVisits([{ ...visit, status: 'cancelled' }, confirmed]);
    expect(marker()).toHaveAccessibleName(/Visite planifiée le 19 décembre 2026/);
    expect(marker().querySelector('[data-deadline-halo="planned"]')).toHaveAttribute('stroke', 'var(--sp-success, #25815f)');
    expect(marker().querySelectorAll('[data-planned-visit]')).toHaveLength(1);

    // The calendar reload excludes cancelled rows.
    updateVisits([]);
    expect(marker().getAttribute('aria-label')).toBe(initialLabel);
    expect(marker().getAttribute('transform')).toBe(initialPosition);
    expect(marker().querySelector('[data-planned-visit]')).toBeNull();
    const halo = marker().querySelector('[data-deadline-halo]');
    if (color) expect(halo).toHaveAttribute('stroke', color);
    else expect(halo).toBeNull();
  });

  it('préserve une planification manuelle active sans rétablir les dates annulées ou passées', () => {
    const plannedOn = '2026-12-18';
    const { container, updateVisits } = renderMarkers([
      { ...extinguisher, plannedOn, workflowStatus: 'planned' },
      { ...waterReport, plannedOn, workflowStatus: 'cancelled' },
      { ...waterReportLast, plannedOn: '2026-12-09', workflowStatus: 'planned' },
    ], [visit, { ...visit, id: 502, certificateId: waterReport.id }, { ...visit, id: 503, certificateId: waterReportLast.id }]);
    expect(container.querySelectorAll('[data-deadline-halo="planned"]')).toHaveLength(3);
    updateVisits([]);
    expect(container.querySelectorAll('[data-planned-visit]')).toHaveLength(1);
    const manual = screen.getByRole('button', { name: /Visite Extinction Fixe.*Visite planifiée le 18 décembre 2026/ });
    expect(manual.querySelector('[data-deadline-halo="planned"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyse d’eau/ }).querySelector('[data-deadline-halo="expired"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /GRY - analyse/ }).querySelector('[data-deadline-halo]')).toBeNull();
  });

  it('conserve les visites historiques planifiées et ignore la date résiduelle après validation', () => {
    const plannedOn = '2026-12-18';
    const { container } = renderMarkers([
      { ...waterReportLast, plannedOn, workflowStatus: 'planned' },
      { ...extinguisher, plannedOn, workflowStatus: 'validated' },
    ]);
    expect(container.querySelectorAll('[data-icon] [data-planned-visit]')).toHaveLength(1);
    const marker = screen.getByRole('button', { name: /GRY.*Visite planifiée/ });
    expect(marker).not.toHaveAttribute('data-deadline');
    expect(marker.querySelector('[data-deadline-halo="planned"]')).toBeInTheDocument();
  });

  it.each([true, false])('sépare les halos et les badges jusqu’aux bords de la frise mobile (dépliée %s)', expanded => {
    const certificates = Array.from({ length: 18 }, (_, index) => ({
      ...waterReport, id: index, expiresOn: new Date(Date.UTC(2026, 0, 1 + Math.round(index * 729 / 17))).toISOString().slice(0, 10),
    }));
    const model = buildFleetCertificateTimeline({
      certificates, fleetCertificates: certificates, vessels: vesselList, today, width: 280, expanded, selectedVesselName: goury.name,
    });
    const [row] = model.rows;
    expect(row.markers).toHaveLength(certificates.length);
    for (const [index, marker] of row.markers.entries()) {
      expect(marker.x - 18).toBeGreaterThanOrEqual(model.labelWidth);
      expect(marker.x + 20).toBeLessThanOrEqual(model.width);
      expect(marker.y - 17).toBeGreaterThanOrEqual(row.top);
      expect(marker.y + 17).toBeLessThanOrEqual(row.top + row.height);
      for (const other of row.markers.slice(index + 1)) {
        expect(other.x - marker.x >= 38 || Math.abs(other.y - marker.y) >= 34).toBe(true);
      }
    }
  });

  it('désenchevêtre les repères et conserve le classement des navires', () => {
    const secondRaft = { ...raft, id: 44, documentTitle: 'Radeau de survie tribord' };
    const documents = [raft, secondRaft, extinguisher, { ...raft, id: 45, expiresOn: '2028-01-01' }];
    const model = buildFleetCertificateTimeline({
      certificates: documents, fleetCertificates: documents,
      vessels: vesselList, today, width: 350, expanded: true,
    });
    const lanes = model.rows;
    expect(lanes.map(lane => lane.name)).toEqual([goury.name, suroit.name]);
    expect(model.months.flatMap(month => month.yearLabel ?? [])).toEqual(['2026', '2027']);
    const [port, starboard] = lanes[1].markers;
    expect(lanes[1].markers).toHaveLength(2);
    expect(port.x).toBe(starboard.x);
    expect(port.y).toBeLessThan(starboard.y);
  });

  it('compte seulement les documents effectivement échus de la période, au mois de leur date', () => {
    const distinctTitle = { ...waterReport, id: 63, documentTitle: 'Analyse d’eau – Contrôle' };
    const distinctCategory = { ...raft, id: 64, expiresOn: '2026-01-30' };
    const documents = [
      ...waterReports, distinctTitle, distinctCategory,
      { ...waterReport, id: 65, expiresOn: '2025-12-31' },
      { ...waterReport, id: 66, expiresOn: '2028-01-01' },
      { ...waterReport, id: 67, expiresOn: '' },
      { ...waterReport, id: 68, expiresOn: today, status: 'expired' as const },
      { ...waterReport, id: 69, expiresOn: '2026-02-02', status: 'missing' as const },
      { ...waterReport, id: 70, expiresOn: '2026-02-03', status: 'pending_validation' as const },
      { ...waterReport, id: 71, expiresOn: '2026-11-30' },
      { ...waterReport, id: 72, expiresOn: '2026-12-01', status: 'valid' as const },
      { ...waterReport, id: 73, expiresOn: '2026-12-11', status: 'expired' as const },
    ];
    const model = buildFleetCertificateTimeline({
      certificates: documents, fleetCertificates: documents,
      vessels: vesselList, today, width: 350, expanded: false,
    });
    expect(model.rows).toEqual([expect.objectContaining({ isSummary: true, markers: [] })]);
    expect(model.expiredTotal).toBe(5);
    expect(model.expiredMonths.map(({ label, count }) => [label, count])).toEqual([
      ['janvier 2026', 3], ['novembre 2026', 1], ['décembre 2026', 1],
    ]);
    for (const [resultIndex, monthIndex] of [0, 10, 11].entries()) {
      expect(model.expiredMonths[resultIndex].x).toBe(model.months[monthIndex].labelX);
      expect(model.expiredMonths[resultIndex].x).toBeGreaterThan(model.months[monthIndex].x);
      expect(model.expiredMonths[resultIndex].x).toBeLessThan(model.months[monthIndex + 1].x);
    }
  });

  it('conserve le mois sur l’axe et le compteur entier même sur une frise étroite', () => {
    const certificates = Array.from({ length: 125 }, (_, id) => ({ ...waterReport, id, expiresOn: '2026-01-02' }));
    const graphic = (width: number) => buildFleetCertificateTimeline({
      certificates, fleetCertificates: certificates, vessels: vesselList, today, width, expanded: false,
    });
    const compact = graphic(250);
    const [badge] = compact.expiredMonths;
    expect(badge.count).toBe(125);
    expect(badge.x - badge.width / 2).toBeGreaterThan(0);
    expect(badge.width).toBeGreaterThanOrEqual(12 + 4 + 3 * 8 + 12);
    expect(compact.months[0].monthLabel).toBe('J');
    expect(graphic(1120).months[9].monthLabel).toBe('Oct.');
  });

  it('garde la synthèse compacte avec beaucoup de documents et des mois rapprochés', () => {
    const dense = Array.from({ length: 600 }, (_, index) => ({
      ...waterReport, id: 100 + index, documentTitle: `Bulletin d’analyse ${index + 1}`,
      expiresOn: `2026-${String(index % 12 + 1).padStart(2, '0')}-01`,
    }));
    const model = (certificates: readonly FleetCertificateRecord[]) => buildFleetCertificateTimeline({
      certificates, fleetCertificates: certificates, vessels: vesselList, today, width: 290, expanded: false,
    });
    const packed = model(dense.slice(0, 60));
    const full = model(dense);
    expect(full.expiredMonths).toHaveLength(12);
    expect(full.expiredMonths.every(month => month.count === 50)).toBe(true);
    expect(full.rows[0].height).toBe(packed.rows[0].height);
    const levels = new Set(full.expiredMonths.map(month => month.y));
    expect(levels.size).toBeLessThanOrEqual(2);
    for (const level of levels) {
      const months = full.expiredMonths.filter(month => month.y === level);
      for (const [index, month] of months.slice(1).entries()) {
        expect(month.x - month.width / 2).toBeGreaterThan(months[index].x + months[index].width / 2);
      }
    }
  });

  it.each(['clic sur le compteur', 'Entrée', 'Espace', 'clic sur la frise'])('ouvre les lignes de toute la flotte depuis la synthèse par %s', (trigger) => {
    const onSelectDocument = vi.fn();
    const onSelectVessel = vi.fn();
    function Calendar() {
      const [expanded, setExpanded] = useState(false);
      return <FleetCertificateTimeline certificates={waterReports} fleetCertificates={[...waterReports, raft]}
        expanded={expanded} onExpandedChange={setExpanded}
        onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel}
        selectedCertificateId={null} selectedVesselName="" today={today} vessels={vesselList} />;
    }
    const { container } = render(<Calendar />);

    const marker = screen.getByRole('button', { name: 'janvier 2026 · 1 document échu' });
    expect(marker).toHaveAttribute('data-expired-month', '1');
    expect(marker.querySelector('[data-expired-flag]')).toHaveAttribute('aria-hidden', 'true');
    expect([...marker.querySelectorAll('text')].map(text => text.textContent)).toEqual(['1']);
    expect(marker.querySelector('title')).toHaveTextContent('janvier 2026 · 1 document échu');
    expect(container.querySelector('[data-icon]')).toBeNull();
    expect(marker).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: suroit.name })).not.toBeInTheDocument();

    if (trigger === 'clic sur le compteur') fireEvent.click(marker.querySelector('[data-expired-flag] path')!);
    else if (trigger === 'Entrée') fireEvent.keyDown(marker, { key: 'Enter' });
    else if (trigger === 'Espace') fireEvent.keyDown(marker, { key: ' ' });
    else fireEvent.click(container.querySelector('[data-timeline-background]')!);

    expect(screen.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Réduire' })).toHaveFocus();
    expect(screen.getByRole('button', { name: goury.name })).toBeVisible();
    expect(screen.getByRole('button', { name: suroit.name })).toBeVisible();
    expect(screen.getByRole('button', { name: /Radeau de survie.*SUROIT/ })).toBeVisible();
    expect(container.querySelector('[data-expired-month]')).toBeNull();
    expect(onSelectDocument).not.toHaveBeenCalled();
    expect(onSelectVessel).not.toHaveBeenCalled();
  });

  it('affiche et exporte le calendrier sans échéances échues dans la sélection filtrée', async () => {
    exportPng.mockClear();
    render(<FleetCertificateTimeline certificates={[]} fleetCertificates={[waterReport]}
      expanded={false} onExpandedChange={vi.fn()}
      onSelectDocument={vi.fn()} onSelectVessel={vi.fn()}
      selectedCertificateId={null} selectedVesselName="" today={today} vessels={vesselList} />);

    expect(screen.getByText('Aucun document échu sur la période')).toBeVisible();
    expect(screen.queryByRole('button', { name: /janvier 2026/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter PNG' }));
    await waitFor(() => expect(exportPng).toHaveBeenCalled());
    expect(exportPng.mock.lastCall?.at(2)).toBe('Toute la flotte · Documents échus par mois · 2026–2027');
    const exported = exportPng.mock.lastCall?.at(0) as SVGSVGElement | undefined;
    expect(exported).toHaveAttribute('data-expired-summary', 'true');
    expect(exported?.querySelector('[data-expired-summary-empty]')).toHaveTextContent('Aucun document échu sur la période');
  });

  it.each([true, false])('conserve une seule piste avec les seuls résultats filtrés du navire (dépliée : %s)', expanded => {
    const model = buildFleetCertificateTimeline({
      certificates: [waterReport], fleetCertificates: [waterReport, extinguisher, raft],
      vessels: vesselList, today, width: 350, expanded, selectedVesselName: goury.name,
    });
    expect(model.isSummary).toBe(false);
    expect(model.rows).toHaveLength(1);
    expect(model.rows[0].name).toBe(expanded ? goury.name : null);
    expect(model.rows[0].markers.map(marker => marker.certificate)).toEqual([waterReport]);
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

  it('ouvre le document au clavier ou au clic sans sélectionner à nouveau le navire', () => {
    const onSelectDocument = vi.fn();
    const onSelectVessel = vi.fn();
    render(<FleetCertificateTimeline certificates={[extinguisher]} fleetCertificates={[extinguisher, raft]}
      expanded onExpandedChange={vi.fn()}
      onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel}
      selectedCertificateId={42} selectedVesselName={goury.name} today={today} vessels={vesselList} />);

    const marker = screen.getByRole('button', { name: /Visite Extinction Fixe.*OMI FES009/ });
    expect(marker).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(marker, { key: 'Enter' });
    expect(onSelectDocument).toHaveBeenCalledWith(extinguisher);
    fireEvent.click(marker);
    expect(onSelectDocument).toHaveBeenCalledTimes(2);
    expect(onSelectVessel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: goury.name })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: suroit.name })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Radeau de survie/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réduire' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('exporte le SVG complet en PNG avec le périmètre et les années', async () => {
    render(<FleetCertificateTimeline certificates={[raft]} fleetCertificates={[extinguisher, raft]}
      expanded onExpandedChange={vi.fn()} onSelectDocument={vi.fn()} onSelectVessel={vi.fn()}
      selectedCertificateId={null} selectedVesselName={suroit.name} today={today} vessels={vesselList} />);
    expect(screen.getByRole('button', { name: suroit.name })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Exporter PNG' }));
    await waitFor(() => expect(exportPng).toHaveBeenCalledWith(
      expect.any(SVGSVGElement),
      'Calendrier des Visites', 'SUROIT · 2026–2027', 'seapilot-calendrier-visites-2026-12-10.png',
      [expect.objectContaining({ name: 'SUROIT' })],
    ));
  });
});
