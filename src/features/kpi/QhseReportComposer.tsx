import { BrevetOptions, RadarOptions } from './KpiChapterOptions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Maximize2, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';
import type { PreparedQhseReport } from './qhseReportAssembly';
import { composeReportPreview, prepareReportPreview } from './qhseReportJobs';
import { buildQhseReportArchive, downloadQhseBlob, qhseReportArchiveFileName } from './qhseReportPdf';
import { QhseGraphOptions } from './QhseGraphOptions';
import { KpiDialog } from './KpiDialog';
import { KpiPrintDialog } from './KpiPrintDialog';
import KpiPdfPreview from './KpiPdfPreview';
import { qhseGraphAvailability } from './qhseGraphAvailability';

interface Props {
  reports: readonly QhseReportDefinition[];
  options: QhseReportOptions;
  scopeKey: string;
  disabled: boolean;
  getSnapshot(ids: QhseReportDefinition['id'][]): Promise<QhseReportSnapshot>;
  snapshot?: QhseReportSnapshot | null;
}
const shortTitle = (report: QhseReportDefinition) => report.title.replace(/^(RSE|RH|Opérations) — /, '').replace(/^./, (letter) => letter.toUpperCase());

function reportGroups(reports: Props['reports'], data: QhseReportSnapshot['kpiProcesses']) {
  const groups = new Map<string, QhseReportDefinition[]>();
  const pending = new Map(reports.map((report) => [report.id, report]));
  type Id = QhseReportDefinition['id'];
  function add(label: string, id: Id) {
    const item = pending.get(id);
    if (!item) return;
    groups.set(label, [...(groups.get(label) ?? []), item]);
    pending.delete(id);
  }
  add('Vue d’ensemble', 'menu');
  add('Vue d’ensemble', 'kpi-processes');
  add('Vue d’ensemble', 'home-radar');
  // Follow the configured process and category order. A shared chapter is offered only once.
  const processes = data?.processes.map(({ label, indicators }) => ({
    label, ids: new Set(indicators.map(({ reportId }) => reportId)),
  })) ?? [];
  for (const process of processes) {
    for (const id of process.ids) {
      if (!processes.some((other) => other !== process && other.ids.has(id))) add(process.label, id);
    }
  }
  for (const { id, family } of pending.values()) add(data ? 'Rapports transversaux' : family, id);
  return [...groups];
}

