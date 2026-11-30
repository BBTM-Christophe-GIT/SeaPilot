import { UsersRound } from 'lucide-react';
import { useId } from 'react';
import { HrKpiExportButton } from './HrKpiExportButton';
import { buildHrAgePyramid } from './hrAgePyramidModel';
import type { PersonRecord } from './peopleQueries';
import './hrAgePyramid.css';

const title = 'Pyramide des âges et répartition hommes-femmes';
const formatShare = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function AgeBar({ count, maxCount, side }: { count: number; maxCount: number; side: 'men' | 'women' }) {
  return (
    <div className={'hr-age-bar hr-age-bar--' + side}>
      <strong style={{ width: String(maxCount).length + 'ch' }}>{count}</strong>
      <span className="hr-age-bar-track" aria-hidden="true">
        <span style={{ width: (100 * count / maxCount) + '%' }} />
      </span>
    </div>
  );
}

export function HrAgePyramid({ people, asOf }: { people: PersonRecord[]; asOf: string }) {
  const headingId = useId();
  const { bands, totals, population, unknownAge, unknownSexWithAge, maxCount } = buildHrAgePyramid(people, asOf);
  const breakdown = [
    { key: 'men', label: 'Hommes', count: totals.men },
    { key: 'women', label: 'Femmes', count: totals.women },
    ...(totals.unknownSex ? [{ key: 'unknown', label: 'Sexe non renseigné', count: totals.unknownSex }] : []),
  ];

  return (
    <section aria-labelledby={headingId} className="sp-panel hr-age-card" data-hr-kpi-card>
      <header className="hr-age-heading">
        <div>
          <h2 id={headingId}><UsersRound size={18} aria-hidden="true" />{title}</h2>
          <p>Effectif en poste au <time dateTime={asOf}>{formatDate.format(new Date(asOf + 'T00:00:00.000Z'))}</time></p>
        </div>
        <HrKpiExportButton label={title} fileName="pyramide-des-ages" />
      </header>
      <div className="hr-age-content">
        {maxCount > 0 ? (
          <table aria-label="Effectif par tranche d’âge et sexe" className="hr-age-chart">
            <colgroup>
              <col />
              <col className="hr-age-band-column" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Hommes</th>
                <th scope="col">Âge</th>
                <th scope="col">Femmes</th>
              </tr>
            </thead>
            <tbody>
              {bands.map((band) => (
                <tr key={band.label}>
                  <td><AgeBar count={band.men} maxCount={maxCount} side="men" /></td>
                  <th scope="row">{band.label}</th>
                  <td><AgeBar count={band.women} maxCount={maxCount} side="women" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="hr-age-empty">
            {population ? 'Aucun collaborateur avec un âge et un sexe renseignés.' : 'Aucun collaborateur en poste pour les filtres actifs.'}
          </p>
        )}
        {population > 0 ? (
          <div className="hr-age-breakdown">
            <h3>Répartition de l’effectif</h3>
            <dl>
              {breakdown.map(({ key, label, count }) => (
                <div key={key}>
                  <dt><span className={'hr-age-key hr-age-key--' + key} aria-hidden="true" />{label}</dt>
                  <dd><strong>{count}</strong><span>{formatShare.format(count / population)}</span></dd>
                </div>
              ))}
            </dl>
            <p>Sur {population} {population === 1 ? 'personne' : 'personnes'}</p>
          </div>
        ) : null}
      </div>
      {unknownAge > 0 || unknownSexWithAge > 0 ? (
        <ul className="hr-age-data-gaps">
          {unknownAge > 0 ? <li>Âge non disponible · {unknownAge}</li> : null}
          {unknownSexWithAge > 0 ? <li>Âge connu et sexe non renseigné · {unknownSexWithAge}</li> : null}
        </ul>
      ) : null}
    </section>
  );
}
