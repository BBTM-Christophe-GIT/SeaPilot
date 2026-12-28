import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarDays, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSun, Moon, Snowflake, Sun, Wind } from 'lucide-react';
import { useState } from 'react';
import { formatSeaPosition } from '../../../seaOperations/seaOperationCoordinates';
import { skyCondition } from '../weather/MarineBackdrop';
import { beaufort } from '../weather/beaufort';
import { useFleetForecast, type FleetForecastDay } from './fleetForecast';
import { DOCKED_LABEL, type FleetDay, type FleetProject } from './fleetProjects';
import type { FleetPoint } from './useFleetPositions';
import './fleetWeek.css';

interface Props {
  client: SupabaseClient;
  vesselId: number;
  days: FleetDay[];
  point?: FleetPoint;
  preview: boolean;
}

const weekday = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const clock = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const height = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const icons = { clear: Sun, fair: CloudSun, partly: CloudSun, cloudy: Cloud, rain: CloudRain,
  snow: Snowflake, sleet: CloudDrizzle, thunder: CloudLightning, fog: CloudFog };

function projectName(project: FleetProject) {
  return project.code && project.code !== project.name ? project.code + ' · ' + project.name : project.name;
}

function dayLabel(projects: FleetProject[]) {
  return projects.map(projectName).join(' / ') || DOCKED_LABEL;
}

function blocks(days: FleetDay[]) {
  const groups: { name: string; length: number; active: boolean }[] = [];
  for (const { projects } of days) {
    const name = dayLabel(projects);
    const previous = groups.at(-1);
    if (previous?.name === name) previous.length++;
    else groups.push({ name, length: 1, active: !!projects.length });
  }
  return groups;
}

function weatherLabel(row: FleetForecastDay) {
  const sky = skyCondition(row.symbol ?? undefined);
  const wind = row.windKnots == null ? '' : 'Vent ' + Math.round(row.windKnots) + ' nd (' + beaufort(row.windKnots) + ' Bft)'
    + (row.direction != null && row.windKnots > 0 ? ' · ' + Math.round(row.direction) + '°' : '');
  const sea = row.hsMeters == null ? 'Hs indisponible' : 'Hs ' + height.format(row.hsMeters) + ' m';
  return [clock.format(new Date(row.time)) + ' (Paris)', sky?.label, row.temperature != null && Math.round(row.temperature) + ' °C', wind, sea]
    .filter(Boolean).join(' · ');
}

export default function FleetWeek({ client, vesselId, days, point, preview }: Props) {
  const [selected, select] = useState(0);
  // A confirmed position takes precedence today. For future operations use the planned work site.
  const locations = days.map(({ date, projects }, i) => {
    const site = i === 0 && point?.source === 'manual' ? undefined : projects[0]?.position;
    const location = site ?? point;
    return location && { date, latitude: location.latitude, longitude: location.longitude, site: !!site };
  });
  const { status, byDate } = useFleetForecast(client, vesselId, locations.flatMap(p => p ? [p] : []), preview);
  const active = days[selected];
  if (!active) return <p>Planning indisponible.</p>;
  const source = locations[selected];
  const reading = byDate.get(active.date);
  const missing = (index: number) => !locations[index] ? 'Position inconnue'
    : status === 'loading' ? 'Lecture de la météo…' : 'Prévision indisponible';

  return <section className="hv-week" aria-label="Planning sur 7 jours">
    <h3><CalendarDays size={16} />Planning et prévisions <span>{shortDate.format(new Date(days[0].date))} – {shortDate.format(new Date(days.at(-1)!.date))}</span></h3>
    <div className="hv-week-strip">
      <div className="hv-week-days">
        {days.map(({ date, projects }, index) => {
          const row = byDate.get(date);
          const sky = skyCondition(row?.symbol ?? undefined);
          const Icon = sky ? sky.night && sky.kind === 'clear' ? Moon : icons[sky.kind] : row?.windKnots != null ? Wind : null;
          const label = [shortDate.format(new Date(date)), dayLabel(projects),
            row ? weatherLabel(row) : missing(index)].join(' · ');
          return <button type="button" key={date} title={label} aria-label={label} aria-pressed={index === selected} onClick={() => select(index)}>
            <span>{weekday.format(new Date(date)).replace('.', '')}</span><b>{date.slice(-2)}</b>
            {Icon ? <Icon size={18} aria-hidden="true" /> : <span aria-hidden="true">{status === 'loading' && locations[index] ? '…' : '—'}</span>}
            <span>{row?.temperature == null ? '—' : Math.round(row.temperature) + '°'}</span>
            <small>{row?.windKnots == null ? '—' : Math.round(row.windKnots) + ' nd'}</small>
            <small>{row?.windKnots == null ? '—' : beaufort(row.windKnots) + ' Bft'}</small>
            <small className="hv-week-hs">Hs {row?.hsMeters == null ? '—' : height.format(row.hsMeters) + ' m'}</small>
          </button>;
        })}
        {blocks(days).map((group, i) => <span key={i} style={{ gridColumn: 'span ' + group.length }}
          className="hv-week-project" data-project={group.active} title={group.name}>{group.name}</span>)}
      </div>
    </div>
    <div aria-live="polite" className="hv-week-details">
      <strong>{dayLabel(active.projects)}</strong>
      <span>{reading ? weatherLabel(reading) : missing(selected)}</span>
      {source && <small title={formatSeaPosition(source)}>
        {source.site ? 'Zone de mission' : 'Position du navire'}
        {reading && <> · <a href="https://www.met.no/en" target="_blank" rel="noreferrer">MET Norway</a>
          {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></>}
      </small>}
    </div>
  </section>;
}
