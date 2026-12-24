import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PilotReport, PilotReportTask } from './kpiPilotReport';
import { buildPilotReportPdf, pilotReportFileName } from './kpiPilotReportPdf';

const task: PilotReportTask = {
  id: 'hidden-task-identifier', title: 'Préparer un exercice', process: 'Sécurité', category: 'Prévention',
  progress: 62.5, source: 'policy', dueOn: '2026-03-16', sharedWith: ['Équipages GOURY'],
  indicators: ['Sécurité · Actions ouvertes', 'RH · Brevets'],
  levelId: 'n1', levels: [{ label: 'Niveau 1', done: true }, { label: 'Niveau 2', done: false }],
};
const report: PilotReport = {
  year: 2026, asOf: '2026-03-04', process: 'Tous les processus', search: '', draft: false,
  groups: [
    { key: 'person:100', label: 'Élodie MARTIN', tasks: [task] },
    { key: 'vessel:300', label: 'Équipages GOURY', tasks: [
      { ...task, sharedWith: ['Élodie MARTIN'] },
      { ...task, id: 'test', title: 'Préparer le quai', sharedWith: [], source: 'levels', progress: 50, dueOn: null },
    ] },
  ],
};

async function pages(input: PilotReport) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  const blob = await buildPilotReportPdf(input);
  expect(blob.type).toBe('application/pdf');
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  return doc.getPages().map((page) => {
    expect(page.getWidth()).toBeCloseTo(595.28, 1);
    expect(page.getHeight()).toBeCloseTo(841.89, 1);
    const stream = page.node.Contents();
    if (!(stream instanceof PDFRawStream)) throw new Error('Données du PDF manquantes.');
    return new TextDecoder('windows-1252').decode(decodePDFRawStream(stream).decode());
  });
}