export function QhseReportComposer({ reports, options: baseOptions, scopeKey, disabled, getSnapshot, snapshot }: Props) {
  const [reportIds, setReportIds] = useState<string[] | null>(null);
  const [printScope, setPrintScope] = useState<string | null>(null);
  const includedIds = useMemo<string[]>(() => reportIds ?? reports.map((r) => r.id), [reportIds, reports]);
  const [activeReport, setActiveReport] = useState<string>(reports.find((r) => r.id === 'kpi-processes')?.id || reports.find((r) => r.id === 'consumption')?.id || reports[0]?.id || '');
  const processes = snapshot?.kpiProcesses;
  const groups = useMemo(() => reportGroups(reports, processes), [reports, processes]);
  const [tab, setTab] = useState<'reports' | 'pages'>('reports');
  const [settings, setSettings] = useState<{ scope: string; value: QhseReportOptions }>({ scope: scopeKey, value: {} });
  // A new year or vessel can change both page order and the meaning of the notes.
  const options = useMemo(() => {
    const value = { ...settings.value, ...baseOptions };
    if (settings.scope !== scopeKey) {
      delete value.pageTitles;
      delete value.brevetComment;
      delete value.radarComments;
      delete value.kpiProcessIds;
      delete value.kpiIndicatorIds;
      delete value.kpiObjectiveComments;
    }
    return value;
  }, [settings, scopeKey, baseOptions]);
  const setGraphOptions = (value: QhseReportOptions) => setSettings({ scope: scopeKey, value });
  const selectedReports = useMemo(() => groups.flatMap(([, items]) => items.filter((r) => includedIds.includes(r.id))), [groups, includedIds]);
  const [preparedState, setPreparedState] = useState<{ key: string; selection: string; value: PreparedQhseReport } | null>(null);
  // Exclusions, rather than inclusions, preserve deliberate page choices when graphs are regenerated.
  const [excluded, setExcluded] = useState<{ scope: string; ids: string[] }>({ scope: scopeKey, ids: [] });
  const [preview, setPreview] = useState<{ key: string; blob: Blob; url: string } | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState('page-fit');
  const [expanded, setExpanded] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'selection' | 'preview'>('selection');
  const selectionKey = JSON.stringify([scopeKey, selectedReports.map((r) => r.id)]);
  const includeProcesses = includedIds.includes('kpi-processes');
  const processIds = options.kpiProcessIds ?? processes?.processes.map(({ id }) => id) ?? [];
  // Refresh generated pages without discarding comments or the selected indicators.
  const visibleObjectives = includeProcesses && processes?.processes.map((process) => process.objectives.map(({ id }) => id));
  const signature = JSON.stringify([selectionKey, options, revision, includeProcesses && processes?.scope, visibleObjectives]);
  const currentSignature = useRef(signature);
  currentSignature.current = disabled ? '' : signature;
  useEffect(() => () => { currentSignature.current = ''; }, []);
  const prepared = !disabled && preparedState?.key === signature ? preparedState.value : null;
  // Keep the controlled inputs mounted while their PDF is being regenerated.
  const editing = !disabled && preparedState?.selection === selectionKey ? preparedState.value : null;
  const selectedPages = useMemo(() => prepared?.pages.filter((p) => excluded.scope !== scopeKey || !excluded.ids.includes(p.id)) || [], [prepared, excluded, scopeKey]);
  const pageKey = `${signature}:${selectedPages.map((p) => p.id).join(',')}`;
  const readyPreview = !disabled && prepared && preview?.key === pageKey ? preview : null;
  const visiblePage = Math.min(page, selectedPages.length) || 1;

  useEffect(() => {
    if (disabled || !selectedReports.length) { setStatus(''); return; }
    const controller = new AbortController();
    let active = true;
    setError(''); setStatus('Préparation de l’aperçu…');
    const timer = window.setTimeout(() => {
      void getSnapshot(selectedReports.map((report) => report.id)).then((snapshot) => prepareReportPreview({ reports: selectedReports, snapshot, options }, controller.signal, (done, total) => {
        if (active) setStatus(`Mise en page : ${done} / ${total} rapports`);
      })).then((value) => { if (active) { setPreparedState({ key: signature, selection: selectionKey, value }); setStatus('Assemblage des pages sélectionnées…'); } })
        .catch(() => { if (active) { setError('Impossible de préparer le rapport. Réessayez après vérification des données.'); setStatus(''); } });
    }, 300);
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [disabled, signature, selectionKey, selectedReports, options, getSnapshot]);

  useEffect(() => {
    if (!prepared || !selectedPages.length) return;
    const controller = new AbortController();
    let active = true;
    let url: string | undefined;
    setError('');
    void composeReportPreview(prepared, selectedPages.map((p) => p.id), controller.signal).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setPreview({ key: pageKey, blob, url }); setStatus('Aperçu à jour · identique au PDF exporté');
    }).catch(() => { if (active) setError('Impossible d’assembler les pages sélectionnées.'); });
    return () => { active = false; controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [prepared, selectedPages, pageKey]);

  function togglePage(id: string, checked: boolean) {
    setExcluded((state) => ({ scope: scopeKey, ids: checked ? state.ids.filter((value) => value !== id) : [...(state.scope === scopeKey ? state.ids : []), id] }));
  }
  function selectProcesses(ids: string[], printOptions: QhseReportOptions = {}) {
    // The positions of the process pages change with the subset. Leave other chapters untouched.
    const keep = (id: string) => !id.startsWith('kpi-processes:');
    const pageTitles = Object.fromEntries(Object.entries(options.pageTitles ?? {}).filter(([id]) => keep(id)));
    setExcluded((state) => ({ ...state, ids: state.ids.filter(keep) }));
    setGraphOptions({ ...options, ...printOptions, kpiProcessIds: ids, pageTitles });
    setPage(1);
  }
  function exportPdf() {
    // Download the exact reviewed bytes. Never rebuild an unreviewed PDF on export.
    if (!readyPreview) return;
    downloadQhseBlob(readyPreview.blob, `Rapport-QHSE-${selectedPages.length}-page${selectedPages.length > 1 ? 's' : ''}.pdf`);
    setStatus(`${selectedPages.length} page(s) exportée(s).`);
  }
  async function exportArchive() {
    if (disabled || zipBusy || !selectedReports.length) return;
    setZipBusy(true);
    const requestKey = signature;
    try {
      const snapshot = await getSnapshot(selectedReports.map((report) => report.id));
      const blob = await buildQhseReportArchive(selectedReports, snapshot, undefined, options);
      if (currentSignature.current === requestKey) downloadQhseBlob(blob, qhseReportArchiveFileName(snapshot));
    } catch { if (currentSignature.current === requestKey) setError('Impossible de préparer l’archive ZIP.'); }
    finally { setZipBusy(false); }
  }
  const editedReport = reports.find((r) => r.id === activeReport);
  const availability = useMemo(() => snapshot && !['kpi-processes', 'hr-brevets', 'home-radar'].includes(activeReport)
    ? qhseGraphAvailability(activeReport, snapshot, baseOptions) : undefined, [activeReport, snapshot, baseOptions]);
  const previewFrame = readyPreview ? <KpiPdfPreview key={readyPreview.url} blob={readyPreview.blob} page={visiblePage} zoom={zoom} fitHeight={expanded ? 840 : 560} /> : <div className="kpi-preview-empty" role="status"><FileText size={32} /><strong>{disabled ? 'En attente des données du périmètre' : !selectedReports.length ? 'Choisissez un rapport' : prepared && !selectedPages.length ? 'Choisissez au moins une page' : error ? 'Aperçu indisponible' : 'Mise en page de votre rapport…'}</strong><span>{error || 'Le PDF affiché ici sera celui téléchargé à l’export.'}</span></div>;

  return <section className="qhse-composer" aria-label="Composition du rapport QHSE">
    <header className="kpi-workshop-head"><div><h2>Composer le rapport</h2><p>Choisissez les rapports, ajustez les graphiques et vérifiez les pages avant export.</p></div><div className="kpi-head-actions">
        {processes && <><button className="kpi-button" disabled={disabled} onClick={() => {
          setReportIds(['kpi-processes']); setActiveReport('kpi-processes'); setTab('reports'); setPage(1);
        }}>Processus seuls</button>
          <button className="kpi-button" disabled={disabled || !includeProcesses} onClick={() => setPrintScope(scopeKey)}>
            Indicateurs et commentaires
          </button></>}
        <button className="kpi-button" disabled={disabled || !selectedReports.length} onClick={() => setRevision((r) => r + 1)}><RefreshCw size={15} />Actualiser l’aperçu</button><button className="kpi-button is-primary" disabled={!readyPreview} onClick={exportPdf}><Download size={16} />Exporter {prepared ? selectedPages.length : ''} page{selectedPages.length > 1 ? 's' : ''} en PDF</button></div></header>
    <div className="kpi-mobile-workshop"><button aria-pressed={mobilePanel === 'selection'} onClick={() => setMobilePanel('selection')}>Sélection et réglages</button><button aria-pressed={mobilePanel === 'preview'} onClick={() => setMobilePanel('preview')}>Aperçu {readyPreview ? `· ${selectedPages.length} page${selectedPages.length > 1 ? 's' : ''}` : ''}</button></div>
    <div className={`kpi-workshop-grid show-${mobilePanel}`}>
      <section className="kpi-panel kpi-report-selection" aria-label="Sélection et réglages du rapport">
        <div className="kpi-tabs" role="tablist" aria-label="Préparation du rapport"><button role="tab" aria-selected={tab === 'reports'} onClick={() => setTab('reports')}>Rapports <span>{reports.length}</span></button><button role="tab" aria-selected={tab === 'pages'} onClick={() => setTab('pages')}>Pages à exporter <span>{prepared ? selectedPages.length : '—'}</span></button></div>
        {tab === 'reports' ? <><div className="kpi-selection-actions"><span>{selectedReports.length} rapports sélectionnés</span><button onClick={() => setReportIds(null)}>Tout</button><button onClick={() => setReportIds([])}>Aucun</button></div>
          <div className="kpi-report-list">{groups.map(([family, group]) => {
            return group.length ? <fieldset key={family}><legend>{family}</legend>{group.map((report) => <div className={`kpi-report-row${activeReport === report.id ? ' is-active' : ''}`} key={report.id}>
              <input type="checkbox" aria-label={`Inclure ${report.title}`} checked={includedIds.includes(report.id)} onChange={(event) => {
                const checked = event.target.checked;
                setReportIds(checked ? [...includedIds, report.id] : includedIds.filter((id) => id !== report.id));
                if (checked) setActiveReport(report.id);
              }} />
              <button aria-label={`Régler ${report.title}`} aria-pressed={activeReport === report.id} onClick={() => setActiveReport(report.id)} title={report.description}><span>{shortTitle(report)}</span><small>{prepared?.pages.filter((p) => p.reportId === report.id).length || '—'} p.</small><ChevronRight size={14} /></button>
            </div>)}</fieldset> : null;
          })}</div>
          {editedReport && <div className="kpi-report-settings"><h3><SlidersHorizontal size={15} />{shortTitle(editedReport)}</h3>
            {editedReport.id === 'kpi-processes' ? <fieldset className="kpi-chapter-settings" disabled={disabled || !includeProcesses}>
              <legend>Processus à inclure {processes && `· ${processes.year}`}</legend>
              {processes?.processes.map(({ id, label, indicators }) => {
                const checked = processIds.includes(id);
                const categories = [...new Set(indicators.map(({ category }) => category?.trim()).filter((name) => name && name !== label))];
                return <label key={id}><input type="checkbox" aria-label={label} checked={checked} disabled={checked && processIds.length === 1}
                  onChange={(event) => selectProcesses(event.target.checked ? [...processIds, id] : processIds.filter((other) => other !== id))} />
                  <span>{label}{categories.length > 0 && <small>{categories.join(' · ')}</small>}</span>
                </label>;
              })}
              <small>{includeProcesses
                ? 'La synthèse reprend les scores, les objectifs et les indicateurs de la dernière année sélectionnée. Les rapports détaillés se choisissent séparément.'
                : 'Cochez le rapport pour choisir les processus à inclure.'}</small>
            </fieldset>
              : editedReport.id === 'hr-brevets' ? <BrevetOptions value={options} disabled={disabled} onChange={setGraphOptions} canReadMedical={snapshot?.brevet?.canReadMedical} />
              : editedReport.id === 'home-radar' ? <RadarOptions value={options} disabled={disabled} onChange={setGraphOptions}
                included={includedIds.includes('home-radar')} radar={editing?.radar} />
              : <QhseGraphOptions reportId={editedReport.id} value={options} availability={availability} disabled={disabled} onChange={setGraphOptions} />}
          </div>}
        </> : <><div className="kpi-selection-actions"><span>{prepared ? `${selectedPages.length} / ${prepared.pages.length} pages` : 'Calcul des pages…'}</span><button disabled={!prepared} onClick={() => setExcluded({ scope: scopeKey, ids: [] })}>Toutes les pages</button><button disabled={!prepared} onClick={() => setExcluded({ scope: scopeKey, ids: prepared?.pages.map((p) => p.id) || [] })}>Aucune page</button></div>
          <div className="kpi-physical-pages">{editing ? editing.pages.map((p) => {
            const original = p.processTitle || reports.find((r) => r.id === p.reportId)?.title || p.reportTitle;
            const checked = excluded.scope !== scopeKey || !excluded.ids.includes(p.id);
            return <div key={p.id} className="kpi-page-choice">
              <label><input type="checkbox" checked={checked} onChange={(e) => togglePage(p.id, e.target.checked)} />
                <span><strong>Page {p.number} · {original}</strong><small>Page {p.sourceIndex + 1} de ce rapport</small></span>
              </label>
              <input type="text" aria-label={`Titre de la page ${p.number}`} maxLength={60} placeholder={original}
                value={options.pageTitles?.[p.id] ?? ''} disabled={!checked} onChange={(event) =>
                  setGraphOptions({ ...options, pageTitles: { ...options.pageTitles, [p.id]: event.target.value } })} />
            </div>;
          }) : <p>Les pages exactes apparaîtront après la mise en page.</p>}</div>
          <p className="kpi-pages-note">Modifiez le titre de chaque page ou effacez-le pour retrouver le titre d’origine. La numérotation s’ajuste à votre sélection.</p></>}
      </section>
      <section className="kpi-panel kpi-preview-panel" aria-label="Aperçu avant export">
        <header><div><FileText size={17} /><strong>Aperçu du rapport</strong><span>{readyPreview ? `${selectedPages.length} page(s) · A4` : 'A4'}</span></div></header>
        <div className="kpi-preview-toolbar"><div><button className="kpi-button is-icon" aria-label="Page précédente" disabled={!readyPreview || visiblePage <= 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft size={16} /></button><span>Page {readyPreview ? visiblePage : '—'} / {prepared ? selectedPages.length : '—'}</span><button className="kpi-button is-icon" aria-label="Page suivante" disabled={!readyPreview || visiblePage >= selectedPages.length} onClick={() => setPage(visiblePage + 1)}><ChevronRight size={16} /></button></div><div><select aria-label="Zoom de l’aperçu" value={zoom} onChange={(e) => setZoom(e.target.value)}><option value="page-fit">Ajuster</option><option value="75">75 %</option><option value="100">100 %</option><option value="125">125 %</option></select><button className="kpi-button is-icon" aria-label="Agrandir l’aperçu" disabled={!readyPreview} onClick={() => setExpanded(true)}><Maximize2 size={16} /></button>{readyPreview && <a className="kpi-button is-icon" aria-label="Ouvrir le PDF dans un nouvel onglet" href={readyPreview.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /></a>}</div></div>
        <div className="kpi-preview-canvas">{!expanded && previewFrame}</div>
        <footer><span role={error ? 'alert' : 'status'}>{error || (disabled ? 'Le périmètre a changé : actualisation en cours.' : !selectedReports.length ? 'Aucun rapport sélectionné.' : prepared && !selectedPages.length ? 'Aucune page sélectionnée.' : status)}</span></footer>
      </section>
    </div>
    <div className="kpi-workshop-foot"><span>Filtres communs à la synthèse et aux PDF · numérotation des pages automatique</span><button disabled={disabled || zipBusy || !selectedReports.length} onClick={() => void exportArchive()} title="Tous les rapports cochés, complets, dans des PDF séparés"><Archive size={14} />{zipBusy ? 'Préparation du ZIP…' : 'Rapports complets séparés (.zip)'}</button></div>
    {printScope === scopeKey && !disabled && processes && <KpiPrintDialog report={processes} options={options}
      onClose={() => setPrintScope(null)} onApply={(updates) => { selectProcesses(processIds, updates); setPrintScope(null); }} />}
    {expanded && <KpiDialog title="Aperçu du rapport QHSE — agrandi" onClose={() => setExpanded(false)}><div className="kpi-preview-expanded">{previewFrame}</div></KpiDialog>}
  </section>;
}
