import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlanningVisitAgenda, type PlanningVisitAgendaData } from './PlanningVisitAgenda';

function agendaFor(day: string): PlanningVisitAgendaData {
  const project = {
    id: 1, title: 'Campagne en Manche', startsOn: '2026-12-10', endsOn: '2026-12-18', description: '',
    clientName: 'Client', primaryVesselId: 7, primaryVesselName: 'GOURY', secondaryVesselId: null, secondaryVesselName: '',
    eventType: 'operation' as const, responsibleName: '', status: 'Validé', sourceLabel: '',
  };
  const provider = {
    id: 3, name: 'Société de contrôle', address: '', city: '', phone: '', companyEmail: '', supplies: '',
    category: '', serviceType: '', activity: '', specialties: [], contactName: 'Léa Martin',
    contactRole: '', contactPhone: '01 02 03 04 05', contactEmail: 'lea@example.test',
  };
  const manual = {
    id: 8, provider, providerId: 3, vesselId: 7, comments: '', createdAt: '', updatedAt: '', attachments: [],
    occurrences: [
      { id: 1, scheduledOn: '2026-12-17', scheduledAt: '2026-12-17T10:00:00Z' },
      { id: 2, scheduledOn: '2026-12-19', scheduledAt: '2026-12-19T14:00:00Z' },
    ],
  };
  const slot = {
    start: '2026-12-16T23:15:00Z', end: '2026-12-17T01:15:00Z', provider: 'Contrôle technique',
    contactName: 'Alex DURAND', contactPhone: '', contactEmail: 'alex@example.test',
  };
  return {
    day, selected: { type: 'certificate', id: 8 },
    projects: [project, { ...project, id: 2, title: 'Supprimé', cancelledAt: '2026-12-10' },
      { ...project, id: 3, title: 'Terminé', endsOn: '2026-12-16' }],
    visits: [{ ...manual, visitType: 'fire_visit' }, { ...manual, id: 12, visitType: 'technical_stop' }],
    certificates: [{
      key: 'cert-8', visitId: 8, updatedAt: '', vesselId: 7, vesselName: 'GOURY', certificateId: 33,
      documentTitle: 'Franc-bord', location: 'Brest', startsOn: '2026-12-17', endsOn: '2026-12-18',
      appointments: [slot, { ...slot, start: '2026-12-17T22:30:00Z', end: '2026-12-18T02:00:00Z', provider: 'Contrôle de nuit' }],
    }],
  };
}

describe('Agenda de la journée', () => {
  it('regroupe les projets actifs et ordonne les visites en heure de Paris, y compris les créneaux de nuit', () => {
    render(<PlanningVisitAgenda agenda={agendaFor('2026-12-17')} />);
    const agenda = screen.getByRole('region', { name: 'Agenda de la journée' });
    expect(agenda).toHaveTextContent('Campagne en Manche');
    expect(agenda).not.toHaveTextContent(/Supprimé|Terminé|15:00/);
    expect(agenda).toHaveTextContent(/Arrêt Technique.*00:15.*Alex DURAND.*11:00.*Léa MARTIN.*23:30.*24:00/);
    const calls = within(agenda).getAllByRole('link', { name: '01 02 03 04 05' });
    expect(calls).toHaveLength(2);
    for (const link of calls) expect(link).toHaveAttribute('href', 'tel:0102030405');
    expect(within(agenda).getAllByText('Visite sélectionnée')).toHaveLength(2);
  });

  it('affiche le segment du lendemain sans répéter la visite de la veille ou inventer de créneau entre deux dates', () => {
    render(<PlanningVisitAgenda agenda={agendaFor('2026-12-18')} />);
    const agenda = screen.getByRole('region', { name: 'Agenda de la journée' });
    expect(agenda).toHaveTextContent(/Arrêt Technique.*00:00.*03:00.*Contrôle de nuit/);
    expect(agenda).not.toHaveTextContent(/Contrôle technique|Visite Incendie/);
    expect(within(agenda).getByRole('link', { name: 'alex@example.test' })).toHaveAttribute('href', 'mailto:alex@example.test');
  });
});