describe('PDF des tâches de maturité par pilote ou processus', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('identifie une sélection multiple sans couper de nom quand la recherche est longue', async () => {
    const names = Array.from({ length: 20 }, (_, i) => 'Prénom NOMDUPILOTE-' + String(i).padStart(2, '0'));
    const selected = { ...report, pilotCount: names.length, pilot: names.join(' · '), search: 'exercice '.repeat(200) };
    const [page] = await pages({ ...selected, groupBy: 'process', groups: [{ key: 'q', label: 'Qualité', tasks: [task] }] });
    expect(page.match(/NOMDUPILOTE-\d\d/g)).toEqual(names.map((name) => name.split(' ')[1]));
    expect(page).toContain('Recherche « exercice');
    expect(page).toContain('Suite du filtre de recherche abrégée.');
    expect(page.match(/Préparer un exercice/g)).toHaveLength(1);
    const many = { ...selected, pilotCount: 100, pilot: names.join(' · ').repeat(5), search: '' };
    const [compact] = await pages({ ...many, groupBy: 'process' });
    expect(compact).toContain('100 pilotes sélectionnés');
    expect(compact).not.toContain('Suite du filtre de recherche abrégée.');
    const byPilot = { ...report, pilotCount: 2, pilot: 'Élodie MARTIN · Équipages GOURY' };
    expect(pilotReportFileName(byPilot)).toBe('maturite-2026-2-pilotes.pdf');
    for (const sheet of await pages(byPilot)) expect(sheet).toContain('2 pilotes sélectionnés');
  });

  it('signale le filtre des tâches réalisées sur chaque fiche pilote et processus', async () => {
    const label = 'Tâches à 100 % masquées';
    for (const groupBy of ['pilot', 'process'] as const) {
      const sheets = await pages({ ...report, groupBy, hideCompleted: true, search: 'exercice' });
      for (const page of sheets) {
        expect(page).toContain(label);
        expect(page).toContain('Recherche « exercice »');
      }
    }
    expect((await pages(report)).join('')).not.toContain(label);
  });

  it('sépare les pilotes, conserve les coaffectations et différencie les deux sources de progression', async () => {
    expect(pilotReportFileName(report)).toBe('maturite-2026-tous-les-pilotes.pdf');
    const pdf = await pages(report);
    expect(pdf).toHaveLength(2);
    for (const [i, page] of pdf.entries()) {
      for (const text of [report.groups[i].label, 'Campagne 2026', 'Suivi au 04/03/2026', 'Préparer un exercice',
        'Échéance le 16/03/2026', 'Niveau 1 · Réalisé', 'Niveau 2 · À faire', '62,5 %', '(Objectif)',
        'KPI · Sécurité · Actions ouvertes', 'KPI · RH · Brevets', 'Avec ' + report.groups[1 - i].label,
        'Page ' + (i + 1) + ' / 2']) expect(page).toContain(text);
      expect(page).not.toMatch(/hidden-task-identifier|person:100|vessel:300|BROUILLON/);
    }
    expect(pdf[0]).not.toContain('Préparer le quai');
    expect(pdf[1]).toContain('Préparer le quai');
    expect(pdf[1]).toContain('50 %');
    expect(pdf[1]).toContain('(Niveaux)');
  });

  it('répète les titres, le périmètre et la pagination sur les suites et conserve toutes les tâches', async () => {
    const tasks = Array.from({ length: 60 }, (_, i) => ({
      ...task, id: 'row-' + i, title: 'Tâche-' + String(i).padStart(3, '0') + ' ' + 'Vérifier le matériel. '.repeat(7),
    }));
    const filtered = { ...report, draft: true, process: 'Sécurité', search: 'matériel', groups: [{ ...report.groups[0], tasks }] };
    expect(pilotReportFileName(filtered)).toBe('maturite-2026-elodie-martin-brouillon.pdf');
    const pdf = await pages(filtered);
    expect(pdf.length).toBeGreaterThan(2);
    for (const [i, page] of pdf.entries()) {
      for (const text of ['Élodie MARTIN', 'BROUILLON', 'Avancement', 'Niveau 1 · 60 tâches', 'Recherche « matériel »',
        'Page ' + (i + 1) + ' / ' + pdf.length]) expect(page).toContain(text);
    }
    const ids = pdf.join('').match(/Tâche-\d{3}/g);
    expect(ids).toEqual(tasks.map(({ title }) => title.split(' ')[0]));
  });

  it('classe chaque fiche processus par niveau, en affichant tous les pilotes sur la même ligne', async () => {
    const tasks = [
      { ...task, pilots: ['Élodie MARTIN', 'Équipages GOURY'] },
      { ...task, id: 'suivi', title: 'Effectuer le bilan', levelId: 'n2', levels: [task.levels[1]], pilots: ['Élodie MARTIN'] },
      { ...task, id: 'autre', title: 'Réunir les pièces', levelId: '', levels: [], pilots: [] },
    ];
    const input: PilotReport = { ...report, groupBy: 'process', pilot: 'Élodie MARTIN',
      groups: [{ key: 'safety', label: 'Sécurité', tasks }] };
    expect(pilotReportFileName(input)).toBe('maturite-2026-processus-securite.pdf');
    const pdf = await pages(input);
    expect(pdf).toHaveLength(1);
    const [page] = pdf;
    expect(page).toMatch(/\(Sécurité\).*\(Élodie MARTIN\).*\(Pilotes\)/s);
    expect(page).toContain('(Pilotes)');
    expect(page).not.toContain('(Processus)');
    expect(page).not.toContain('Avec Équipages GOURY');
    expect(page.match(/\(Sécurité\)/g)).toHaveLength(1);
    expect(page.match(/Préparer un exercice/g)).toHaveLength(1);
    expect(page.match(/MATURITÉ DES PROCESSUS/g)).toHaveLength(1);
    expect(page).toMatch(/Niveau 1 · 1 tâche.*Élodie MARTIN.*Équipages GOURY.*Préparer un exercice.*Catégorie · Prévention.*62,5 %/s);
    expect(page).toMatch(/Préparer un exercice.*Niveau 2 · 1 tâche.*Effectuer le bilan.*Sans niveau · 1 tâche.*Sans pilote.*Réunir les pièces/s);
    const multiple = { ...input, groups: [...input.groups, { key: 'q', label: 'Qualité', tasks: [tasks[1]] }] };
    expect(pilotReportFileName(multiple)).toBe('maturite-2026-tous-les-processus.pdf');
    const sheets = await pages(multiple);
    expect(sheets).toHaveLength(2);
    expect(sheets[1]).toContain('(Qualité)');
    expect(sheets[1]).not.toContain('Préparer un exercice');
  });

  it('garde le titre d’un niveau avec sa première tâche lorsque le bas de page est trop court', async () => {
    const simple = { ...task, indicators: [], dueOn: null, sharedWith: [], levels: [task.levels[0]] };
    const tasks = Array.from({ length: 12 }, (_, i) => ({ ...simple, id: String(i) }));
    tasks.push({ ...simple, id: 'suite', title: 'Revue finale', levelId: 'suivi', levels: [{ label: 'Suivi', done: false }] });
    const pdf = await pages({ ...report, groups: [{ ...report.groups[0], tasks }] });
    expect(pdf).toHaveLength(2);
    expect(pdf[0]).not.toContain('Suivi · 1 tâche');
    expect(pdf[1]).toMatch(/MATURITÉ DES PROCESSUS.*Suivi · 1 tâche.*Revue finale/s);
    expect(pdf.join('').match(/Revue finale/g)).toHaveLength(1);
  });

  it('distingue les avancements inconnus de zéro et refuse un document vide', async () => {
    const tasks = (['archived', 'unavailable', 'levels'] as const).map((source) => ({
      ...task, source, progress: null, levels: [],
    }));
    const [page] = await pages({ ...report, groups: [{ key: 'unassigned', label: 'Sans pilote', tasks }] });
    for (const text of ['Sans pilote', 'Archivé', 'Indisponible', 'Sans niveau']) expect(page).toContain(text);
    expect(page).not.toContain('(0 %)');
    await expect(buildPilotReportPdf({ ...report, groups: [] })).rejects.toThrow('Aucune tâche');
  });
});
