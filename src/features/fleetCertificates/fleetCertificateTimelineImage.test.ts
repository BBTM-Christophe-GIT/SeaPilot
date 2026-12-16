import { createElement } from 'react';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FleetCertificateTimeline } from './FleetCertificateTimeline';
import { downloadBlob } from '../../lib/elementPng';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import {
  createFleetCertificateTimelineExportSvg,
  exportFleetCertificateTimelinePng,
  fleetCertificatePngDocumentTitle,
  wrapFleetCertificatePngLine,
} from './fleetCertificateTimelineImage';
import { buildFleetCertificateTimeline } from './fleetCertificateTimelineModel';

vi.mock('../../lib/elementPng', () => ({ downloadBlob: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const titleFields = { documentTitle: '', title: '', originalFileName: '', fileName: '' };

describe('Libellés du calendrier exporté', () => {
  it.each([
    [{ documentTitle: 'PV sûreté v1.2' }, 'PV sûreté v1.2'],
    [{ documentTitle: 'PV sûreté.v1.2.PDF', originalFileName: 'PV sûreté.v1.2.PDF' }, 'PV sûreté.v1.2'],
    [{ documentTitle: 'Analyse 10.12.2026', originalFileName: 'analyse.pdf' }, 'Analyse 10.12.2026'],
    [{ originalFileName: 'journal.v2.log' }, 'journal.v2'],
    [{ documentTitle: 'registre.v2.bin', originalFileName: 'REGISTRE.V2.BIN' }, 'registre.v2'],
    [{ originalFileName: 'archive.v3.tar.gz' }, 'archive.v3'],
    [{ documentTitle: '.pdf', fileName: 'rapport.pdf' }, 'rapport'],
    [{ title: 'Rapport sans extension' }, 'Rapport sans extension'],
  ])('conserve le nom utile du document %#', (fields, expected) => {
    expect(fleetCertificatePngDocumentTitle({ ...titleFields, ...fields })).toBe(expected);
  });

  it('répartit un titre long avec un terme insécable sans supprimer de caractère', () => {
    const title = 'PV de contrôle – ' + 'RéférenceTrèsLongue'.repeat(7) + '.2026';
    const width = 24;
    const measure = (line: string) => [...line].length;
    const lines = wrapFleetCertificatePngLine(title, width, measure);

    expect(lines.length).toBeGreaterThan(2);
    expect(lines.every(line => measure(line) <= width)).toBe(true);
    expect(lines.join('').replace(/\s/g, '')).toBe(title.replace(/\s/g, ''));
  });
});

const namespace = 'http://www.w3.org/2000/svg';
const goury = {
  id: 1, name: 'GOURY', companyId: 1, acronym: 'GRY', lengthOverall: '30.62', vesselType: 'maritime', assetKind: 'vessel',
} satisfies FleetCertificateVessel;
const suroit = { ...goury, id: 2, name: 'SUROIT', acronym: 'SUR', lengthOverall: '18.60' };
const report = {
  ...titleFields, id: 21, documentTitle: 'Analyse d’eau v1.2.pdf', expiresOn: '2027-01-21',
  vesselName: goury.name, vesselId: goury.id, vesselAcronym: goury.acronym,
  categoryLabel: 'Analyse de l’eau', categoryKey: 'analyse-eau',
} as FleetCertificateRecord;
const reportOtherVessel = {
  ...report, id: 22, vesselName: suroit.name, vesselId: suroit.id, vesselAcronym: suroit.acronym,
  expiresOn: '2027-07-12',
};
const longName = 'Contrôle d’étanchéité ' + 'RéférenceTrèsLongue'.repeat(7) + '.2026';
const longReport = { ...report, id: 23, documentTitle: longName + '.pdf' };
const fleetCertificates = [report, reportOtherVessel, longReport];
const measure = (line: string) => [...line].length * 6;

function chart(expanded: boolean, selectedVesselName = '') {
  const certificates = selectedVesselName
    ? fleetCertificates.filter(certificate => certificate.vesselName === selectedVesselName)
    : fleetCertificates;
  const model = buildFleetCertificateTimeline({
    certificates, fleetCertificates, vessels: [goury, suroit], width: 660,
    today: '2026-12-10', expanded, selectedVesselName,
  });
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('width', String(model.width));
  svg.setAttribute('height', String(model.height));
  svg.setAttribute('viewBox', `0 0 ${model.width} ${model.height}`);
  svg.setAttribute('data-axis-left', String(model.left));
  svg.setAttribute('data-axis-right', String(model.right));
  svg.setAttribute('data-axis-start', String(Date.UTC(model.year, 0, 1)));
  svg.setAttribute('data-axis-end', String(Date.UTC(model.year + 2, 0, 1)));
  svg.innerHTML = model.rows.map(row => `<g data-timeline-track>
    <rect data-track-background x="${model.left}" y="${row.top}" width="${model.right - model.left}" height="${row.height}"/>
    ${row.markers.map(marker => `<g data-icon="${marker.kind}" transform="translate(${marker.x} ${marker.y})">
      <svg x="-8" y="-8" width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>
    </g>`).join('')}
  </g>`).join('');
  return { svg, model };
}

const exportTitleSelector = 'text[data-export-document-title]';
const markerSelector = 'g[data-timeline-track] g[data-icon]';
const compactText = (value: string | null | undefined) => value?.replace(/\s+/g, '') ?? '';

describe('Noms placés dans le calendrier PNG', () => {
  it('réserve des espaces distincts au document, à la visite, à la prescription et au titre', () => {
    const certificates = [{ ...report, workflowStatus: 'planned' as const, plannedOn: '2027-01-19' }];
    const options = { certificates, fleetCertificates: certificates, vessels: [goury], today: '2026-12-10', expanded: true, selectedVesselName: goury.name };
    const { container } = render(createElement(FleetCertificateTimeline, {
      ...options, selectedCertificateId: report.id, openPrescriptionCounts: new Map([[report.id, 1]]),
      onExpandedChange: vi.fn(), onSelectDocument: vi.fn(), onSelectVessel: vi.fn(),
    }));
    const svg = container.querySelector<SVGSVGElement>('svg[data-axis-left]')!;
    const model = buildFleetCertificateTimeline({ ...options, width: 640 });
    const prepared = createFleetCertificateTimelineExportSvg(svg, model.rows, measure);
    const marker = prepared.querySelector(markerSelector)!;
    expect(marker.querySelector('[data-marker-highlight]')).not.toBeNull();
    expect(marker.querySelector('[data-deadline-halo="planned"]')).toHaveAttribute('stroke', 'var(--sp-success, #25815f)');
    const box = (selector: string) => {
      const element = marker.querySelector(selector)!;
      const x = Number(element.getAttribute('x'));
      const y = Number(element.getAttribute('y'));
      const width = Number(element.getAttribute('width'));
      return { x, y, width, right: x + width, bottom: y + Number(element.getAttribute('height')) };
    };
    const glyph = box('[data-document-glyph]');
    const calendar = box('[data-planned-visit]');
    const triangle = box('[data-open-prescription]');
    expect(glyph.width).toBeGreaterThan(16);
    expect(glyph.right).toBeLessThanOrEqual(Math.min(calendar.x, triangle.x));
    expect(calendar.bottom).toBeLessThanOrEqual(triangle.y);
    expect(box('tspan').x).toBeGreaterThan(Math.max(calendar.right, triangle.right));
  });

  it.each([
    { mode: 'Toute la flotte dépliée', expanded: true, vessel: '' },
    { mode: 'Navire sélectionné', expanded: false, vessel: goury.name },
    { mode: 'Par navire', expanded: true, vessel: goury.name },
  ])('inscrit chaque nom au niveau de son pictogramme en mode $mode', ({ expanded, vessel }) => {
    const { svg, model } = chart(expanded, vessel);
    const prepared = createFleetCertificateTimelineExportSvg(svg, model.rows, measure);
    const expected = model.rows.flatMap(row => row.markers);
    const markers = Array.from(prepared.querySelectorAll(markerSelector));

    expect(prepared).not.toBe(svg);
    expect(svg.querySelector(exportTitleSelector)).toBeNull();
    expect(markers).toHaveLength(expected.length);
    expect(prepared.querySelectorAll(exportTitleSelector)).toHaveLength(expected.length);
    expect(prepared.querySelectorAll(`${markerSelector} ${exportTitleSelector}`)).toHaveLength(expected.length);
    expect(prepared.querySelectorAll('g[data-timeline-track]')).toHaveLength(model.rows.length);
    markers.forEach((marker, index) => {
      const expectedMarker = expected[index];
      const label = marker.querySelector(exportTitleSelector);
      expect(marker.querySelector('svg circle')).not.toBeNull();
      expect(compactText(label?.textContent)).toBe(compactText(fleetCertificatePngDocumentTitle(expectedMarker.certificate)));
      if (expectedMarker.certificate.id === longReport.id) {
        expect(label?.querySelectorAll('tspan').length).toBeGreaterThan(1);
        expect(compactText(label?.textContent)).toBe(compactText(longName));
      }
    });
    expect(prepared.textContent).not.toContain('Documents et échéances');
  });

  it('conserve les compteurs mensuels du calendrier replié à leur place dans le PNG', () => {
    const certificates = [
      { ...report, expiresOn: '2026-03-01' },
      { ...reportOtherVessel, expiresOn: '2026-03-20' },
      { ...longReport, expiresOn: '2026-09-10' },
      { ...report, id: 99, expiresOn: '2027-01-21' },
    ];
    const { container } = render(createElement(FleetCertificateTimeline, {
      certificates, fleetCertificates: certificates, vessels: [goury, suroit], today: '2026-12-10',
      expanded: false, onExpandedChange: vi.fn(),
      selectedCertificateId: null, selectedVesselName: '', onSelectDocument: vi.fn(), onSelectVessel: vi.fn(),
    }));
    const svg = container.querySelector<SVGSVGElement>('svg[data-expired-summary="true"]')!;
    expect(svg).toBeTruthy();
    const counts = (element: SVGSVGElement) => [...element.querySelectorAll('[data-expired-month]')].map(node => node.outerHTML);
    const prepared = createFleetCertificateTimelineExportSvg(svg, [], () => { throw new Error('Une synthèse ne mesure pas de titres'); });
    expect(counts(svg)).toHaveLength(2);
    expect(counts(prepared)).toEqual(counts(svg));
    expect(prepared.querySelectorAll('[data-expired-month] [data-expired-flag]')).toHaveLength(counts(svg).length);
    expect([...prepared.querySelectorAll('[data-expired-month] text')].map(node => node.textContent)).toEqual(['2', '1']);
    expect(prepared.getAttribute('viewBox')).toBe(svg.getAttribute('viewBox'));
    expect(prepared.querySelector('[data-icon], [data-export-document-title]')).toBeNull();
    expect(prepared.textContent).not.toContain('Analyse d’eau');
  });

  it('sépare les titres autour de repères de même date et agrandit leur piste', () => {
    const { svg, model } = chart(true, goury.name);
    const gouryTrack = model.rows.findIndex(row => row.name === goury.name);
    expect(gouryTrack).toBeGreaterThanOrEqual(0);
    const markers = model.rows[gouryTrack].markers;
    expect(markers).toHaveLength(2);
    expect(markers[0].x).toBe(markers[1].x);
    const prepared = createFleetCertificateTimelineExportSvg(svg, model.rows, measure);
    const track = prepared.querySelectorAll('g[data-timeline-track]')[gouryTrack];
    const labels = Array.from(track.querySelectorAll(exportTitleSelector));
    expect(labels).toHaveLength(2);
    expect(labels.every(label => !!label.closest('g[data-icon]'))).toBe(true);
    expect(Number(prepared.getAttribute('height'))).toBeGreaterThan(model.height);
    expect(labels.some(label => label.querySelectorAll('tspan').length > 1)).toBe(true);

    const labelBounds = labels.map(label => {
      const transform = label.closest('g[data-icon]')?.getAttribute('transform') ?? '';
      const [x, y] = (transform.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      const lines = [...label.querySelectorAll('tspan')];
      const firstY = Number(lines[0].getAttribute('y'));
      const lastY = Number(lines.at(-1)?.getAttribute('y'));
      const right = Math.max(...lines.map(line => Number(line.getAttribute('x')) + measure(line.textContent ?? '')));
      return { x, top:y + firstY - 12, bottom:y + lastY + 3, right:x + right };
    }).sort((left, right) => left.top - right.top);
    expect(labelBounds[0].x).toBe(labelBounds[1].x);
    expect(labelBounds[0].bottom).toBeLessThan(labelBounds[1].top);
    const background = track.querySelector('[data-track-background]')!;
    const start = Number(background.getAttribute('y'));
    const end = start + Number(background.getAttribute('height'));
    for (const bounds of labelBounds) {
      expect(bounds.top).toBeGreaterThanOrEqual(start);
      expect(bounds.bottom).toBeLessThanOrEqual(end);
      expect(bounds.right).toBeLessThanOrEqual(Number(prepared.getAttribute('width')));
    }
  });

  it('rasterise le SVG avec le seul en-tête, sans légende ajoutée au-dessous', async () => {
    const { svg, model } = chart(true, goury.name);
    const context = {
      drawImage: vi.fn(),
      measureText: (line: string) => ({ width: measure(line) }),
      scale: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const mimeType = 'image/png';
    const png = new Blob(['fixture PNG'], { type: mimeType });
    let outputHeight = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
      outputHeight = this.height;
      callback(png);
    });
    class LocalImage {
      onload?: () => void;
      set src(url: string) { if (url) queueMicrotask(() => this.onload?.()); }
    }
    vi.stubGlobal('Image', LocalImage);
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:timeline-export');
      static revokeObjectURL = vi.fn();
    });

    await exportFleetCertificateTimelinePng(svg, 'Calendrier des Visites', 'GOURY · 2026–2027', 'frise.png', model.rows);
    expect(downloadBlob).toHaveBeenLastCalledWith(png, 'frise.png');
    expect(context.fillText.mock.calls.map(([text]) => text)).toEqual(['Calendrier des Visites', 'GOURY · 2026–2027']);
    expect(context.drawImage).toHaveBeenCalledTimes(1);
    const [, , chartTop, , chartHeight] = context.drawImage.mock.calls[0] as [unknown, number, number, number, number];
    const [scale] = context.scale.mock.calls[0] as [number, number];
    expect(outputHeight).toBe(Math.floor((chartTop + chartHeight) * scale));
  });
});
