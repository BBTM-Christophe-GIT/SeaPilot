import type { SupabaseClient } from '@supabase/supabase-js';
import { Download, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EXERCISE_MONTHS, type ExerciseReport } from '../../../emergencyExercises/emergencyExercisesModel';
import { fetchExerciseReport } from '../../../emergencyExercises/emergencyExercisesQueries';
import { performanceToday } from '../../processPerformance';
import type { Activity } from '../vesselActivity';
import type { HomeCrewMember } from './roster';
import './onboardExercises.css';

interface Props {
  client: SupabaseClient;
  member: HomeCrewMember;
  alert: Activity;
}

function MonthlyCounts({ counts }: { counts: number[] }) {
  return <dl className="hv-exercise-months">
    {EXERCISE_MONTHS.map((month, index) => <div key={month}>
      <dt>{month}</dt><dd>{counts[index]}</dd>
    </div>)}
  </dl>;
}

function Register({ client, member, alert, initialYear, currentYear }: Props & { initialYear: number; currentYear: number }) {
  const [year, setYear] = useState(initialYear);
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<{ client: SupabaseClient; year: number; report?: ExerciseReport; error?: string }>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    let active = true;
    // The RPC rechecks the signed-in user's personal or watch scope. The log
    // belongs to the sailor, including any exercises completed on other ships.
    void fetchExerciseReport(client, member.personId, year, null, 'current').then(report => {
      if (active) setResult({ client, year, report });
    }).catch((error: unknown) => {
      if (active) setResult({ client, year, error: error instanceof Error ? error.message : 'Le registre est indisponible.' });
    });
    return () => { active = false; };
  }, [client, member.personId, year, revision]);

  const current = result?.client === client && result.year === year ? result : undefined;
  const report = current?.report;
  const rows = report?.rows ?? [];
  const selected = year === initialYear ? rows.find(row => alert.title.startsWith(row.name + ' · ')) : undefined;
  const orderedRows = selected ? [selected, ...rows.filter(row => row !== selected)] : rows;
  async function exportPdf() {
    if (!report || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const { downloadExercisePdf } = await import('../../../emergencyExercises/emergencyExercisesPdf');
      await downloadExercisePdf(report);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Le téléchargement a échoué.');
    } finally { setExporting(false); }
  }

  return <section className="hv-exercises" aria-label="Registre des exercices">
    <header>
      <h3 ref={heading} tabIndex={-1}>Registre des exercices</h3>
      <strong>{member.name}</strong>
    </header>
    <div className="hv-exercise-controls">
      <label>Année <select value={year} disabled={exporting} onChange={event => {
        setResult(undefined);
        setExportError('');
        setYear(Number(event.target.value));
      }}>
        {Array.from({ length: currentYear - 1999 }, (_, i) => <option key={i}>{currentYear - i}</option>)}
      </select></label>
      <button type="button" className="sp-button sp-button--secondary" disabled={!report || exporting} onClick={() => void exportPdf()}>
        <Download size={16} aria-hidden="true" />{exporting ? 'Génération…' : 'Exporter le PDF'}
      </button>
    </div>
    {exportError && <p role="alert">{exportError}</p>}
    {year === initialYear && <div className="hv-exercise-alert" data-tone={alert.tone}>
      <TriangleAlert size={16} aria-hidden="true" /><div><strong>{alert.title}</strong>
        <span>{alert.detail.replace(member.name + ' · ', '')}</span></div>
    </div>}
    {!current && <p role="status">Chargement du registre…</p>}
    {current?.error && <>
      <p role="alert">{current.error}</p>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => { setResult(undefined); retry(n => n + 1); }}>Réessayer</button>
    </>}
    {report && <>
      <div>
        <strong>{report.total} exercice{report.total > 1 ? 's' : ''} en {year}</strong>
        <p>Tous les navires · DPR soumis et validés, TBT inclus</p>
      </div>
      {report.rows.length ? <>
        <MonthlyCounts counts={report.months} />
        <div>{orderedRows.map(row => <details key={row.key} open={row === selected}>
          <summary><strong>{row.name}</strong> · {row.total}</summary>
          <MonthlyCounts counts={row.months} />
        </details>)}</div>
      </> : <p>Aucun exercice déclaré pour cette année.</p>}
    </>}
  </section>;
}

export default function OnboardExercises({ client, member, alert }: Props) {
  const params = new URL(alert.to, 'https://seapilot.local').searchParams;
  const currentYear = Number(performanceToday().slice(0, 4));
  const year = Number(params.get('year') ?? currentYear);
  if (alert.layer !== 'emergencyExercises' || alert.personId !== member.personId || Number(params.get('person')) !== member.personId
    || !Number.isInteger(year) || year < 2000 || year > currentYear) {
    return <p role="alert">Cette alerte ne correspond pas au carnet du marin.</p>;
  }
  return <Register key={member.personId + ':' + year + ':' + alert.id} client={client} member={member} alert={alert} initialYear={year} currentYear={currentYear} />;
}
