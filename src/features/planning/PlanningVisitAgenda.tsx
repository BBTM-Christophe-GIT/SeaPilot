import { useLayoutEffect, useRef } from 'react';
import { BriefcaseBusiness, CalendarDays, Mail, MapPin, Phone, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { contactDisplayName, type PlanningCertificateVisit } from './planningCertificateVisits';
import { formatPlanningDate, utcToPlanningLocalDateTime } from './planningDates';
import type { PlanningProjectRecord } from './planningQueries';
import { planningFleetEventTypeLabel } from './planningViews';
import { planningVesselVisitDateRange, planningVisitTypeLabel, type PlanningVesselVisit } from './planningVisitQueries';
import './planningVisitAgenda.css';

export interface PlanningVisitAgendaData {
  day: string;
  projects: PlanningProjectRecord[];
  certificates: PlanningCertificateVisit[];
  visits: PlanningVesselVisit[];
  selected: { type: 'certificate' | 'manual'; id: number };
}

type Slot = Pick<PlanningCertificateVisit['appointments'][number], 'provider' | 'contactName' | 'contactPhone' | 'contactEmail'> & {
  key: string;
  selected: boolean;
  title: string;
  location: string;
  start: string;
  end: string;
};

const dateHeading = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function dailySlots({ day, visits, certificates, selected }: PlanningVisitAgendaData) {
  const slots: Slot[] = [];
  for (const visit of certificates) {
    if (visit.startsOn > day || visit.endsOn < day) continue;
    visit.appointments.forEach((slot, index) => {
      const start = utcToPlanningLocalDateTime(slot.start);
      const end = utcToPlanningLocalDateTime(slot.end);
      if (start.slice(0, 10) > day || end.slice(0, 10) < day) return;
      slots.push({
        ...slot, key: visit.key + '-' + index, selected: selected.type === 'certificate' && visit.visitId === selected.id,
        title: visit.documentTitle, location: visit.location,
        start: start.startsWith(day) ? start.slice(11) : '00:00',
        end: end.startsWith(day) ? end.slice(11) : '24:00',
      });
    });
  }
  for (const visit of visits) {
    const { provider } = visit;
    const details = {
      title: planningVisitTypeLabel(visit.visitType), provider: provider.name,
      selected: selected.type === 'manual' && selected.id === visit.id,
      contactName: contactDisplayName(provider.contactName),
      contactPhone: provider.contactName ? provider.contactPhone : provider.phone,
      contactEmail: provider.contactName ? provider.contactEmail : provider.companyEmail,
      location: '',
    };
    if (visit.visitType === 'technical_stop') {
      const range = planningVesselVisitDateRange(visit);
      if (range && range.startsOn <= day && day <= range.endsOn) {
        slots.push({ ...details, key: 'stop-' + visit.id, start: '', end: '' });
      }
      continue;
    }
    for (const occurrence of visit.occurrences) {
      if (occurrence.scheduledOn !== day) continue;
      slots.push({
        ...details, key: 'manual-' + visit.id + '-' + occurrence.id,
        start: utcToPlanningLocalDateTime(occurrence.scheduledAt).slice(11), end: '',
      });
    }
  }
  return slots.sort((left, right) => left.start.localeCompare(right.start) || left.title.localeCompare(right.title, 'fr'));
}

export function PlanningVisitAgenda({ agenda, documentUrl }: { agenda: PlanningVisitAgendaData; documentUrl?: string }) {
  const { day } = agenda;
  const slots = dailySlots(agenda);
  const projects = agenda.projects.filter(project => !project.cancelledAt && project.startsOn <= day && day <= (project.endsOn || project.startsOn));
  const firstSelected = slots.find(slot => slot.selected);
  const selectedRow = useRef<HTMLDivElement>(null);
  const projectGroup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = selectedRow.current;
    const viewport = row?.closest<HTMLElement>('.app-dialog__content, .planning-dialog');
    if (!row || !viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.bottom > bounds.bottom || item.top < bounds.top) {
      viewport.scrollTop += item.top - bounds.top - Math.max(56, (bounds.height - item.height) / 2);
    }
  }, [day, firstSelected?.key]);
  return <section className="planning-visit-agenda" aria-label="Agenda de la journée">
    <div className="pva-date">
      <time dateTime={day}>{dateHeading.format(new Date(day + 'T12:00:00Z'))}</time>
      <div className="pva-date-info">
        <small>Heure de Paris</small>
        {projects.length > 0 && <button className="pva-project-link" type="button"
          onClick={() => projectGroup.current?.scrollIntoView({ block: 'nearest' })}>
          <BriefcaseBusiness aria-hidden="true" size={14} />{projects.length} {projects.length === 1 ? 'projet' : 'projets'}
        </button>}
      </div>
    </div>
    {projects.length > 0 && <div ref={projectGroup} className="pva-row is-project">
      <span className="pva-time">Journée</span>
      <div className="pva-body">
        <small><BriefcaseBusiness aria-hidden="true" size={14} /> {projects.length === 1 ? 'Projet' : 'Projets'}</small>
        {projects.map(project => <div key={project.id} className="pva-project">
          <strong>{project.title}</strong>
          <small>{[planningFleetEventTypeLabel(project.eventType), project.clientName,
            project.endsOn && project.startsOn !== project.endsOn
              ? `${formatPlanningDate(project.startsOn)} – ${formatPlanningDate(project.endsOn)}` : '',
          ].filter(Boolean).join(' · ')}</small>
        </div>)}
      </div>
    </div>}
    {slots.map(slot => <div key={slot.key} ref={slot === firstSelected ? selectedRow : undefined}
      className={`pva-row${slot.selected ? ' is-selected' : ''}`}>
      <span className="pva-time">{slot.start || 'Journée'}{slot.end && slot.end !== slot.start && <small>{slot.end}</small>}</span>
      <div className="pva-body">
        <small><CalendarDays aria-hidden="true" size={14} /> {slot.selected ? 'Visite sélectionnée' : 'Visite'}</small>
        <strong>{slot.title}</strong>
        {slot.provider && <span>{slot.provider}</span>}
        {slot.location && <span><MapPin size={14} aria-hidden="true" />{slot.location}</span>}
        {(slot.contactName || slot.contactPhone || slot.contactEmail) && <div className="pva-contact">
          <span><UserRound size={14} aria-hidden="true" />{slot.contactName || 'Contact général'}</span>
          {slot.contactPhone && <a href={`tel:${slot.contactPhone.replace(/\s/g, '')}`}><Phone size={14} aria-hidden="true" />{slot.contactPhone}</a>}
          {slot.contactEmail && <a href={`mailto:${slot.contactEmail}`}><Mail size={14} aria-hidden="true" />{slot.contactEmail}</a>}
        </div>}
        {slot === firstSelected && documentUrl && <Link className="pva-document" to={documentUrl}>Ouvrir le document</Link>}
      </div>
    </div>)}
  </section>;
}
