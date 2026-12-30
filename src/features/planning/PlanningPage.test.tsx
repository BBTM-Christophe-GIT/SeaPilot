import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, Outlet } from 'react-router-dom';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { PlanningPage } from './PlanningPage';
import { daysBetween, formatPlanningDate, shiftPlanningMonths, todayPlanningDate } from './planningDates';
import type { GenericCrewRowData } from './planningGenericCrew';

vi.mock('./planningDates', async (importOriginal) => ({
  ...await importOriginal(),
  todayPlanningDate: () => '2026-06-29',
}));

function mockPlanningLabelMeasurements() {
  // jsdom does not lay out the calendar or measure its text.
  const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    if (!this.classList.contains('planning-project-title')) return 0;
    const bar = this.closest<HTMLElement>('.planning-project-bar');
    const placement = bar?.style.gridColumn || bar?.parentElement?.style.gridColumn || '';
    const span = Number(/span (\d+)/.exec(placement)?.[1] ?? 1);
    const dayWidth = Number.parseFloat(bar?.closest<HTMLElement>('.planning-calendar-scroll')?.style.getPropertyValue('--planning-day-width') || '52');
    return span * dayWidth - 6;
  });
  const offsetWidth = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('planning-project-title-measure')) return (this.dataset.text?.length ?? 0) * 6 + 32;
    if (this.classList.contains('planning-mission-caption-measure')) return (this.dataset.text?.length ?? 0) * 6;
    return 0;
  });
  onTestFinished(() => { clientWidth.mockRestore(); offsetWidth.mockRestore(); });
}

const assignmentFunctionOptions = [
  'Capitaine',
  'Chef Mécanicien',
  '2nd Capitaine',
  '2nd Mécanicien',
  "Maître d'Equipage",
  'Matelot polyvalent',
  'Matelot Qualifié',
  'Stagiaire',
];

const vesselRow = { id: 1, name: 'COTENTIN', acronym: 'CTN', active: true };
const secondVesselRow = { id: 2, name: 'SUROIT', acronym: 'SRT', active: true };
const captainRow = {
  id: 10,
  first_name: 'Jean',
  last_name: 'MARTIN',
  function_label: 'Capitaine',
  grade_label: 'Officier',
  role_label: null,
  contract_type: 'CDI',
  hired_on: '2020-01-01',
  departed_on: null,
  active: true,
};
const crewRow = {
  id: 11,
  first_name: 'Paul',
  last_name: 'DURAND',
  function_label: 'Matelot',
  grade_label: 'Matelot',
  role_label: null,
  contract_type: 'CDI',
  hired_on: '2022-01-01',
  departed_on: null,
  active: true,
};
const secondCrewRow = { ...crewRow, id: 12, first_name: 'Luc', last_name: 'MOREL', function_label: 'Mécanicien' };
const departedCrewRow = {
  ...crewRow,
  id: 13,
  first_name: 'Alain',
  last_name: 'ANCIEN',
  departed_on: null,
  active: false,
};
const futureDepartureCrewRow = {
  ...crewRow,
  id: 14,
  first_name: 'Camille',
  last_name: 'FUTURE',
  departed_on: '2099-12-31',
  active: false,
};
const pastDepartureCrewRow = {
  ...crewRow,
  id: 15,
  first_name: 'Étienne',
  last_name: 'PASSÉ',
  departed_on: '2000-01-01',
  active: false,
};
const todayDepartureCrewRow = {
  ...crewRow,
  id: 16,
  first_name: 'Aline',
  last_name: 'AUJOURD’HUI',
  departed_on: todayPlanningDate(),
  active: false,
};
const emptyBoardRow = {
  id: 900,
  vessel_id: 1,
  person_id: 13,
  watch_group: 'Affectation',
  function_label: 'Matelot',
  created_at: '2026-07-17T08:00:00Z',
};
const assignmentRow = {
  id: 100,
  vessel_id: 1,
  captain_person_id: 10,
  crew_person_id: 11,
  starts_on: '2026-07-01',
  ends_on: '2026-07-14',
  assignment_role: 'Pont',
  source_label: 'seapilot',
};
const assignmentOverviewRow = {
  ...assignmentRow,
  vessel_name: 'COTENTIN',
  captain_name: 'Jean MARTIN',
  crew_name: 'Paul DURAND',
};
const planningDayRow = {
  id: 200,
  crew_name: 'Paul DURAND',
  captain_name: 'Jean MARTIN',
  vessel_name: 'COTENTIN',
  manual_vessel_name: null,
  work_date: '2026-07-01',
  disembark_on: '2026-07-14',
  year_number: 2026,
  month_number: 7,
  month_label: 'Juillet',
  day_number: 1,
  function_label: 'Pont',
  sailor_status: 'Embarqué',
  day_status: 'Travaille',
  rhythm_label: '12h',
  watch_group: 'Bordée 1',
  slot365: 'SLOT-123',
  departure_on: '2026-07-01',
  worked_hours: 10.5,
  rest_24h: 14,
  cumulative_7d: 60,
  comments: 'RAS',
  source_label: 'sharepoint',
};
const planningPeriodRow = {
  id: 300,
  crew_name: 'Paul DURAND',
  vessel_name: 'COTENTIN',
  manual_vessel_name: null,
  watch_group: 'Bordée 1',
  function_label: 'Pont',
  sailor_status: 'Embarqué',
  starts_on: '2026-07-01',
  ends_on: '2026-07-14',
  year_number: 2026,
  comments: 'Rotation A',
  slot365_source_id: '200',
  slot365_source_key: 'SLOT-123',
  source_label: 'sharepoint',
};
const planningLocationRow = {
  ...planningDayRow,
  id: 201,
  person_id: null,
  vessel_id: 1,
  crew_name: '',
  captain_name: '',
  work_date: '2026-07-14',
  disembark_on: null,
  day_number: 14,
  function_label: '',
  sailor_status: '',
  day_status: 'Lieu du personnel',
  rhythm_label: '',
  watch_group: '',
  slot365: '',
  departure_on: null,
  worked_hours: null,
  rest_24h: null,
  cumulative_7d: null,
  comments: 'Cherbourg',
  source_label: 'seapilot-vessel-location',
};
const planningProjectRow = {
  id: 600,
  title: 'Transit Cherbourg',
  starts_on: '2026-07-08',
  ends_on: '2026-07-10',
  description: 'Mise en place',
  client_name: 'BBTM',
  primary_vessel_id: 1,
  primary_vessel_name: 'COTENTIN',
  secondary_vessel_id: null,
  secondary_vessel_name: null,
  event_type: 'transit',
  responsible_name: 'Jean MARTIN',
  status: 'Confirmé',
  source_label: 'seapilot',
};
const outOfProjectRow = {
  ...planningProjectRow,
  id: 604,
  catalog_project_id: null,
  title: 'HP - Essais de sécurité',
  starts_on: '2026-07-22',
  ends_on: '2026-07-22',
  event_type: 'operation',
  status: 'Brouillon',
  source_label: 'seapilot-hors-projet',
};
const medicalDocumentRow = {
  id: 400,
  person_id: 11,
  person_name: 'Paul DURAND',
  category_key: 'medical',
  title: 'Visite médicale',
  status: 'expired',
  expires_on: '2026-07-15',
  requires_captain_validation: false,
  medical_restriction: null,
  medical_unfit: false,
  file_url: null,
};
const requestedLeaveRow = {
  id: 700,
  person_id: 11,
  absence_type: 'leave',
  starts_at: '2026-07-06T06:00:00Z',
  ends_at: '2026-07-09T16:00:00Z',
  reason: '',
  status: 'requested',
  requested_by: 'user-sailor',
  reviewed_by: null,
  reviewed_at: null,
  review_comment: null,
  created_at: '2026-07-01T08:00:00Z',
  updated_at: '2026-07-01T08:00:00Z',
};
const approvedLeaveRow = {
  ...requestedLeaveRow,
  id: 701,
  starts_at: '2026-07-06T06:00:00Z',
  ends_at: '2026-07-09T16:00:00Z',
  status: 'approved',
  reviewed_by: 'user-admin',
  reviewed_at: '2026-07-02T08:00:00Z',
};
const rejectedLeaveRow = {
  ...requestedLeaveRow,
  id: 702,
  status: 'rejected',
  reviewed_by: 'user-admin',
  reviewed_at: '2026-07-02T08:00:00Z',
  review_comment: 'Effectif insuffisant',
};
const cancelledLeaveRow = {
  ...requestedLeaveRow,
  id: 703,
  status: 'cancelled',
  reviewed_by: 'user-sailor',
  reviewed_at: '2026-07-02T08:00:00Z',
};
const publicationRow = {
  id: 500,
  vessel_id: null,
  scope_key: 'fleet',
  starts_on: '2026-06-29',
  ends_on: '2026-08-16',
  status: 'published',
  current_version: 1,
  comment: 'Version opérationnelle',
  submitted_at: '2026-07-13T08:00:00Z',
  submitted_by: 'user-submit',
  submitted_by_name: 'Armement BBTM',
  validated_at: '2026-07-13T09:00:00Z',
  validated_by: 'user-validate',
  validated_by_name: 'Direction BBTM',
  published_at: '2026-07-13T10:00:00Z',
  published_by: 'user-publish',
  published_by_name: 'Direction BBTM',
  locked_at: '2026-07-13T08:00:00Z',
  locked_by: 'user-submit',
  locked_by_name: 'Armement BBTM',
  updated_at: '2026-07-13T10:00:00Z',
  updated_by: 'user-publish',
  updated_by_name: 'Direction BBTM',
};

type AuxiliaryResource = 'absences' | 'providers' | 'visits' | 'audits' | 'certificateVisits';
type AuxiliaryResponse = { data: unknown[] | null; error: unknown };
function deferredAuxiliaryResponse() {
  let resolve!: (response: AuxiliaryResponse) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<AuxiliaryResponse>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

function createClient(options: {
  holidayButton?: boolean;
  holidaysEnabled?: boolean;
  crewPreferences?: { name_format: string; sort_order: string };
  fleetFunctionOrder?: string[];
  vessels?: unknown[];
  people?: unknown[];
  assignments?: unknown[];
  boardRows?: unknown[];
  days?: unknown[];
  periods?: unknown[];
  projects?: unknown[];
  certificates?: unknown[];
  certificateResponses?: { data: unknown[] | null; error: null | { code: string; message: string } }[];
  hrDocuments?: unknown[];
  rules?: unknown[];
  publications?: unknown[];
  versions?: unknown[];
  history?: unknown[];
  handovers?: unknown[];
  handoverPositions?: unknown[];
  derogations?: unknown[];
  derogationHistory?: unknown[];
  absences?: unknown[];
  publishedSnapshot?: Record<string, unknown>;
  createdAssignment?: unknown;
  createdProject?: unknown;
  updatedProject?: unknown;
  transitionedPublication?: unknown;
  assistantAccess?: unknown[];
  operationDocuments?: unknown[];
  matrices?: unknown[];
  manningRequirements?: unknown[];
  createdBoardRow?: unknown;
  genericCrewRows?: GenericCrewRowData[];
  planningAudits?: unknown[];
  hrTrainings?: unknown[];
  vesselResponses?: Array<{ data: unknown[] | null; error: unknown }>;
  auxiliaryResponses?: Partial<Record<AuxiliaryResource, Array<AuxiliaryResponse | Promise<AuxiliaryResponse>>>>;
} = {}) {
  const nextAuxiliaryResponse = (resource: AuxiliaryResource, data: unknown[] = []) =>
    Promise.resolve(options.auxiliaryResponses?.[resource]?.shift() ?? { data, error: null });
  const dayScope = vi.fn();
  const assignmentScope = vi.fn();
  const pagedPeopleRead = (rows: () => unknown[], scope: typeof dayScope) => {
    let filter: { column: string; ids: number[] } | null = null;
    const query = {
      in: (column: string, ids: number[]) => { scope(column, ids); filter = { column, ids }; return query; },
      order: () => query,
      range: async (start: number, end: number) => ({ data: rows().filter((row) => !filter
        || filter.ids.includes(Number((row as Record<string, unknown>)[filter.column]))).slice(start, end + 1), error: null }),
    };
    return { select: () => query };
  };
  const insertAssignment = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({ data: options.createdAssignment || assignmentRow, error: null }),
    }),
  });
  const insertProjectSingle = vi.fn().mockResolvedValue({ data: options.createdProject || planningProjectRow, error: null });
  const insertProject = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: insertProjectSingle }) });
  const updateProjectSingle = vi.fn().mockResolvedValue({ data: options.updatedProject || planningProjectRow, error: null });
  const updateProjectEq = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: updateProjectSingle }) });
  const updateProject = vi.fn().mockReturnValue({ eq: updateProjectEq });
  const deleteProject = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
  const updateAssignmentEq = vi.fn().mockResolvedValue({ error: null });
  const updateAssignment = vi.fn().mockReturnValue({ eq: updateAssignmentEq });
  const vesselOrder = vi.fn();
  options.vesselResponses?.forEach((response) => vesselOrder.mockResolvedValueOnce(response));
  vesselOrder.mockResolvedValue({ data: options.vessels ?? [vesselRow], error: null });
  const from = vi.fn().mockImplementation((table: string) => {
    if (table === 'planning_collective_bands') {
      return { select: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) };
    }
    if (table === 'planning_fleet_display_settings') {
      return { select: () => ({ maybeSingle: async () => ({ data: { function_order: options.fleetFunctionOrder || [] }, error: null }) }) };
    }
    if (table === 'planning_generic_crew_rows') {
      return { select: () => ({ order: () => ({ range: async () => ({ data: options.genericCrewRows || [], error: null }) }) }) };
    }
    if (table === 'planning_crew_display_preferences') {
      return { select: () => ({ maybeSingle: async () => ({ data: options.crewPreferences ?? null, error: null }) }) };
    }
    if (table === 'vessels') {
      return { select: vi.fn().mockReturnValue({ order: vesselOrder }) };
    }
    if (table === 'people') {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.people ?? [captainRow, crewRow], error: null }) }),
        }),
      };
    }
    if (table === 'planning_crew_balance_checkpoints') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockReturnValue({ range: vi.fn().mockResolvedValue({ data: [], error: null }) }) }) };
    }
    if (table === 'planning_days') {
      return pagedPeopleRead(() => options.days ?? [], dayScope);
    }
    if (table === 'planning_periods') {
      return {
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                range: vi.fn().mockResolvedValue({ data: options.periods ?? [], error: null }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === 'planning_board_rows') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.boardRows ?? [], error: null }) }) };
    }
    if (table === 'planning_operations_view') {
      return {
        select: vi.fn().mockReturnValue({ order: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.projects ?? [], error: null }) }) }),
      };
    }
    if (table === 'planning_projects') {
      return {
        insert: insertProject,
        update: updateProject,
        delete: deleteProject,
      };
    }
    if (table === 'fleet_certificates') {
      return { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue(options.certificateResponses?.shift() ?? { data: options.certificates ?? [], error: null }) }) };
    }
    if (table === 'annual_reviews') return { select: () => ({ in: () => ({ order: () => ({ data: [] }) }) }) };
    if (table === 'hr_documents') {
      return { select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: options.hrDocuments ?? [], error: null }) };
    }
    if (table === 'planning_rules') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.rules ?? [], error: null }) }) };
    }
    if (table === 'planning_publications') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.publications ?? [], error: null }) }) };
    }
    if (table === 'planning_versions') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.versions ?? [], error: null }) }) };
    }
    if (table === 'planning_handovers') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.handovers ?? [], error: null }) }) };
    }
    if (table === 'planning_handover_positions') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.handoverPositions ?? [], error: null }) }) };
    }
    if (table === 'planning_derogations') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.derogations ?? [], error: null }) }) };
    }
    if (table === 'planning_absences') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockImplementation(() => {
        const response = nextAuxiliaryResponse('absences', options.absences);
        return Object.assign(response, { eq: () => response });
      }) }) };
    }
    if (table === 'service_providers') {
      return { select: () => ({ eq: () => ({ order: () => nextAuxiliaryResponse('providers') }) }) };
    }
    if (table === 'fleet_certificate_visits') {
      return { select: () => ({ in: () => ({ order: () => ({ range: () => nextAuxiliaryResponse('certificateVisits') }) }) }) };
    }
    if (table === 'vessel_visits') {
      return { select: () => ({ order: () => nextAuxiliaryResponse('visits') }) };
    }
    if (table === 'planning_conflict_cases' || table === 'planning_conflict_case_history') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: [], error: null }) }) };
    }
    if (table === 'planning_manning_matrices') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.matrices ?? [], error: null }) }) };
    }
    if (table === 'planning_manning_requirements') {
      return { select: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.manningRequirements ?? [], error: null }) }) };
    }
    if (table === 'planning_change_log') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ order: vi.fn().mockResolvedValue({ data: options.derogationHistory ?? [], error: null }) }),
          order: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue({ data: options.history ?? [], error: null }) }),
        }),
      };
    }
    if (table === 'project_generated_documents') {
      const order = vi.fn().mockResolvedValue({ data: options.operationDocuments ?? [], error: null });
      const documentTypeEq = vi.fn().mockReturnValue({ order });
      const occurrenceEq = vi.fn().mockReturnValue({ eq: documentTypeEq });
      return { select: vi.fn().mockReturnValue({ eq: occurrenceEq }) };
    }
    if (table === 'planning_assignments') return { insert: insertAssignment, update: updateAssignment,
      ...pagedPeopleRead(() => options.assignments ?? [assignmentOverviewRow], assignmentScope) };
    throw new Error(`Unexpected table ${table}`);
  });
  const rpc = vi.fn().mockImplementation((functionName: string, args: Record<string, unknown> = {}) => {
    if (functionName === 'planning_save_generic_crew_row') {
      const row: GenericCrewRowData = { id: Number(args.p_row_id || 991), vessel_id: Number(args.p_vessel_id),
        watch_group: String(args.p_watch_group), function_label: String(args.p_function_label),
        periods: args.p_periods as GenericCrewRowData['periods'], revision: Number(args.p_expected_revision || 0) + 1 };
      if (options.genericCrewRows) options.genericCrewRows.splice(0, options.genericCrewRows.length, row);
      return Promise.resolve({ data: row, error: null });
    }
    if (functionName === 'planning_resolve_generic_crew_row') {
      const row = options.genericCrewRows?.find((item) => item.id === args.p_row_id);
      if (row) {
        options.assignments?.push(...row.periods.map((period, index) => ({ ...assignmentOverviewRow, id: 1991 + index,
          crew_person_id: args.p_person_id, crew_name: 'Jean MARTIN', assignment_role: row.function_label,
          starts_on: period.startsOn, ends_on: period.endsOn, status_label: period.status, comments: period.comments,
        })));
        options.genericCrewRows?.splice(0);
      }
      return Promise.resolve({ data: 991, error: null });
    }
    if (functionName === 'read_planning_periods') {
      return Promise.resolve({ data: { revision: JSON.stringify(options.periods ?? []), periods: options.periods ?? [] }, error: null });
    }
    if (functionName === 'save_planning_crew_balance') return Promise.resolve({ data: null, error: null });
    if (functionName === 'save_planning_assignment_day_states' || functionName === 'save_planning_assignment_day_details_range') {
      return Promise.resolve({ data: 1, error: null });
    }
    if (functionName === 'planning_audits_overview') {
      return nextAuxiliaryResponse('audits', options.planningAudits);
    }
    if (functionName === 'planning_holiday_permissions') {
      return Promise.resolve({ data: {
        allowed: options.holidayButton ?? true,
        enabled: options.holidaysEnabled ?? false,
        admin: options.holidayButton ?? true, direction: true, armement: true, capitaine: true, marin: true,
      }, error: null });
    }
    if (functionName === 'planning_save_holiday_preference') {
      options.holidaysEnabled = args.p_enabled === true;
      return Promise.resolve({ data: options.holidaysEnabled, error: null });
    }
    if (functionName === 'planning_hr_trainings') {
      return { order: () => ({ range: async () => ({ data: options.hrTrainings ?? [] }) }) };
    }
    if (functionName === 'planning_assignment_overview_with_revisions') {
      return Promise.resolve({ data: options.assignments ?? [assignmentOverviewRow], error: null });
    }
    if (functionName === 'planning_release_history') {
      return Promise.resolve({ data: options.versions ?? [], error: null });
    }
    if (functionName === 'latest_planning_release') {
      return Promise.resolve({
        data: options.publishedSnapshot ? {
          release: options.versions?.[0] ?? {
            id: 1,
            publication_id: 1,
            version_number: 1,
            comment: '',
            created_at: '2026-07-13T10:00:00Z',
            created_by: 'user-publish',
            created_by_name: 'Direction BBTM',
          },
          snapshot: options.publishedSnapshot,
        } : null,
        error: null,
      });
    }
    if (functionName === 'publish_planning_release') {
      return Promise.resolve({
        data: options.versions?.[0] ?? {
          id: 1,
          publication_id: 1,
          version_number: 1,
          comment: '',
          created_at: '2026-07-13T10:00:00Z',
          created_by: 'user-publish',
          created_by_name: 'Direction BBTM',
        },
        error: null,
      });
    }
    if (functionName === 'review_planning_absence' || functionName === 'save_planning_absence' || functionName === 'move_planning_approved_absence') {
      return Promise.resolve({ data: 1, error: null });
    }
    if (functionName === 'transition_planning_publication') {
      return Promise.resolve({
        data: options.transitionedPublication ?? { ...publicationRow, status: 'pending_validation', current_version: 0, published_at: null },
        error: null,
      });
    }
    if (functionName === 'get_planning_assistant_access') {
      return Promise.resolve({ data: options.assistantAccess ?? [{ has_access: true, access_mode: 'administrator', expires_on: null, can_manage_pilots: true }], error: null });
    }
    if (functionName === 'save_planning_vessel_day_location') {
      return Promise.resolve({ data: 201, error: null });
    }
    if (functionName === 'save_planning_assignment_day_note') {
      return Promise.resolve({ data: 202, error: null });
    }
    if (functionName === 'save_planning_assignment_day_state' || functionName === 'save_planning_assignment_day_details') {
      return Promise.resolve({ data: 202, error: null });
    }
    if (functionName === 'apply_planning_grid_cells') {
      return Promise.resolve({ data: { savedCells: 1, createdAssignments: 1 }, error: null });
    }
    if (functionName === 'remove_planning_grid_cells') {
      return Promise.resolve({ data: { deletedCells: 1, affectedAssignments: 1, createdSplits: 0 }, error: null });
    }
    if (functionName === 'resolve_planning_grid_conflict_cells') {
      return Promise.resolve({ data: { deletedCells: 1, affectedAssignments: 1, createdSplits: 0 }, error: null });
    }
    if (functionName === 'move_planning_grid_cells') {
      return Promise.resolve({ data: { applied: { savedCells: 1, createdAssignments: 1 }, removed: { deletedCells: 1, affectedAssignments: 1, createdSplits: 0 } }, error: null });
    }
    if (functionName === 'create_planning_board_assignments') {
      return Promise.resolve({ data: [301], error: null });
    }
    if (functionName === 'add_planning_board_row_for_month') {
      if (options.createdBoardRow && options.boardRows) options.boardRows.push(options.createdBoardRow);
      return Promise.resolve({ data: 901, error: null });
    }
    if (functionName === 'delete_planning_board_row') {
      return Promise.resolve({ data: 900, error: null });
    }
    if (functionName === 'planning_project_catalog') {
      return Promise.resolve({
        data: [{
          id: 701,
          project_code: 'P267',
          title: 'Remorquage Cherbourg',
          client_name: 'Cherbourg Port',
          status: 'Confirmé',
          description: 'Mission portuaire',
          starts_on: '2026-07-18',
          ends_on: '2026-07-19',
        }],
        error: null,
      });
    }
    if (functionName === 'planning_project_clients') {
      return Promise.resolve({ data: [{ id: 50, name: 'Cherbourg Port', active: true }], error: null });
    }
    throw new Error(`Unexpected RPC ${functionName}`);
  });
  return { client: { from, rpc }, from, rpc, insertAssignment, insertProject, updateProject, deleteProject, updateAssignment, vesselOrder, dayScope, assignmentScope };
}

describe('PlanningPage cockpit', () => {
  it('marks every row of a holiday column across views and preserves mission and status selection', async () => {
    const user = userEvent.setup();
    const office = { ...vesselRow, name: 'Armement - Cherbourg', asset_kind: 'office' };
    const { client } = createClient({
      vessels: [office, secondVesselRow], people: [captainRow, crewRow],
      assignments: [
        { ...assignmentOverviewRow, vessel_name: office.name },
        { ...assignmentOverviewRow, id: 101, vessel_name: secondVesselRow.name, vessel_id: secondVesselRow.id,
          starts_on: '2026-05-01', ends_on: '2026-05-10' },
      ],
      days: [], periods: [],
      projects: [{ ...planningProjectRow, primary_vessel_name: secondVesselRow.name,
        primary_vessel_id: secondVesselRow.id, starts_on: '2026-07-14', ends_on: '2026-07-15' }],
    });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    const button = await screen.findByRole('button', { name: 'Jours fériés', pressed: false });
    await screen.findByRole('button', { name: 'Replier Armement - Cherbourg' });
    const july = '[data-holiday-date="2026-07-14"]';
    const may = '[data-holiday-date="2026-05-08"]';
    expect(container.querySelector(july)).toBeNull();
    const expectHolidayColumn = () => {
      const rows = container.querySelectorAll('.planning-timeline-row');
      expect(rows.length).toBeGreaterThan(0);
      const markers = container.querySelectorAll(`.planning-timeline-row > ${july}`);
      expect(markers).toHaveLength(rows.length);
      expect(new Set([...markers].map(marker => marker.parentElement)).size).toBe(rows.length);
      for (const marker of markers) {
        expect(marker).toHaveClass('planning-holiday-cell');
        expect(marker).toHaveAttribute('aria-hidden', 'true');
        expect(marker).toBeEmptyDOMElement();
      }
      expect(container.querySelector('[data-holiday-date="2026-07-15"]')).toBeNull();
      expect(screen.getAllByText('Fête nationale')).toHaveLength(1);
    };
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expectHolidayColumn();
    expect(container.querySelector(`[data-vessel="SUROIT"] > ${july}`)).toBeInTheDocument();
    expect(container.querySelector(`[data-vessel="Armement - Cherbourg"] > ${july}`)).toBeInTheDocument();
    expect(container.querySelector(`.is-fleet-board > ${july}`)).toBeInTheDocument();
    const header = screen.getByRole('img', { name: 'Jour férié · Fête nationale · 14/07/2026' });
    expect(header.parentElement).toContainElement(screen.getByText('Statut collectif', { selector: '.planning-band-heading' }));
    const mission = screen.getByRole('button', { name: /Transit Transit Cherbourg/ });
    await user.click(mission);
    expect(mission).toHaveClass('is-selected');
    const status = container.querySelector<HTMLButtonElement>('.is-crew .planning-crew-bar')!;
    await user.click(status);
    expect(status).toHaveClass('is-selected');
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expectHolidayColumn();
    expect(container.querySelector(`.is-crew > ${may}`)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    expectHolidayColumn();
    expect(container.querySelector(`.is-projects-only > ${july}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Transit Transit Cherbourg/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Jours fériés', pressed: true }));
    expect(container.querySelector('[data-holiday-date]')).toBeNull();
    expect(screen.queryByText('Fête nationale')).toBeNull();
    expect(screen.getByRole('button', { name: /Transit Transit Cherbourg/ })).toBeVisible();
  });

  it('restores both states of the holiday button on reopening without writing on load', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({
      vessels: [{ ...vesselRow, name: 'Armement - Cherbourg', asset_kind: 'office' }],
      assignments: [{ ...assignmentOverviewRow, vessel_name: 'Armement - Cherbourg' }],
      days: [], periods: [], projects: [],
    });
    const open = () => render(<PlanningPage client={client as never} roles={['admin']} />);
    const control = (pressed: boolean) => screen.findByRole('button', { name: 'Jours fériés', pressed });
    const writes = () => rpc.mock.calls.filter(([name]) => name === 'planning_save_holiday_preference');
    const first = open();
    await user.click(await control(false));
    await waitFor(() => expect(writes()).toHaveLength(1));
    first.unmount();
    const next = open();
    const button = await control(true);
    await screen.findByRole('button', { name: 'Replier Armement - Cherbourg' });
    expect(next.container.querySelector('[data-holiday-date="2026-07-14"]')).toBeEmptyDOMElement();
    expect(screen.getByText('Fête nationale')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    await user.click(button);
    await waitFor(() => expect(writes()).toHaveLength(2));
    next.unmount();
    const last = open();
    await control(false);
    expect(last.container.querySelector('[data-holiday-date]')).toBeNull();
    expect(writes()).toEqual([
      ['planning_save_holiday_preference', { p_enabled: true }],
      ['planning_save_holiday_preference', { p_enabled: false }],
    ]);
  });

  it('hides the holiday control for a disabled profile', async () => {
    const { client, rpc } = createClient({ holidayButton: false, holidaysEnabled: true });
    const { container } = render(<PlanningPage client={client as never} roles={['admin', 'marin']} />);
    await screen.findByRole('button', { name: 'Replier COTENTIN' });
    expect(rpc).toHaveBeenCalledWith('planning_holiday_permissions');
    expect(screen.queryByRole('button', { name: 'Jours fériés' })).toBeNull();
    expect(container.querySelector('[data-holiday-date]')).toBeNull();
  });

  it.each(['admin', 'direction'] as const)('lets %s toggle contract departures in both personnel views', async (role) => {
    const user = userEvent.setup();
    const { client } = createClient({
      people: [captainRow, { ...crewRow, departed_on: '2026-07-08' }, pastDepartureCrewRow],
      assignments: [{ ...assignmentOverviewRow, starts_on: '2026-06-29' }],
      periods: [],
      days: [],
    });
    const { container } = render(<PlanningPage client={client as never} roles={[role]} />);
    await screen.findByRole('button', { name: 'Replier COTENTIN' });
    const toggle = screen.getByRole('switch', { name: 'Fins de contrat' });
    expect(toggle).toBeChecked();
    const label = 'Fin de contrat de Paul DURAND le 08/07/2026';
    expect(screen.getByRole('img', { name: label }).closest('.is-fleet-person')).toBeInTheDocument();
    const line = container.querySelector<HTMLElement>('.planning-contract-departure-line');
    expect(line?.style.gridColumn).toBe(`${daysBetween('2026-04-29', '2026-06-29') + 2} / span 10`);
    await user.click(toggle);
    expect(container.querySelector('.planning-contract-departure-line')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.getByRole('switch', { name: 'Fins de contrat' })).not.toBeChecked();
    expect(screen.queryByRole('img', { name: label })).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Fins de contrat' }));
    expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
  });

  it.each(['admin', 'direction', 'armement'] as const)('shows the editable confirmed visit to %s on a ship without crew or module link and removes it when cancelled', async (role) => {
    const user = userEvent.setup();
    const visit = {
      id: 501, certificate_id: 13, updated_at: '2026-06-20T08:30:00Z', status: 'confirmed', location: 'Cherbourg',
      scheduled_start: '2026-06-29T22:30:00Z', scheduled_end: '2026-06-30T00:00:00Z',
      certificate: { vessel_id: 2, vessel_name: 'ANCIEN NOM', document_title: 'Extincteurs', is_active_fleet: true },
      assignments: [{ provider: { name: 'SERVAUX' }, scheduled_start: '2026-06-29T22:30:00Z', scheduled_end: '2026-06-30T00:00:00Z' }],
    };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow], assignments: [], boardRows: [], days: [], periods: [], projects: [], people: [],
      auxiliaryResponses: { certificateVisits: [
        { data: [visit, { ...visit, id: 502, certificate: null }], error: null },
        { data: [{ ...visit, status: 'cancelled' }], error: null },
      ] },
    });
    const { container } = render(<PlanningPage client={client as never} roles={[role]} />);
    const button = await screen.findByRole('button', { name: 'Visite · Extincteurs, SUROIT, 30/06/2026' });
    expect(container.querySelectorAll('[data-certificate-visit-id]')).toHaveLength(1);
    expect(button.closest('.is-fleet')).toHaveTextContent('SUROIT');
    expect(button.style.gridColumn).toBe(`${daysBetween('2026-04-29', '2026-06-30') + 2} / span 1`);
    await user.click(button);
    const dialog = screen.getByRole('dialog', { name: 'Visite de certificat' });
    expect(within(dialog).getByText('SERVAUX')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('00:30');
    expect(within(dialog).getByRole('button', { name: 'Modifier' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Annuler la visite' })).toBeEnabled();
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(container.querySelector('[data-certificate-visit-id]')).not.toBeInTheDocument());
  });

  it('edits a planned certificate visit directly in the preview calendar and preserves the vessel filter and document link', async () => {
    const user = userEvent.setup();
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchFleetCertificates } = await import('../fleetCertificates/fleetCertificateQueries');
    const { saveFleetCertificateVisit } = await import('../fleetCertificates/fleetCertificateVisits');
    const document = (await fetchFleetCertificates(client)).find((item) => item.vesselName === 'LE ROZEL')!;
    const slot = { scheduledStart: '2026-07-02T08:30:00Z', scheduledEnd: '2026-07-02T10:00:00Z' };
    const visitId = await saveFleetCertificateVisit(client, {
      certificateId: document.id, ...slot, location: 'Cherbourg', purpose: 'Visite', notes: '',
      assignments: [{ ...slot, providerId: 9801, specialtyId: 9811, contactId: null }],
    });
    const context = { roles: ['admin'], client, previewMode: true, visibleModules: [{ key: 'certificates' }] };
    const { container } = render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}><Route index element={<PlanningPage />} /></Route></Routes></MemoryRouter>);
    const oldLabel = `Visite · ${document.documentTitle}, LE ROZEL, 02/07/2026`;
    const button = await screen.findByRole('button', { name: oldLabel });
    expect(button).toHaveAttribute('data-certificate-visit-id', String(visitId));
    expect(button.closest('.is-fleet')).toHaveTextContent('LE ROZEL');
    await user.click(screen.getByRole('button', { name: /Filtres/ }));
    await user.selectOptions(screen.getByLabelText('Filtre navire'), 'LE ROZEL');
    await user.click(screen.getByRole('button', { name: oldLabel }));
    const dialog = screen.getByRole('dialog', { name: 'Visite de certificat' });
    expect(within(dialog).getByRole('link', { name: 'Ouvrir le document' })).toHaveAttribute('href', `/modules/certificates?certificate=${document.id}&preview=1`);
    await user.click(within(dialog).getByRole('button', { name: 'Modifier' }));
    const editor = await screen.findByRole('dialog', { name: 'Modifier une visite prestataire' }, { timeout: 5000 });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(within(editor).getByLabelText('Début de l’intervention')).toHaveValue('2026-07-02T10:30');
    await user.selectOptions(within(editor).getByRole('combobox', { name: 'Prestataire' }), '9803');
    await user.click(within(editor).getByRole('button', { name: 'Annuler' }));
    const detail = screen.getByRole('dialog', { name: 'Visite de certificat' });
    expect(detail).toHaveTextContent('SERVAUX');

    await user.click(within(detail).getByRole('button', { name: 'Modifier' }));
    const form = within(await screen.findByRole('dialog', { name: 'Modifier une visite prestataire' }));
    const provider = form.getByRole('combobox', { name: 'Prestataire' });
    expect(provider).toHaveValue('9801');
    await user.selectOptions(provider, '9803');
    fireEvent.change(form.getByLabelText('Début de l’intervention'), { target: { value: '2026-07-07T00:30' } });
    fireEvent.change(form.getByLabelText('Fin de l’intervention'), { target: { value: '2026-07-07T03:00' } });
    await user.click(form.getByRole('button', { name: 'Enregistrer les modifications' }));

    const updated = await screen.findByRole('button', { name: `Visite · ${document.documentTitle}, LE ROZEL, 07/07/2026` });
    expect(updated).toHaveAttribute('data-certificate-visit-id', String(visitId));
    expect(container.querySelectorAll(`[data-certificate-visit-id="${visitId}"]`)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: oldLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filtre navire')).toHaveValue('LE ROZEL');
    await user.click(updated);
    const updatedDetail = screen.getByRole('dialog', { name: 'Visite de certificat' });
    expect(updatedDetail).toHaveTextContent('00:30');
    expect(updatedDetail).toHaveTextContent('APAVE');
    expect(updatedDetail).not.toHaveTextContent('SERVAUX');
  });

  it('cancels every slot of one certificate visit from its second marker without losing the selected vessel', async () => {
    const user = userEvent.setup();
    const { previewSupabaseClient: client } = await import('../preview/previewSupabaseClient');
    const { fetchFleetCertificates } = await import('../fleetCertificates/fleetCertificateQueries');
    const { fetchFleetCertificateVisits, saveFleetCertificateVisit } = await import('../fleetCertificates/fleetCertificateVisits');
    const document = (await fetchFleetCertificates(client)).find((item) => item.vesselName === 'SUROIT')!;
    const first = { providerId: 9803, specialtyId: 9814, contactId: 9824, scheduledStart: '2026-07-10T08:00:00Z', scheduledEnd: '2026-07-10T10:00:00Z' };
    const last = { providerId: 9801, specialtyId: 9811, contactId: 9822, scheduledStart: '2026-07-13T12:00:00Z', scheduledEnd: '2026-07-13T13:00:00Z' };
    const visitId = await saveFleetCertificateVisit(client, {
      certificateId: document.id, location: 'Cherbourg', purpose: 'Visite', notes: '',
      scheduledStart: first.scheduledStart, scheduledEnd: last.scheduledEnd, assignments: [first, last],
    });
    const context = { roles: ['armement'], client, previewMode: true, visibleModules: [] };
    const { container } = render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}><Route index element={<PlanningPage />} /></Route></Routes></MemoryRouter>);
    const markers = () => container.querySelectorAll<HTMLElement>(`[data-certificate-visit-id="${visitId}"]`);
    await waitFor(() => expect(markers()).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: /Filtres/ }));
    await user.selectOptions(screen.getByLabelText('Filtre navire'), 'SUROIT');
    await user.click(markers()[1]);
    const detail = within(screen.getByRole('dialog', { name: 'Visite de certificat' }));
    expect(detail.getByText('Xavier LECOINTRE')).toBeInTheDocument();
    expect(detail.getByRole('link', { name: '06 00 00 00 01' })).toHaveAttribute('href', 'tel:0600000001');
    expect(detail.getByRole('link', { name: 'x.lecointre@servaux.com' })).toHaveAttribute('href', 'mailto:x.lecointre@servaux.com');
    expect(detail.queryByRole('link', { name: 'Ouvrir le document' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Annuler la visite' }));
    const confirmation = await screen.findByRole('dialog', { name: 'Annuler la visite ?' }, { timeout: 5000 });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(confirmation).toHaveTextContent(document.documentTitle);
    expect(confirmation).toHaveTextContent('SUROIT');
    expect(confirmation.querySelector('time')).toHaveAttribute('datetime', new Date(last.scheduledStart).toISOString());
    await user.click(within(confirmation).getByRole('button', { name: 'Conserver la visite' }));
    expect(screen.getByRole('dialog', { name: 'Visite de certificat' })).toHaveTextContent('SERVAUX');
    expect(markers()).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Annuler la visite' }));
    await user.click(await screen.findByRole('button', { name: 'Confirmer l’annulation' }));
    await waitFor(() => expect(markers()).toHaveLength(0));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filtre navire')).toHaveValue('SUROIT');
    expect((await fetchFleetCertificateVisits(client, visitId)).some((visit) => visit.id === visitId)).toBe(false);
  });

  it('keeps the confirmed version while a different tab moves the certificate visit and handles a stale cancellation', async () => {
    const user = userEvent.setup();
    const changes = await import('../fleetCertificates/fleetCertificateVisitChanges');
    const unsubscribe = vi.fn();
    const subscribe = vi.spyOn(changes, 'onFleetCertificateVisitChange').mockReturnValue(unsubscribe);
    onTestFinished(() => { subscribe.mockRestore(); });
    const visit = { id: 505, certificate_id: 23, updated_at: '2026-06-01T10:12:34.123456Z', status: 'confirmed',
      scheduled_start: '2026-06-30T06:00:00Z', certificate: { vessel_id: 1, vessel_name: 'COTENTIN', document_title: 'Extincteurs' } };
    const moved = { ...visit, updated_at: '2026-06-10T10:15:00Z', scheduled_start: '2026-07-05T07:00:00Z' };
    const { client, rpc } = createClient({ auxiliaryResponses: { certificateVisits: [
      { data: [visit], error: null }, { data: [moved], error: null },
    ] } });
    const { unmount } = render(<PlanningPage client={client as never} roles={['direction']} />);
    await user.click(await screen.findByRole('button', { name: 'Visite · Extincteurs, COTENTIN, 30/06/2026' }));
    await user.click(screen.getByRole('button', { name: 'Annuler la visite' }));
    const confirmation = await screen.findByRole('dialog', { name: 'Annuler la visite ?' }, { timeout: 5000 });
    await act(async () => { subscribe.mock.calls[0][0](); });
    const marker = await screen.findByRole('button', { name: 'Visite · Extincteurs, COTENTIN, 05/07/2026' });
    expect(confirmation.querySelector('time')).toHaveAttribute('datetime', visit.scheduled_start);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FLEET_CERTIFICATE_VISIT_CONFLICT' } });
    await user.click(within(confirmation).getByRole('button', { name: 'Confirmer l’annulation' }));
    expect(rpc).toHaveBeenCalledWith('cancel_fleet_certificate_visit', { p_visit_id: visit.id, p_expected_updated_at: visit.updated_at });
    expect(await within(confirmation).findByRole('alert')).toHaveTextContent(/visite a changé/);
    expect(marker).toBeInTheDocument();
    await user.click(within(confirmation).getByRole('button', { name: 'Conserver la visite' }));
    expect(screen.getByRole('dialog', { name: 'Visite de certificat' })).toHaveTextContent('09:00');
    unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('removes just the confirmed sea days from the training alert and keeps the grouped HR dates', async () => {
    const user = userEvent.setup();
    const assignments = [assignmentOverviewRow];
    const hrTrainings = [
      { id: 33, person_id: 11, title: 'Recyclage CFBS', starts_on: '2026-07-02', ends_on: '2026-07-03' },
      { id: 34, person_id: 11, title: 'Recyclage CFBS', starts_on: '2026-07-04', ends_on: '2026-07-04' },
    ];
    const days = [{ ...planningDayRow, work_date: '2026-07-03', sailor_status: 'Repos',
      slot365: 'assignment:100', source_label: 'seapilot-assignment-note' }];
    const { client, rpc } = createClient({ hrTrainings, assignments, days, periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    const mark = await screen.findByRole('button', { name: /Formation · Recyclage CFBS.*Conflit/ });
    await user.click(mark.querySelector('.planning-grid-conflict-icon')!);
    await user.click(screen.getByRole('button', { name: 'Supprimer « En Mer »' }));
    expect(screen.getByRole('alert')).toHaveTextContent('2 journées');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(rpc).not.toHaveBeenCalledWith('remove_planning_training_sea_days', expect.anything());
    await user.click(screen.getByRole('button', { name: 'Fermer' }));
    await user.click(screen.getByRole('button', { name: /^Alertes/ }));
    await user.click(screen.getByRole('button', { name: /Formation et affectation en mer/ }));
    await user.click(screen.getByRole('button', { name: 'Supprimer « En Mer »' }));
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'PLANNING_TRAINING_CHANGED' } });
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucune journée supprimée');
    expect(rpc).toHaveBeenCalledWith('remove_planning_training_sea_days', {
      p_person_id: 11, p_action_ids: [33, 34],
      p_cells: ['2026-07-02', '2026-07-04'].map(workDate => ({ eventKind: 'assignment', eventId: 100, vesselId: 1, workDate })),
    });
    await user.click(screen.getByRole('button', { name: 'Supprimer « En Mer »' }));
    assignments[0] = { ...assignmentOverviewRow, ends_on: '2026-07-01' };
    assignments.push({ ...assignmentOverviewRow, id: 101, starts_on: '2026-07-05' });
    rpc.mockResolvedValueOnce({ data: { deletedCells: 2 }, error: null });
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: /Formation · Recyclage CFBS/ })).not.toHaveClass('has-conflict');
    expect(screen.queryByText('Formation et affectation en mer')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('remove_planning_grid_cells', expect.anything());
  });

  it('renders the training title on fleet and crew cells, moving then removing it on refresh', async () => {
    const user = userEvent.setup();
    const hrTrainings = [
      { id: 33, person_id: 11, title: 'Recyclage CFBS', starts_on: '2026-07-02', ends_on: '2026-07-03' },
      { id: 34, person_id: 11, title: 'Recyclage CFBS', starts_on: '2026-07-04', ends_on: '2026-07-04' },
    ];
    const { client, rpc } = createClient({ hrTrainings, assignments: [assignmentOverviewRow], days: [], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    const cell = await screen.findByRole('button', { name: /Formation · Recyclage CFBS · Paul DURAND, du 02\/07\/2026 au 04\/07\/2026/ });
    expect(screen.getAllByText('Recyclage CFBS')).toHaveLength(1);
    expect(cell).toHaveClass('is-training', 'has-conflict');
    expect(cell).toHaveAccessibleName(/Conflit d’affectation en mer/);
    expect(cell.querySelector('.planning-grid-conflict-icon')).toBeVisible();
    expect(cell.style.gridColumn).toContain('span 3');
    expect(cell.style.gridRow).toBe('1');
    const row = cell.closest('.planning-timeline-row')!;
    expect(row.querySelectorAll('.planning-crew-bar')).toHaveLength(2);
    const replacedDays = ['02', '03', '04'].map(day => `.planning-assignment-note-cell[data-planning-grid-cell$="::2026-07-${day}"]`).join(',');
    expect(row.querySelectorAll(replacedDays)).toHaveLength(0);
    await user.click(cell);
    const detail = within(screen.getByRole('dialog', { name: 'Formation' }));
    expect(detail.getByText('Recyclage CFBS')).toBeVisible();
    expect(detail.getByText('Conflit d’affectation')).toBeVisible();
    expect(detail.getByRole('button', { name: 'Ouvrir l’affectation' })).toBeVisible();
    expect(detail.getByRole('combobox', { name: 'Modifier le statut d’une journée' })).toHaveLength(4);
    await waitFor(() => expect(detail.getByRole('button', { name: 'Fermer' })).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Alertes/ }));
    const alerts = screen.getByLabelText('Suivi opérationnel du planning');
    expect(within(alerts).getByText('Formation et affectation en mer')).toBeVisible();
    expect(alerts).toHaveTextContent(/Paul DURAND.*Recyclage CFBS.*COTENTIN.*02\/07\/2026/);
    await user.click(within(alerts).getByRole('button', { name: 'Fermer le suivi opérationnel' }));
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.getAllByRole('button', { name: /Formation · Recyclage CFBS/ })).toHaveLength(1);
    hrTrainings.pop();
    hrTrainings[0] = { ...hrTrainings[0], title: 'Stage radar', starts_on: '2026-06-30', ends_on: '2026-06-30' };
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    const moved = await screen.findByRole('button', { name: /Formation · Stage radar .*le 30\/06\/2026/ });
    expect(moved.style.gridColumn).toContain('span 1');
    expect(moved).toHaveTextContent('Stage radar');
    expect(moved).not.toHaveClass('has-conflict');
    expect(moved.closest('.planning-timeline-row')!.querySelectorAll(replacedDays)).toHaveLength(3);
    expect(screen.queryByText('Recyclage CFBS')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    await user.click(screen.getByRole('button', { name: /^Alertes/ }));
    expect(screen.getByLabelText('Suivi opérationnel du planning')).not.toHaveTextContent('Formation et affectation en mer');
    hrTrainings.pop();
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.queryByText('Stage radar')).toBeNull());
    expect(rpc.mock.calls.filter(([name]) => name === 'planning_hr_trainings')).toHaveLength(3);
    expect(rpc).not.toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything());
  });

  it('shows all audit kinds for a vessel with no crew and refreshes rescheduled dates without duplicates', async () => {
    const user = userEvent.setup();
    const planningAudits = ['internal_ism', 'ovid', 'ecmid', 'external_ism', 'client'].map((kind) => ({
      id: `${kind}-1`, kind, siteId: '1', siteName: 'COTENTIN', vesselId: 1, plannedOn: '2026-06-30',
      performedOn: null, title: `Dossier ${kind}`, status: 'planned', canOpen: true,
    }));
    const { client, rpc } = createClient({ planningAudits, assignments: [], boardRows: [], days: [], periods: [], projects: [], people: [] });
    render(<MemoryRouter><PlanningPage client={client as never} roles={['admin']} /></MemoryRouter>);
    const button = await screen.findByRole('button', { name: 'OVID · COTENTIN, 30/06/2026' });
    for (const label of ['Audit ISM Interne', 'eCMID', 'Audit ISM Externe', 'Audit Client']) {
      expect(screen.getByRole('button', { name: `${label} · COTENTIN, 30/06/2026` })).toBeInTheDocument();
    }
    await user.click(button);
    const dialog = screen.getByRole('dialog', { name: 'OVID' });
    expect(within(dialog).getByRole('link', { name: 'Ouvrir l’audit' })).toHaveAttribute('href', '/modules/ovid?audit=ovid-1');
    await user.click(within(dialog).getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    planningAudits[1].plannedOn = '2026-07-02';
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await screen.findByRole('button', { name: 'OVID · COTENTIN, 02/07/2026' });
    expect(screen.queryByRole('button', { name: 'OVID · COTENTIN, 30/06/2026' })).not.toBeInTheDocument();
    expect(rpc.mock.calls.filter(([name]) => name === 'planning_audits_overview')).toHaveLength(2);
  });

  it('shows permitted audit metadata without exposing a content link', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ planningAudits: [{ id: 'audit-metadata', kind: 'client', siteId: '1', siteName: 'COTENTIN', vesselId: 1,
      plannedOn: '2026-06-30', performedOn: null, title: 'Audit Client 2026', status: 'planned', canOpen: false }] });
    render(<PlanningPage client={client as never} roles={['armement']} />);
    await user.click(await screen.findByRole('button', { name: 'Audit Client · COTENTIN, 30/06/2026' }));
    const dialog = screen.getByRole('dialog', { name: 'Audit Client' });
    expect(within(dialog).getByText('30/06/2026')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Ouvrir l’audit' })).not.toBeInTheDocument();
  });

  it('prepares a generic position and replaces it with a real sailor while transferring its dates and status', async () => {
    const user = userEvent.setup();
    const genericCrewRows: GenericCrewRowData[] = [];
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], genericCrewRows });
    render(<PlanningPage client={client as never} roles={['armement']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
    let dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    const category = within(dialog).getByRole('region', { name: 'Bordée Générique' });
    expect(within(category).getAllByRole('button').slice(0, 4).map((node) => node.getAttribute('aria-label'))).toEqual([
      'Ajouter le poste fictif Capitaine', 'Ajouter le poste fictif Chef Mécanicien', 'Ajouter le poste fictif 2nd Capitaine', 'Ajouter le poste fictif 2nd Mécanicien',
    ]);
    await user.click(within(category).getByRole('button', { name: 'Ajouter le poste fictif Capitaine' }));
    await screen.findByRole('button', { name: 'Remplacer Capitaine par un marin' });
    await user.dblClick(screen.getByRole('button', { name: /^Case vide de Capitaine le 29\/06\/2026\./ }));
    dialog = await screen.findByRole('dialog', { name: 'Préparer le planning · Capitaine' });
    fireEvent.change(within(dialog).getByLabelText('Fin'), { target: { value: '2026-06-30' } });
    await user.selectOptions(within(dialog).getByLabelText('Statut'), 'Repos');
    await user.type(within(dialog).getByLabelText('Annotation'), 'Relève préparée');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(genericCrewRows[0].periods[0]).toMatchObject({ startsOn: '2026-06-29', endsOn: '2026-06-30', status: 'Repos', comments: 'Relève préparée' });
    await user.click(screen.getByRole('button', { name: 'Remplacer Capitaine par un marin' }));
    dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    expect(within(dialog).queryByRole('region', { name: 'Bordée Générique' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Jean MARTIN' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('planning_resolve_generic_crew_row', {
      p_row_id: 991, p_expected_revision: 2, p_person_id: 10, p_reference_month: '2026-06-01',
    }));
    await screen.findByText('Capitaine a été remplacé par Jean MARTIN. Le planning préparé a été transféré.');
    expect(screen.queryByRole('button', { name: 'Remplacer Capitaine par un marin' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').map((node) => node.getAttribute('aria-label')).filter((name) => name?.startsWith('Jean MARTIN')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/^Jean MARTIN, Repos,/)]));
  });

  it('keeps past crew postings visible without reading the retired active-filter settings', async () => {
    const { client, from } = createClient({
      people: [captainRow, crewRow, secondCrewRow],
      assignments: [
        { ...assignmentOverviewRow, starts_on: '2026-06-29', ends_on: '2026-06-29' },
        { ...assignmentOverviewRow, id: 101, crew_person_id: secondCrewRow.id, crew_name: 'Luc MOREL',
          starts_on: '2026-06-22', ends_on: '2026-06-28' },
      ],
    });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-07' } });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-06' } });
    expect(container.querySelector('.planning-calendar-scroll')).toHaveAttribute('data-planning-range-start', '2026-04-01');
    await waitFor(() => expect(container.querySelector('.planning-calendar-body')).toHaveTextContent('Paul DURAND'));
    expect(container.querySelector('.planning-calendar-body')).toHaveTextContent('Luc MOREL');
    expect(screen.queryByRole('button', { name: 'Filtre actif' })).not.toBeInTheDocument();
    expect(from).not.toHaveBeenCalledWith('planning_display_settings');
    expect(from).not.toHaveBeenCalledWith('planning_personal_display_settings');
  });

  it('keeps Gary and Mathieu on their September vessels when the grid includes October', async () => {
    const dateSpy = vi.spyOn(await import('./planningDates'), 'todayPlanningDate').mockReturnValue('2026-10-01');
    try {
      const user = userEvent.setup();
      const gary = { ...crewRow, id: 28, first_name: 'Gary', last_name: 'LEFEVRE' };
      const mathieu = { ...crewRow, id: 17, first_name: 'Mathieu', last_name: 'QUESNOT' };
      const rozel = { ...vesselRow, id: 2, name: 'LE ROZEL', acronym: 'RZL' };
      const landemer = { ...vesselRow, id: 11, name: 'LANDEMER', acronym: 'LDM' };
      const suroit = { ...secondVesselRow, id: 4 };
      const assignment = (id: number, person: typeof gary, vessel: typeof rozel, starts: string, ends: string, board: string) => ({
        ...assignmentOverviewRow, id, crew_person_id: person.id, crew_name: `${person.first_name} ${person.last_name}`,
        vessel_id: vessel.id, vessel_name: vessel.name, starts_on: starts, ends_on: ends,
        watch_group: board, status_label: 'En Mer', confirmation_status: 'confirmed',
      });
      const { client, rpc } = createClient({
        people: [captainRow, gary, mathieu], vessels: [rozel, landemer, suroit],
        periods: [], days: [], projects: [],
        assignments: [
          assignment(894, gary, rozel, '2026-09-16', '2026-09-25', 'Bordée 1'),
          assignment(867, gary, landemer, '2026-10-12', '2026-10-26', 'Bordée 2'),
          assignment(638, mathieu, rozel, '2026-09-13', '2026-09-16', 'Bordée 2'),
          assignment(639, mathieu, landemer, '2026-09-30', '2026-10-12', 'Bordée 1'),
          assignment(637, mathieu, suroit, '2026-09-28', '2026-09-29', 'Bordée 1'),
        ],
      });
      const { container } = render(<PlanningPage client={client as never} roles={['armement']} />);
      await screen.findByRole('button', { name: 'Replier LANDEMER' });
      fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-09' } });
      const names = () => [...container.querySelectorAll('.is-fleet-person .planning-row-label strong')].map((node) => node.textContent);
      await waitFor(() => expect(names().filter((name) => name === 'Gary LEFEVRE')).toHaveLength(2));
      expect(names().filter((name) => name === 'Mathieu QUESNOT')).toHaveLength(3);
      expect(screen.queryByRole('button', { name: 'Filtre actif' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Actualiser' }));
      await waitFor(() => expect(names().filter((name) => name === 'Gary LEFEVRE')).toHaveLength(2));
      await user.click(screen.getByRole('tab', { name: 'Équipages' }));
      expect(container.querySelector('.planning-calendar-body')).toHaveTextContent('Gary LEFEVRE');
      expect(container.querySelector('.planning-calendar-body')).toHaveTextContent('Mathieu QUESNOT');
      await user.click(screen.getByRole('tab', { name: 'Flotte' }));
      await user.click(screen.getByRole('button', { name: 'Filtres' }));
      await user.selectOptions(screen.getByRole('combobox', { name: 'Filtre navire' }), 'LE ROZEL');
      expect(names()).toEqual(expect.arrayContaining(['Gary LEFEVRE', 'Mathieu QUESNOT']));
      expect(names()).toHaveLength(2);
      expect(rpc).not.toHaveBeenCalledWith('save_planning_personal_display_settings', expect.anything());
    } finally { dateSpy.mockRestore(); }
  }, 20_000);

  it('calculates crew balances on demand and reuses them when switching perspectives', async () => {
    const balanceSpy = vi.spyOn(await import('./planningCrewBalance'), 'buildPlanningCrewBalanceDays');
    try {
      const user = userEvent.setup();
      const { client } = createClient({ assignments: [assignmentOverviewRow], periods: [], days: [],
        people: [captainRow, crewRow, { ...crewRow, id: 99, active: false, departed_on: '2025-12-31' }],
      });
      render(<PlanningPage client={client as never} roles={['admin']} />);
      await screen.findByRole('button', { name: 'Replier COTENTIN' });
      expect(balanceSpy).not.toHaveBeenCalled();
      await user.click(screen.getByRole('tab', { name: 'Projet' }));
      expect(balanceSpy).not.toHaveBeenCalled();
      await user.click(screen.getByRole('tab', { name: 'Équipages' }));
      await screen.findByRole('button', { name: 'Saisir le solde de Paul DURAND' });
      expect(balanceSpy).toHaveBeenCalled();
      expect(balanceSpy.mock.calls.every(([person]) => person.id !== 99)).toBe(true);
      const computed = balanceSpy.mock.calls.length;
      const balanceText = screen.getByLabelText('Paul DURAND, solde au 01/07/2026 : Solde à initialiser').textContent;
      await user.click(screen.getByRole('tab', { name: 'Flotte' }));
      await user.click(screen.getByRole('tab', { name: 'Équipages' }));
      expect(balanceSpy).toHaveBeenCalledTimes(computed);
      expect(screen.getByLabelText('Paul DURAND, solde au 01/07/2026 : Solde à initialiser')).toHaveTextContent(balanceText!);
      fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-07' } });
      expect(balanceSpy.mock.calls.length).toBeGreaterThan(computed);
    } finally { balanceSpy.mockRestore(); }
  });

  it('restores saved crew preferences and switches sorting without changing the person filter identity', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ crewPreferences: { name_format: 'last_first', sort_order: 'function' } });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(await screen.findByRole('combobox', { name: 'Tri des équipages' })).toHaveValue('function');
    await screen.findByText('MARTIN Jean');
    const labels = () => [...container.querySelectorAll('.planning-timeline-row.is-crew .planning-row-label strong')].map((node) => node.textContent);
    expect(labels().indexOf('MARTIN Jean')).toBeLessThan(labels().indexOf('DURAND Paul'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tri des équipages' }), 'last_name');
    expect(labels().indexOf('DURAND Paul')).toBeLessThan(labels().indexOf('MARTIN Jean'));
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filtre marin' }), 'Paul DURAND');
    expect(labels()).toContain('DURAND Paul');
    expect(labels()).not.toContain('MARTIN Jean');
  });

  it.each(['admin', 'marin', 'capitaine'] as const)('applies the shared fleet function order with the actual %s data path', async (role) => {
    const user = userEvent.setup();
    const assignments = [
      { ...assignmentOverviewRow, id: 1001, crew_person_id: 10, crew_name: 'Jean MARTIN',
        starts_on: '2026-06-29', assignment_role: 'Capitaine', watch_group: 'Bordée 1' },
      { ...assignmentOverviewRow, id: 1002, starts_on: '2026-06-29', assignment_role: 'Matelot Qualifié', watch_group: 'Bordée 1' },
    ];
    const days = [{ ...planningDayRow, person_id: 11, vessel_id: 1, work_date: '2026-06-29',
      function_label: 'Chef Mécanicien', slot365: 'assignment:1002', source_label: 'seapilot-assignment-note' }];
    const { client, rpc } = createClient({
      people: [captainRow, { ...crewRow, function_label: 'Matelot Qualifié' }], assignments, days,
      fleetFunctionOrder: ['Chef Mécanicien', 'Capitaine', 'Matelot Qualifié'],
      crewPreferences: { name_format: 'first_last', sort_order: 'function' },
      publishedSnapshot: { assignments, days, periods: [], projects: [], handovers: [], derogations: [] },
    });
    const { container } = render(<MemoryRouter><Routes>
      <Route element={<Outlet context={{ client, roles: [role], previewMode: false,
        currentPerson: { id: role === 'marin' ? 11 : 10 } }} />}>
        <Route path="/" element={<PlanningPage />} />
      </Route>
    </Routes></MemoryRouter>);
    const labels = () => [...container.querySelectorAll('.is-fleet-person .planning-row-label strong')].map((node) => node.textContent);
    await waitFor(() => expect(labels()).toEqual(['Paul DURAND', 'Jean MARTIN']));
    expect(screen.queryByRole('button', { name: 'Filtre actif' })).not.toBeInTheDocument();
    if (role === 'admin') {
      await user.click(screen.getByRole('tab', { name: 'Équipages' }));
      const crewLabels = [...container.querySelectorAll('.is-crew .planning-row-label strong')].map((node) => node.textContent);
      expect(crewLabels).toEqual(['Jean MARTIN', 'Paul DURAND']);
      await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    } else {
      expect(rpc).toHaveBeenCalledWith('latest_planning_release');
      expect(rpc).not.toHaveBeenCalledWith('planning_assignment_overview_with_revisions');
      expect(screen.queryByRole('tab', { name: 'Équipages' })).not.toBeInTheDocument();
    }
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-07' } });
    await waitFor(() => expect(labels()).toEqual(['Jean MARTIN', 'Paul DURAND']));
  });

  it('shows a compact project-only view with empty vessels and opens the existing project picker', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ vessels: [vesselRow, secondVesselRow], assignments: [assignmentOverviewRow], projects: [planningProjectRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['armement']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    expect(screen.getByRole('tab', { name: 'Projet' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Calendrier des projets' })).toBeInTheDocument();
    expect(container.querySelectorAll('.is-projects-only')).toHaveLength(2);
    expect(container.querySelector('.planning-workspace')).toHaveClass('is-project-view');
    expect(container.querySelector('.is-fleet-person, .is-fleet-board, .planning-side-card')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Menu du planning' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter une bordée|Ajouter une visite/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter un projet à SUROIT' }));
    expect(await screen.findByRole('dialog', { name: 'Rattacher l’opération à un projet' })).toBeInTheDocument();
    expect(screen.getByLabelText('Rechercher un projet par mot-clé')).toBeInTheDocument();
  });

  it('edits and deletes projects through the existing workflows in the project view', async () => {
    const user = userEvent.setup();
    const { client, updateProject, deleteProject } = createClient({ projects: [planningProjectRow], updatedProject: { ...planningProjectRow, title: 'Transit Barfleur' } });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    await user.dblClick(screen.getByRole('button', { name: /Transit Transit Cherbourg/ }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Titre'));
    await user.type(within(dialog).getByLabelText('Titre'), 'Transit Barfleur');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    expect(updateProject).toHaveBeenCalled();
    const bar = await screen.findByRole('button', { name: /Transit Transit Barfleur/ });
    expect(bar).toHaveAttribute('draggable', 'true');
    expect(bar.querySelectorAll('.planning-resize-handle')).toHaveLength(2);
    fireEvent.contextMenu(bar);
    await user.click(screen.getByRole('menuitem', { name: 'Supprimer' }));
    await user.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(deleteProject).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Transit Transit Barfleur/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un projet à COTENTIN' })).toBeInTheDocument();
  });

  it('moves a project from the compact timeline and preserves its duration', async () => {
    const user = userEvent.setup();
    const { client, updateProject } = createClient({ projects: [planningProjectRow], updatedProject: { ...planningProjectRow, starts_on: '2026-07-11', ends_on: '2026-07-13' } });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    const payload: Record<string, string> = { 'application/x-seapilot-project': '600', 'application/x-seapilot-project-vessel': '1' };
    fireEvent.drop(screen.getByRole('button', { name: `Planifier un projet pour COTENTIN le ${formatPlanningDate('2026-07-11')}` }), {
      dataTransfer: { types: Object.keys(payload), getData: (key: string) => payload[key] || '' },
    });
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith(expect.objectContaining({ starts_on: '2026-07-11', ends_on: '2026-07-13' })));
    expect(await screen.findByText('Opération déplacée et synchronisée sur ses navires.')).toBeInTheDocument();
  });

  it('shows overflowing project names in diagonal captions in the compact fleet and project calendars', async () => {
    mockPlanningLabelMeasurements();
    const user = userEvent.setup();
    const oneDay = {
      ...planningProjectRow,
      id: 601,
      title: 'P601 - Inspection et assistance portuaire',
      starts_on: '2026-07-14',
      ends_on: '2026-07-14',
    };
    const visibleRangeStart = shiftPlanningMonths(todayPlanningDate(), -2);
    const clippedProject = {
      ...planningProjectRow,
      id: 602,
      title: 'P602 - Mission commencée hors période',
      starts_on: shiftPlanningMonths(visibleRangeStart, -1),
      ends_on: visibleRangeStart,
    };
    const adjacentProject = {
      ...oneDay,
      id: 603,
      title: 'P603 - Inspection et assistance portuaire',
      starts_on: '2026-07-15',
      ends_on: '2026-07-15',
    };
    const { client } = createClient({ projects: [planningProjectRow, oneDay, clippedProject, adjacentProject, outOfProjectRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    const oneDayName = /^Transit P601 - Inspection et assistance portuaire,/;
    const oneDayBar = await screen.findByRole('button', { name: oneDayName });
    const calendar = container.querySelector<HTMLElement>('.planning-calendar-scroll')!;

    expect(screen.queryByRole('switch', { name: 'Afficher les noms' })).not.toBeInTheDocument();
    expect(calendar.style.getPropertyValue('--planning-day-width')).toBe('52px');
    const oneDayTrack = oneDayBar.closest<HTMLElement>('.planning-project-with-caption')!;
    const oneDayCaption = oneDayTrack.querySelector(':scope > .planning-mission-caption');
    expect(oneDayBar.nextElementSibling).toBe(oneDayCaption);
    expect(oneDayCaption).toHaveTextContent('Inspection et assistance portuaire');
    expect(oneDayCaption).toBeVisible();
    expect(within(oneDayBar).getByText('P601')).toBeVisible();
    const outOfProjectName = /^Hors Projet HP - Essais de sécurité,/;
    const outOfProjectBar = screen.getByRole('button', { name: outOfProjectName });
    expect(outOfProjectBar).toHaveClass('is-out-of-project');
    expect(within(outOfProjectBar).getByText('HP')).toBeVisible();
    expect(outOfProjectBar.nextElementSibling).toHaveTextContent('Essais de sécurité');
    const multiDayBar = screen.getByRole('button', { name: /Transit Transit Cherbourg/ });
    const clippedBar = screen.getByRole('button', { name: /^Transit P602 - Mission commencée hors période,/ });
    const adjacentBar = screen.getByRole('button', { name: /^Transit P603 - Inspection et assistance portuaire,/ });
    expect(multiDayBar.closest('.planning-project-with-caption')).toBeNull();
    expect(clippedBar.nextElementSibling).toHaveTextContent('Mission commencée hors période');
    expect(clippedBar.parentElement?.style.gridColumn).toMatch(/span 1$/);
    const adjacentTrack = adjacentBar.closest<HTMLElement>('.planning-project-with-caption')!;
    expect(adjacentTrack.querySelector(':scope > .planning-mission-caption')).toHaveTextContent('Inspection et assistance portuaire');
    expect(oneDayTrack.style.gridColumn).toMatch(/span 1$/);
    expect(adjacentTrack.style.gridColumn).toMatch(/span 1$/);
    expect(adjacentTrack.style.gridColumn).not.toBe(oneDayTrack.style.gridColumn);
    expect(adjacentTrack.style.gridRow).toBe(oneDayTrack.style.gridRow);

    await user.click(screen.getByRole('button', { name: 'Zoom avant' }));
    expect(calendar.style.getPropertyValue('--planning-day-width')).toBe('62px');
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.queryByRole('button', { name: oneDayName })).not.toBeInTheDocument();
    expect(calendar.style.getPropertyValue('--planning-day-width')).toBe('62px');

    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    expect(calendar.style.getPropertyValue('--planning-day-width')).toBe('62px');
    const projectBar = screen.getByRole('button', { name: oneDayName });
    expect(projectBar.nextElementSibling).toHaveTextContent('Inspection et assistance portuaire');
    expect(screen.getByRole('button', { name: outOfProjectName })).toHaveClass('is-out-of-project');
  });

  it.each(['marin', 'capitaine'] as const)('keeps the published project view read-only for %s', async (role) => {
    mockPlanningLabelMeasurements();
    const user = userEvent.setup();
    const oneDay = { ...planningProjectRow, title: 'P600 - Remorquage portuaire', ends_on: planningProjectRow.starts_on };
    const { client, rpc, updateProject, deleteProject } = createClient({
      versions: [{ id: 1, publication_id: 1, version_number: 1, comment: '', created_at: '2026-07-13T10:00:00Z', created_by: 'user-publish', created_by_name: 'Direction BBTM' }],
      publishedSnapshot: { assignments: [], days: [], periods: [], projects: [oneDay, outOfProjectRow], handovers: [], derogations: [] },
    });
    render(<MemoryRouter><Routes><Route element={<Outlet context={{ currentPerson: { id: role === 'capitaine' ? 10 : 11 }, roles: [role], client, previewMode: false }} />}>
      <Route path="/" element={<PlanningPage />} />
    </Route></Routes></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    const bar = screen.getByRole('button', { name: /P600 - Remorquage portuaire/ });
    expect(bar.nextElementSibling).toHaveClass('planning-mission-caption');
    expect(bar.nextElementSibling).toHaveTextContent('Remorquage portuaire');
    expect(bar.nextElementSibling).toBeVisible();
    expect(bar).toHaveAttribute('draggable', 'false');
    expect(bar.querySelector('.planning-resize-handle')).toBeNull();
    const outOfProjectBar = screen.getByRole('button', { name: /^Hors Projet HP - Essais de sécurité,/ });
    expect(outOfProjectBar).toHaveClass('is-out-of-project');
    expect(outOfProjectBar).toHaveAttribute('draggable', 'false');
    expect(outOfProjectBar.querySelector('.planning-resize-handle')).toBeNull();
    expect(screen.queryByRole('button', { name: /Ajouter un projet|Nouveau projet/ })).not.toBeInTheDocument();
    fireEvent.contextMenu(bar);
    expect(screen.queryByRole('menuitem', { name: /Modifier|Supprimer|Dupliquer|Annuler/ })).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('latest_planning_release');
    expect(rpc).not.toHaveBeenCalledWith('planning_assignment_overview_with_revisions');
    expect(updateProject).not.toHaveBeenCalled();
    expect(deleteProject).not.toHaveBeenCalled();
  });

  it('keeps P2.2 hidden by default and exposes it only after the flag and server access agree', async () => {
    const { client, rpc } = createClient({ projects: [planningProjectRow] });
    const { rerender } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.queryByRole('button', { name: /Prévisions et scénarios/ })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('get_planning_assistant_access');

    rerender(<PlanningPage client={client as never} predictionsFeatureEnabled roles={['admin']} />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('get_planning_assistant_access'));
    expect(await screen.findByRole('button', { name: /Prévisions et scénarios/ })).toBeInTheDocument();
  });

  it('renders the monthly crew view and the imported assignment', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ assignments: [assignmentOverviewRow], periods: [planningPeriodRow] });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.getByLabelText('Mois de référence')).toHaveValue(todayPlanningDate().slice(0, 7));
    expect(document.querySelector('.planning-calendar-scroll')).toHaveAttribute('data-planning-view-mode', 'month');
    expect(screen.getAllByText('COTENTIN').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Paul DURAND').length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Équipages' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('button', { name: /Paul DURAND, En Mer/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('navigation', { name: 'Menu du planning' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Diffusion du planning' })).not.toBeInTheDocument();
    expect(document.querySelector('.planning-command-layout')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Créer une affectation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Afficher le planning en plein écran' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    expect(screen.getByRole('navigation', { name: 'Menu du planning' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Diffusion du planning' })).toBeInTheDocument();
  });

  it('opens the live grid and identifies an invalid certificate expiry without treating it as overdue', async () => {
    const { client } = createClient({
      periods: [planningPeriodRow],
      certificates: [{ id: 1, title: 'Certificat de contrôle', vessel_id: 1, vessel_name: 'COTENTIN', expires_on: '20232-11-18' }],
    });
    const user = userEvent.setup();
    render(<PlanningPage client={client as never} roles={['admin']} />);
    expect(await screen.findByRole('region', { name: 'Calendrier des affectations' })).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: /Certificats/ })[0]);
    expect(screen.getByText('Certificat de contrôle')).toBeVisible();
    expect(screen.getByText('Date à vérifier')).toBeVisible();
    expect(screen.getByText(/20232-11-18/)).toBeVisible();
    expect(screen.getByText('Navire · COTENTIN')).toBeVisible();
  });

  it('keeps a partial live grid visible, names missing certificates and recovers after retry', async () => {
    const { client } = createClient({
      periods: [planningPeriodRow],
      certificateResponses: [{ data: null, error: { code: 'PGRST001', message: 'timeout' } }],
    });
    const user = userEvent.setup();
    render(<PlanningPage client={client as never} roles={['admin']} />);
    expect(await screen.findByText(/Planning partiel.*certificats de la flotte/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Calendrier des affectations' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.queryByText(/Planning partiel/)).not.toBeInTheDocument());
  });

  it('keeps the current planning visible when a refresh fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { client } = createClient({
      periods: [planningPeriodRow],
      vesselResponses: [
        { data: [vesselRow], error: null },
        { data: null, error: { code: 'PGRST001', message: 'timeout' } },
      ],
    });
    const user = userEvent.setup();
    render(<PlanningPage client={client as never} roles={['admin']} />);

    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    expect(await screen.findByText('Impossible de charger les navires.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Planning' })).toBeInTheDocument();
    consoleError.mockRestore();
  });

  it('does not load Supabase data without a Planning read role', () => {
    const { client, from } = createClient();
    render(<PlanningPage client={client as never} roles={[]} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Vous n’avez pas accès au module Planning.');
    expect(from).not.toHaveBeenCalled();
  });

  it('opens a detailed imported SMTR period', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ assignments: [], days: [planningDayRow], periods: [planningPeriodRow] });
    render(<PlanningPage client={client as never} roles={['direction']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    const periodButton = screen.getByRole('button', { name: /Paul DURAND, En Mer/ });
    await user.dblClick(periodButton);
    expect(screen.getByRole('dialog')).toHaveTextContent('Rotation A');
    expect(screen.getByRole('dialog')).toHaveTextContent('sharepoint');
  });

  it('filters the hierarchy by vessel and sailor', async () => {
    const user = userEvent.setup();
    const secondPeriod = { ...planningPeriodRow, id: 301, crew_name: 'Luc MOREL', vessel_name: 'SUROIT' };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow],
      people: [captainRow, crewRow, secondCrewRow],
      assignments: [],
      periods: [planningPeriodRow, secondPeriod],
    });
    render(<PlanningPage client={client as never} roles={['direction']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect((await screen.findAllByText('Luc MOREL')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByLabelText('Filtre navire'), 'COTENTIN');
    await user.selectOptions(screen.getByLabelText('Filtre marin'), 'Paul DURAND');
    const calendar = screen.getByRole('region', { name: 'Calendrier des affectations' });
    const calendarBody = calendar.querySelector('.planning-calendar-body') as HTMLElement;
    expect(within(calendarBody).getByText('Paul DURAND')).toBeInTheDocument();
    expect(within(calendarBody).queryByText('Luc MOREL')).not.toBeInTheDocument();
    expect(within(calendarBody).queryByText('SUROIT')).not.toBeInTheDocument();
  });

  it('switches between fleet and crew lanes without period presets', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ vessels: [vesselRow, secondVesselRow], periods: [planningPeriodRow], projects: [planningProjectRow] });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.getByRole('tab', { name: 'Flotte' })).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('.planning-board-titlebar')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Légende et gestes du planning')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Conflits planning')).not.toBeInTheDocument();
    expect(screen.getByText('Navires · Bordées · Marins')).toBeInTheDocument();
    expect(screen.getByText('Bordée 1')).toBeInTheDocument();
    expect(screen.getAllByText('Paul DURAND').length).toBeGreaterThan(0);
    expect(screen.queryByText('SUROIT')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Transit Transit Cherbourg/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Replier COTENTIN' }));
    expect(screen.queryByText('Bordée 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Paul DURAND')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Déplier COTENTIN' }));
    for (const label of ['Jour', 'Semaine', '2 sem.', 'Mois', 'An']) {
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    }
    expect(screen.getByLabelText('Mois de référence')).toBeInTheDocument();
    expect(document.querySelector('.planning-calendar-scroll')).toHaveAttribute('data-planning-view-mode', 'month');
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.getByRole('button', { name: 'Marins' })).toHaveClass('is-active');
    await user.click(screen.getByRole('button', { name: 'Équipes' }));
    expect(screen.getByRole('button', { name: 'Équipes' })).toHaveClass('is-active');
    expect(screen.queryByRole('tab', { name: 'Navire' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Marin' })).not.toBeInTheDocument();
  }, 30_000);

  it('saves an EOD crew balance and displays the next day cumulative value', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [], days: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(await screen.findByRole('button', { name: 'Saisir le solde de Paul DURAND' }));
    const dialog = screen.getByRole('dialog', { name: 'Solde de Paul DURAND' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Fermer' })).toHaveFocus());
    fireEvent.change(within(dialog).getByLabelText('Date du solde'), { target: { value: '2026-07-13' } });
    await user.type(within(dialog).getByLabelText('Solde en fin de journée'), '10,00');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer le solde' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(rpc).toHaveBeenCalledWith('save_planning_crew_balance', { p_person_id: 11, p_as_of: '2026-07-13', p_balance: 10 });
    expect(screen.getByLabelText('Paul DURAND, solde au 13/07/2026 : 10,00')).toHaveTextContent('10,00');
    expect(screen.getByLabelText('Paul DURAND, solde au 14/07/2026 : 11,05')).toHaveTextContent('11,05');
  });

  it('keeps the crew balance unchanged on paternity leave, sickness and workplace accident days', async () => {
    const user = userEvent.setup();
    const statuses = ['Congés Paternité', 'Arrêt Maladie', 'Accident du Travail'];
    const days = statuses.map((status, index) => ({
      ...planningDayRow, id: 220 + index, person_id: 11, vessel_id: 1,
      work_date: `2026-07-${12 + index}`, day_number: 12 + index,
      sailor_status: status, day_status: status, comments: '',
      slot365: 'assignment:100', source_label: 'seapilot-assignment-note',
    }));
    const { client } = createClient({ assignments: [assignmentOverviewRow], periods: [], days });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(await screen.findByRole('button', { name: 'Saisir le solde de Paul DURAND' }));
    const dialog = screen.getByRole('dialog', { name: 'Solde de Paul DURAND' });
    fireEvent.change(within(dialog).getByLabelText('Date du solde'), { target: { value: '2026-07-11' } });
    await user.type(within(dialog).getByLabelText('Solde en fin de journée'), '10,00');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer le solde' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    for (const [index, status] of statuses.entries()) {
      const balance = screen.getByLabelText(`Paul DURAND, solde au ${12 + index}/07/2026 : 10,00`);
      expect(balance).toHaveTextContent('10,00');
      expect(balance).toHaveAttribute('title', `${status} : 0,00 · solde en fin de journée`);
    }
    expect(screen.getByLabelText('Paul DURAND, solde au 15/07/2026 : 9,00')).toHaveTextContent('9,00');
  });

  it('keeps effective daily paternity corrections visible through crew filters and a fleet transition', async () => {
    const user = userEvent.setup();
    const seaAssignment = { ...assignmentOverviewRow, status_label: 'En Mer', confirmation_status: 'confirmed' };
    const legacyPaternityDay = {
      ...planningDayRow, id: 220, person_id: 11, vessel_id: 1,
      work_date: '2026-07-14', day_number: 14, sailor_status: 'Congés Paternités', day_status: 'Congés Paternités',
      comments: 'Paternité héritée', slot365: 'assignment:100', source_label: 'seapilot-assignment-note',
    };
    const { client } = createClient({
      people: [captainRow, crewRow, secondCrewRow], periods: [], days: [legacyPaternityDay],
      assignments: [seaAssignment, { ...seaAssignment, id: 101, crew_person_id: 12, crew_name: 'Luc MOREL' }],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    const paternityCellName = 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND';
    const healthyCellName = 'Modifier le statut et le commentaire du 14/07/2026 pour Luc MOREL';
    expect(await screen.findByRole('button', { name: healthyCellName })).toHaveClass('is-sea');
    await user.click(screen.getByRole('button', { name: 'Filtres' }));

    await user.selectOptions(screen.getByLabelText('Filtre type d’événement'), 'paternity_leave');
    expect(screen.getByRole('button', { name: paternityCellName })).toHaveTextContent('Paternité héritée');
    expect(screen.queryByRole('button', { name: healthyCellName })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filtre statut'), 'Congés Paternité');
    expect(screen.getByRole('button', { name: paternityCellName })).toHaveClass('is-paternity-leave');
    expect(screen.getByRole('button', { name: paternityCellName })).toHaveTextContent('Paternité héritée');
    expect(screen.queryByRole('button', { name: healthyCellName })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    expect(screen.getByLabelText('Filtre type d’événement')).toHaveValue('');
    expect(screen.getByLabelText('Filtre statut')).toHaveValue('');
    expect(screen.getByRole('button', { name: paternityCellName })).toHaveClass('is-paternity-leave');
    expect(screen.getByRole('button', { name: paternityCellName })).toHaveTextContent('Paternité héritée');
    expect(screen.getByRole('button', { name: healthyCellName })).toHaveClass('is-sea');
  });

  it('keeps fleet project selection and double-click editing after the compact visual redesign', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ assignments: [assignmentOverviewRow], projects: [planningProjectRow] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const projectButton = screen.getByRole('button', { name: /Transit Transit Cherbourg/ });
    expect(projectButton.querySelector('.planning-project-title')).toHaveTextContent('Transit Cherbourg');
    await user.click(projectButton);
    expect(projectButton).toHaveClass('is-selected');
    expect(screen.queryByRole('heading', { name: 'Modifier l’événement' })).not.toBeInTheDocument();

    await user.dblClick(projectButton);
    expect(await screen.findByRole('heading', { name: 'Modifier l’événement' })).toBeInTheDocument();
  });

  it('opens billing by default, separates pending absences and updates a project status from its card', async () => {
    const user = userEvent.setup();
    const { client, updateProject } = createClient({
      absences: [requestedLeaveRow, approvedLeaveRow],
      projects: [
        { ...planningProjectRow, id: 600, title: 'Mission facturable', status: 'Validé' },
        { ...planningProjectRow, id: 601, title: 'Mission en attente', status: 'Non validé' },
        { ...planningProjectRow, id: 602, title: 'Mission météo', status: 'Stand-by météo' },
        { ...planningProjectRow, id: 603, title: 'Mission terminée', status: 'Facturé' },
        { ...planningProjectRow, id: 604, catalog_project_id: 701, title: 'Mission brouillon', status: 'Brouillon' },
        { ...planningProjectRow, id: 605, catalog_project_id: 701, title: 'Mission annulée', status: 'Validé', cancelled_at: '2026-07-07T10:00:00Z' },
        { ...planningProjectRow, id: 606, catalog_project_id: 702, title: 'Projet commercial en brouillon', status: 'Validé', catalog_project_billing_excluded: true },
      ],
      updatedProject: { ...planningProjectRow, id: 600, title: 'Mission facturable', status: 'Facturé' },
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    const billingPanel = screen.getByLabelText('Suivi opérationnel du planning');
    expect(within(billingPanel).getByText('Facturation')).toBeInTheDocument();
    expect(await within(billingPanel).findByText('Mission facturable')).toBeInTheDocument();
    expect(within(billingPanel).getByText('À facturer', { selector: '.planning-side-badge' })).toBeInTheDocument();
    expect(within(billingPanel).getByRole('tab', { name: 'À facturer, 1 projet' })).toHaveAttribute('aria-selected', 'true');
    expect(within(billingPanel).queryByText('Mission en attente')).not.toBeInTheDocument();
    expect(within(billingPanel).queryByText('Mission météo')).not.toBeInTheDocument();
    expect(within(billingPanel).queryByText('Mission terminée')).not.toBeInTheDocument();
    expect(within(billingPanel).queryByText('Mission brouillon')).not.toBeInTheDocument();
    expect(within(billingPanel).queryByText('Mission annulée')).not.toBeInTheDocument();
    expect(within(billingPanel).queryByText('Projet commercial en brouillon')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Transit Mission brouillon, Brouillon,/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Transit Mission annulée, Validé, annulée,/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Transit Projet commercial en brouillon, Validé,/ })).toBeVisible();
    expect(within(billingPanel).getByText('Période')).toBeInTheDocument();
    expect(within(billingPanel).getByText('08/07/2026 – 10/07/2026')).toBeInTheDocument();
    expect(within(billingPanel).getByText('Navire')).toBeInTheDocument();
    expect(within(billingPanel).getByText('COTENTIN')).toBeInTheDocument();

    await user.click(within(billingPanel).getByRole('tab', { name: 'Demandes en attente, 1 demande' }));
    expect(within(billingPanel).getByText('Paul DURAND')).toBeInTheDocument();
    expect(within(billingPanel).getByText('À valider')).toBeInTheDocument();
    expect(within(billingPanel).queryByText('Mission en attente')).not.toBeInTheDocument();

    await user.click(within(billingPanel).getByRole('tab', { name: 'À facturer, 1 projet' }));
    await user.click(within(billingPanel).getByRole('button', { name: /Mission facturable/ }));
    const statusSelect = within(billingPanel).getByLabelText('Statut de Mission facturable');
    expect(within(statusSelect).getAllByRole('option').map((option) => option.textContent)).toEqual(['Brouillon', 'Non validé', 'Validé', 'Stand-by météo', 'Facturé']);
    await user.selectOptions(statusSelect, 'Facturé');
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith(expect.objectContaining({ status: 'Facturé' })));
    expect(await within(billingPanel).findByText('Aucun projet à facturer.')).toBeInTheDocument();
    expect(within(billingPanel).getByRole('tab', { name: 'À facturer, 0 projet' })).toBeInTheDocument();

    await user.click(within(billingPanel).getByRole('tab', { name: 'Demandes en attente, 1 demande' }));
    await user.click(within(billingPanel).getByRole('button', { name: /Paul DURAND.*À valider/ }));
    expect(await screen.findByRole('dialog', { name: 'Absences et conflits' }, { timeout: 10_000 })).toBeInTheDocument();

    const planningMenu = screen.getByRole('navigation', { name: 'Menu du planning' });
    for (const removedButton of ['Facturation', 'Demandes en attente', 'Gérer les navires', 'Conflits', 'Absences et conflits', 'Historique']) {
      expect(within(planningMenu).queryByRole('button', { name: new RegExp(`^${removedButton}`) })).not.toBeInTheDocument();
    }
  });

  it('hides former employees and empty sailor rows for the selected reference month', async () => {
    const departedBeforeAugust = { ...departedCrewRow, departed_on: '2026-07-31' };
    const departedAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      crew_person_id: departedBeforeAugust.id,
      crew_name: 'Alain ANCIEN',
      starts_on: '2026-08-01',
      ends_on: '2026-08-10',
    };
    const augustAssignment = {
      ...assignmentOverviewRow,
      starts_on: '2026-08-01',
      ends_on: '2026-08-10',
    };
    const emptyActiveBoardRow = { ...emptyBoardRow, id: 901, person_id: secondCrewRow.id };
    const { client } = createClient({
      assignments: [augustAssignment, departedAssignment],
      boardRows: [emptyActiveBoardRow],
      people: [captainRow, crewRow, secondCrewRow, departedBeforeAugust],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-08' } });

    await waitFor(() => expect(screen.getAllByText('Paul DURAND').length).toBeGreaterThan(0));
    expect(screen.queryByText('Alain ANCIEN')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer la ligne vide de Luc MOREL' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Case vide de Luc MOREL/ })).not.toBeInTheDocument();
  });

  it('opens the searchable project catalog by double-clicking a vessel cell', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ assignments: [assignmentOverviewRow], projects: [planningProjectRow] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const date = todayPlanningDate();
    await user.dblClick(screen.getByRole('button', {
      name: `Planifier un projet pour COTENTIN le ${formatPlanningDate(date)}`,
    }));

    expect(await screen.findByRole('dialog', { name: 'Rattacher l’opération à un projet' })).toBeInTheDocument();
    expect(screen.getByLabelText('Rechercher un projet par mot-clé')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /P267.*Remorquage Cherbourg/ })).toBeInTheDocument();
  });

  it('opens the full Projects assistant from the Planning toolbar', async () => {
    const user = userEvent.setup();
    const previousUrl = window.location.href;
    const { client, insertProject } = createClient({ projects: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    expect(window.location.pathname).toBe('/modules/projects');
    expect(new URLSearchParams(window.location.search).get('newProject')).toBe('1');
    expect(insertProject).not.toHaveBeenCalled();
    window.history.replaceState({}, '', previousUrl);
  }, 20_000);

  it.each(['Flotte', 'Projet'])('creates a quick draft in the %s view and stays on the planning', async (view) => {
    const user = userEvent.setup();
    const previousUrl = window.location.href;
    window.history.replaceState({}, '', '/modules/planning');
    try {
      const { client, rpc } = createClient({ projects: [] });
      render(<PlanningPage client={client as never} roles={['admin']} />);
      await screen.findByRole('heading', { name: 'Planning' });
      await user.click(screen.getByRole('tab', { name: view }));
      await user.dblClick(screen.getByRole('button', { name: `Planifier un projet pour COTENTIN le ${formatPlanningDate(todayPlanningDate())}` }));
      await screen.findByRole('option', { name: /P267/ });
      await user.click(screen.getByRole('button', { name: 'Projet rapide' }));
      await user.type(screen.getByLabelText('Titre du projet'), 'Mission rapide');
      rpc.mockResolvedValueOnce({ data: [{ ...planningProjectRow, id: 990, catalog_project_id: 801, title: 'P268 - Mission rapide', status: 'Brouillon', starts_on: todayPlanningDate(), ends_on: todayPlanningDate(), event_type: 'operation' }], error: null });
      await user.click(screen.getByRole('button', { name: 'Créer le projet' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(await screen.findByRole('button', { name: /P268 - Mission rapide/ })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: view })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText(/P268 - Mission rapide créé en brouillon/)).toBeInTheDocument();
      expect(window.location.pathname).toBe('/modules/planning');
    } finally {
      window.history.replaceState({}, '', previousUrl);
    }
  });

  it('keeps the HP code and out-of-project styling after renaming or duplicating an out-of-project operation', async () => {
    const user = userEvent.setup();
    const renamed = { ...outOfProjectRow, title: 'HP - Exercices en mer', status: 'Validé' };
    const duplicated = { ...renamed, id: 605, title: 'HP - Exercices en mer (copie)', status: 'Non validé' };
    const { client, updateProject, insertProject } = createClient({
      projects: [outOfProjectRow],
      updatedProject: renamed,
      createdProject: duplicated,
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    const bar = await screen.findByRole('button', { name: /HP - Essais de sécurité/ });
    await user.dblClick(bar);
    const editor = within(screen.getByRole('dialog'));
    expect(editor.getByLabelText('Code projet')).toHaveValue('HP');
    expect(editor.getByLabelText('Code projet')).toHaveAttribute('readonly');
    const name = editor.getByLabelText('Nom du projet');
    expect(name).toHaveValue('Essais de sécurité');
    await user.clear(name);
    await user.type(name, 'Exercices en mer');
    await user.selectOptions(editor.getByLabelText('Statut'), 'Validé');
    await user.click(editor.getByRole('button', { name: 'Enregistrer' }));
    expect(updateProject).toHaveBeenCalledWith(expect.objectContaining({
      title: renamed.title,
      status: renamed.status,
      event_type: 'operation',
      source_label: 'seapilot-hors-projet',
    }));

    const renamedBar = await screen.findByRole('button', { name: /HP - Exercices en mer,/ });
    expect(renamedBar).toHaveClass('is-out-of-project');
    await user.dblClick(renamedBar);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dupliquer' }));
    const copyEditor = within(screen.getByRole('dialog'));
    expect(copyEditor.getByLabelText('Nom du projet')).toHaveValue('Exercices en mer (copie)');
    await user.click(copyEditor.getByRole('button', { name: 'Enregistrer' }));
    expect(insertProject).toHaveBeenCalledWith(expect.objectContaining({
      title: duplicated.title,
      event_type: 'operation',
      source_label: 'seapilot-hors-projet',
    }));
    expect(await screen.findByRole('button', { name: /HP - Exercices en mer \(copie\),/ })).toHaveClass('is-out-of-project');
  });

  it('keeps fleet filters active and avoids a full reload after an event update', async () => {
    const user = userEvent.setup();
    const updatedProject = { ...planningProjectRow, title: 'Transit Barfleur' };
    const { client, updateProject, vesselOrder } = createClient({ projects: [planningProjectRow], updatedProject });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByLabelText('Filtre type d’événement'), 'transit');
    await user.selectOptions(screen.getByLabelText('Filtre statut'), 'Validé');
    await user.dblClick(screen.getByRole('button', { name: /Transit Transit Cherbourg/ }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Titre'));
    await user.type(within(dialog).getByLabelText('Titre'), 'Transit Barfleur');
    await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(updateProject).toHaveBeenCalled());
    expect(screen.getByLabelText('Filtre type d’événement')).toHaveValue('transit');
    expect(screen.getByLabelText('Filtre statut')).toHaveValue('Validé');
    expect(vesselOrder).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Événement flotte mis à jour sans rechargement.')).toBeInTheDocument();
  }, 20_000);

  it('shows two months before and after the reference date and exposes navigation controls', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2025-07' } });
    const calendar = document.querySelector('.planning-calendar-scroll');
    expect(calendar).toHaveAttribute('data-planning-range-start', '2025-05-01');
    expect(calendar).toHaveAttribute('data-planning-range-end', '2025-09-01');
    await user.click(screen.getByRole('button', { name: 'Mois suivant' }));
    expect(screen.getByLabelText('Mois de référence')).toHaveValue('2025-08');
    expect(calendar).toHaveAttribute('data-planning-range-start', '2025-06-01');
    expect(calendar).toHaveAttribute('data-planning-range-end', '2025-10-01');
    await user.click(screen.getByRole('button', { name: 'Mois précédent' }));
    expect(screen.getByLabelText('Mois de référence')).toHaveValue('2025-07');
    expect(screen.getByRole('button', { name: 'Zoom avant' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Afficher le planning en plein écran' })).toBeInTheDocument();
  });

  it('centers today on opening, on zoom and even when Today is already the reference date', async () => {
    let viewportWidth = 1018;
    let notifyResize = () => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { notifyResize = callback; }
      observe() {}
      disconnect() {}
    });
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => viewportWidth);
    const { client } = createClient();
    try {
      const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
      await screen.findByRole('heading', { name: 'Planning' });
      const calendar = container.querySelector<HTMLElement>('.planning-calendar-scroll')!;
      const start = shiftPlanningMonths(todayPlanningDate(), -2);
      const index = daysBetween(start, todayPlanningDate());
      expect(calendar).toHaveAttribute('data-planning-range-start', start);
      expect(calendar).toHaveAttribute('data-planning-range-end', shiftPlanningMonths(todayPlanningDate(), 2));
      expect(calendar.scrollLeft).toBe((index + 0.5) * 52 - 1018 / 2);

      calendar.style.setProperty('--planning-label-width', '218px');
      calendar.scrollLeft = 0;
      fireEvent.click(screen.getByRole('button', { name: 'Aujourd’hui' }));
      expect(calendar.scrollLeft).toBe((index + 0.5) * 52 - 400);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }));
      expect(calendar.scrollLeft).toBe((index + 0.5) * 62 - 400);

      calendar.scrollLeft = 240;
      fireEvent.click(screen.getByRole('button', { name: 'Filtres' }));
      expect(calendar.scrollLeft).toBe(240);
      notifyResize();
      expect(calendar.scrollLeft).toBe(240);
      viewportWidth = 818;
      notifyResize();
      expect(calendar.scrollLeft).toBe((index + 0.5) * 62 - 300);
      viewportWidth = 1018;
      notifyResize();
      fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2025-12' } });
      expect(calendar.scrollLeft).toBe((daysBetween('2025-10-01', '2025-12-01') + 0.5) * 62 - 400);
      fireEvent.click(screen.getByRole('button', { name: 'Aujourd’hui' }));
      expect(screen.getByLabelText('Mois de référence')).toHaveValue(todayPlanningDate().slice(0, 7));
      expect(calendar.scrollLeft).toBe((index + 0.5) * 62 - 400);
      calendar.style.setProperty('--planning-label-width', '246px');
      fireEvent.click(screen.getByRole('tab', { name: 'Équipages' }));
      expect(calendar.scrollLeft).toBe((index + 0.5) * 62 - 386);
    } finally {
      width.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('organizes the menu as icon-and-text ribbon groups without changing the calendar controls', async () => {
    const { client } = createClient();
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    const menu = screen.getByRole('navigation', { name: 'Menu du planning' });
    expect(within(menu).getByRole('group', { name: 'ARMEMENT' })).toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Gestion des congés' })).toHaveClass('is-centered');
    expect(within(menu).getByRole('button', { name: 'Statut collectif' })).toHaveAttribute('aria-haspopup', 'dialog');
    expect(within(menu).queryByRole('group', { name: 'NAVIRES' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Aide à la décision' })).toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Documents' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Nouveau projet' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Demander des congés' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Demandes en attente' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Exports' })).toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Documents' })).toContainElement(within(menu).getByRole('button', { name: 'Export SILAE' }));
    expect(within(menu).getByRole('button', { name: "Attestation d'armement" })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Exporter un marin' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Actualiser' })).not.toBeInTheDocument();
    expect(screen.queryByText('Brouillon modifiable')).not.toBeInTheDocument();
    within(menu).getAllByRole('button').forEach((button) => expect(button.querySelector('svg')).toBeInTheDocument());
    const calendar = screen.getByRole('region', { name: 'Calendrier des affectations' });
    expect(within(calendar).queryByRole('button', { name: 'Nouveau projet' })).not.toBeInTheDocument();
    const filterButton = within(calendar).getByRole('button', { name: 'Filtres' });
    const refreshButton = within(calendar).getByRole('button', { name: 'Actualiser' });
    expect(filterButton.nextElementSibling).toBe(refreshButton);
    expect(menu.parentElement).toHaveClass('planning-command-layout');
    expect(container.querySelector('.planning-command-layout + .planning-layout')).toBeInTheDocument();
  });

  it.each([
    { view: 'Flotte', nativeRequest: 'missing' },
    { view: 'Équipages', nativeRequest: 'rejected' },
    { view: 'Projet', nativeRequest: 'missing' },
  ] as const)('keeps the $view calendar usable in fullscreen when the native API is $nativeRequest', async ({ view, nativeRequest }) => {
    const user = userEvent.setup();
    const { client } = createClient({ projects: [planningProjectRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: view }));
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByLabelText('Filtre navire'), 'COTENTIN');
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-07' } });
    await user.click(screen.getByRole('button', { name: 'Zoom avant' }));

    const workspace = container.querySelector<HTMLElement>('.planning-workspace')!;
    const nativeFullscreen = vi.fn().mockRejectedValue(new Error('Fullscreen unavailable'));
    Object.defineProperty(workspace, 'requestFullscreen', {
      configurable: true,
      value: nativeRequest === 'rejected' ? nativeFullscreen : undefined,
    });
    const ribbon = screen.queryByRole('navigation', { name: 'Menu du planning' });
    const publication = screen.queryByRole('region', { name: 'Diffusion du planning' });
    await user.click(screen.getByRole('button', { name: 'Afficher le planning en plein écran' }));

    expect(workspace).toHaveClass('is-fullscreen', 'is-fullscreen-fallback');
    if (ribbon) expect(ribbon).not.toBeVisible();
    if (publication) expect(publication).not.toBeVisible();
    const calendar = screen.getByRole('region', { name: view === 'Projet' ? 'Calendrier des projets' : 'Calendrier des affectations' });
    expect(within(calendar).getByRole('tab', { name: view })).toHaveAttribute('aria-selected', 'true');
    expect(within(calendar).getByRole('button', { name: /Filtres/ })).toBeVisible();
    expect(within(calendar).getByRole('button', { name: 'Actualiser' })).toBeVisible();
    expect(within(calendar).getByLabelText('Filtre navire')).toHaveValue('COTENTIN');
    expect(within(calendar).getByLabelText('Mois de référence')).toHaveValue('2026-07');
    expect(within(calendar).getByLabelText('Niveau de zoom')).toHaveTextContent('120 %');
    await user.click(within(calendar).getByRole('button', { name: 'Mois suivant' }));
    expect(within(calendar).getByLabelText('Mois de référence')).toHaveValue('2026-08');
    expect(workspace).toHaveClass('is-fullscreen');
    await user.click(within(calendar).getByRole('button', { name: 'Quitter le plein écran' }));

    expect(workspace).not.toHaveClass('is-fullscreen');
    expect(workspace).not.toHaveClass('is-fullscreen-fallback');
    if (ribbon) expect(ribbon).toBeVisible();
    if (publication) expect(publication).toBeVisible();
    expect(screen.getByLabelText('Filtre navire')).toHaveValue('COTENTIN');
    expect(screen.getByLabelText('Mois de référence')).toHaveValue('2026-08');
    expect(screen.queryByText("Le plein écran n'est pas disponible dans ce navigateur.")).not.toBeInTheDocument();
    if (nativeRequest === 'rejected') expect(nativeFullscreen).toHaveBeenCalledOnce();
  });

  it.each(['capitaine', 'marin'] as const)('provides fullscreen for a real %s without changing published-only planning access', async (role) => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({
      publishedSnapshot: {
        assignments: [{ ...assignmentOverviewRow, starts_on: '2026-06-29' }],
        days: [], periods: [], projects: [planningProjectRow], handovers: [], derogations: [],
      },
    });
    const { container } = render(<MemoryRouter><Routes><Route element={<Outlet context={{
      currentPerson: { id: role === 'capitaine' ? 10 : 11 }, roles: [role], client, previewMode: false,
    }} />}><Route path="/" element={<PlanningPage />} /></Route></Routes></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Planning' });
    const workspace = container.querySelector<HTMLElement>('.planning-workspace')!;
    Object.defineProperty(workspace, 'requestFullscreen', { configurable: true, value: undefined });
    const ribbon = screen.getByRole('navigation', { name: 'Menu du planning' });
    expect(within(ribbon).getByRole('button', { name: 'Demander des congés' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Afficher le planning en plein écran' }));

    expect(workspace).toHaveClass('is-personal', 'is-fullscreen', 'is-fullscreen-fallback');
    expect(ribbon).not.toBeVisible();
    expect(screen.queryByRole('region', { name: 'Diffusion du planning' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Équipages' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Créer une affectation' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Filtres/ }));
    expect(screen.getByLabelText('Filtre navire')).toHaveValue('COTENTIN');
    await user.click(screen.getByRole('tab', { name: 'Projet' }));
    expect(screen.getByRole('region', { name: 'Calendrier des projets' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Quitter le plein écran' })).toBeVisible();
    expect(screen.getByLabelText('Mois de référence')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(workspace).not.toHaveClass('is-fullscreen');
    expect(screen.getByRole('navigation', { name: 'Menu du planning' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Demander des congés' })).toBeVisible();
    expect(rpc).toHaveBeenCalledWith('latest_planning_release');
    expect(rpc).not.toHaveBeenCalledWith('planning_assignment_overview_with_revisions');
  });

  it('restores the command banner when the browser leaves native fullscreen after the planning has loaded', async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const workspace = container.querySelector<HTMLElement>('.planning-workspace')!;
    const ribbon = screen.getByRole('navigation', { name: 'Menu du planning' });
    const publication = screen.getByRole('region', { name: 'Diffusion du planning' });
    Object.defineProperty(workspace, 'requestFullscreen', {
      configurable: true,
      value: vi.fn(async () => {
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: workspace });
        fireEvent(document, new Event('fullscreenchange'));
      }),
    });
    try {
      await user.click(screen.getByRole('button', { name: 'Afficher le planning en plein écran' }));
      expect(workspace).toHaveClass('is-fullscreen');
      expect(workspace).not.toHaveClass('is-fullscreen-fallback');
      expect(ribbon).not.toBeVisible();
      expect(publication).not.toBeVisible();

      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
      fireEvent(document, new Event('fullscreenchange'));

      expect(workspace).not.toHaveClass('is-fullscreen');
      expect(ribbon).toBeVisible();
      expect(publication).toBeVisible();
      expect(screen.getByRole('button', { name: 'Afficher le planning en plein écran' })).toBeVisible();
    } finally {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    }
  });

  it('creates a native BBTM assignment for administrators', async () => {
    const user = userEvent.setup();
    const createdAssignment = { ...assignmentRow, id: 101, starts_on: '2026-07-20', ends_on: '2026-07-26' };
    const { client, insertAssignment } = createClient({ assignments: [], createdAssignment });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(screen.getByRole('button', { name: 'Créer une affectation' }));
    expect(screen.getByLabelText('Debut')).toHaveValue('2026-06-29T08:00');
    expect(screen.getByLabelText('Fin')).toHaveValue('2026-07-05T20:00');
    await user.selectOptions(screen.getByLabelText('Navire'), '1');
    await user.selectOptions(screen.getByLabelText('Marin'), '11');
    await user.selectOptions(screen.getByLabelText('Capitaine'), '10');
    fireEvent.change(screen.getByLabelText('Debut'), { target: { value: '2026-07-20T08:00' } });
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-07-26T20:00' } });
    const functionSelect = screen.getByLabelText<HTMLSelectElement>('Fonction');
    expect(functionSelect.tagName).toBe('SELECT');
    expect(Array.from(functionSelect.options).filter((option) => !option.hidden).map((option) => option.value)).toEqual(assignmentFunctionOptions);
    await user.selectOptions(functionSelect, 'Matelot polyvalent');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ajouter' }));

    await waitFor(() => expect(insertAssignment).toHaveBeenCalledWith({
      vessel_id: 1,
      captain_person_id: 10,
      crew_person_id: 11,
      starts_on: '2026-07-20',
      ends_on: '2026-07-26',
      starts_at: '2026-07-20T06:00:00.000Z',
      ends_at: '2026-07-26T18:00:00.000Z',
      assignment_role: 'Matelot polyvalent',
      status_label: 'En Mer',
      confirmation_status: 'confirmed',
      watch_group: 'Affectation',
      comments: null,
      source_label: 'seapilot',
    }));
    expect(await screen.findByText(/Affectation ajoutée au planning\./)).toBeInTheDocument();
  });

  it('diffuses the current planning globally without locking office editing', async () => {
    const user = userEvent.setup();
    const release = {
      id: 1,
      publication_id: 1,
      version_number: 1,
      comment: '',
      created_at: '2026-07-13T10:00:00Z',
      created_by: 'user-publish',
      created_by_name: 'Direction BBTM',
    };
    const { client } = createClient({ assignments: [], versions: [release] });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    const distributionPanel = screen.getByRole('region', { name: 'Diffusion du planning' });
    expect(distributionPanel).toHaveTextContent('Version 1');
    await user.click(screen.getByRole('button', { name: 'Diffuser le Planning' }));

    expect(await screen.findByText('Planning diffusé en version 1.')).toBeInTheDocument();
    expect(client.rpc).toHaveBeenCalledWith('publish_planning_release');
    expect(screen.queryByText('Brouillon modifiable')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeInTheDocument();
  });

  it('allows Armement to diffuse the planning without a validation circuit', async () => {
    const { client } = createClient();
    render(<PlanningPage client={client as never} roles={['armement']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.getByRole('button', { name: 'Diffuser le Planning' })).toBeInTheDocument();
    expect(screen.queryByText(/Soumettre|Valider la période|Archiver/)).not.toBeInTheDocument();
  });

  it('shows pending leave on the timeline and opens approval by clicking its period', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({
      assignments: [assignmentOverviewRow],
      absences: [requestedLeaveRow],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    expect(await screen.findByRole('tab', { name: 'Demandes en attente, 1 demande' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(screen.getByRole('button', { name: /Congés à valider/ }));

    expect(await screen.findByText('Aucun motif renseigné.', {}, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('review_planning_absence', expect.objectContaining({
      p_absence_id: 700,
      p_action: 'approve',
    })));
  });

  it('keeps semantic Planning history loaded without exposing the removed toolbar button', async () => {
    const { client } = createClient({
      publications: [publicationRow],
      versions: [{
        id: 1,
        publication_id: 500,
        version_number: 1,
        comment: 'Version opérationnelle',
        created_at: '2026-07-13T10:00:00Z',
        created_by: 'user-publish',
        created_by_name: 'Direction BBTM',
      }],
      history: [{
        id: 99,
        entity_kind: 'publication',
        entity_id: 500,
        action: 'publish',
        payload: { version: 1 },
        changed_by: 'user-publish',
        changed_by_name: 'Direction BBTM',
        changed_at: '2026-07-13T10:00:00Z',
        vessel_id: null,
        starts_on: '2026-06-29',
        ends_on: '2026-08-16',
        summary: 'Planning publié en version 1',
      }],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    const menu = screen.getByRole('navigation', { name: 'Menu du planning' });
    expect(within(menu).queryByRole('button', { name: /Historique/ })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Diffusion du planning' })).toHaveTextContent('Version 1');
  });

  it('shows an expired-document icon on affected cells without blocking the assignment', async () => {
    const user = userEvent.setup();
    const { client, insertAssignment } = createClient({
      assignments: [{ ...assignmentOverviewRow, ends_on: '2026-07-26' }],
      hrDocuments: [medicalDocumentRow],
    });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    const expiredCell = screen.getByRole('button', { name: /Document échu : Visite médicale depuis le 15\/07\/2026.*16\/07\/2026 pour Paul DURAND/ });
    expect(expiredCell).toHaveClass('has-expired-document');
    expect(expiredCell.querySelector('.planning-expired-document-icon')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 15/07/2026 pour Paul DURAND' })).not.toHaveClass('has-expired-document');

    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(screen.getByRole('button', { name: 'Créer une affectation' }));
    await user.selectOptions(screen.getByLabelText('Navire'), '1');
    await user.selectOptions(screen.getByLabelText('Marin'), '11');
    fireEvent.change(screen.getByLabelText('Debut'), { target: { value: '2026-07-20T08:00' } });
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-07-26T20:00' } });

    expect(screen.queryByText('Aptitude médicale non valide')).not.toBeInTheDocument();
    expect(container.querySelector('.planning-derogation-action')).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(insertAssignment).toHaveBeenCalled());
  });

  it('adds a crew day only on double-click without a green marker or full form', async () => {
    const user = userEvent.setup();
    const { client, rpc, insertAssignment } = createClient({ assignments: [], periods: [planningPeriodRow] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    const cell = screen.getByRole('button', { name: /Case vide de Paul DURAND le 20\/07\/2026/ });
    await user.click(cell);
    expect(cell.querySelector('.planning-empty-cell-marker')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything());
    expect(insertAssignment).not.toHaveBeenCalled();
    await user.dblClick(cell);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({ personId: 11, vesselId: 1, workDate: '2026-07-20', status: 'En Mer', watchGroup: 'Bordée 1' })],
    }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(cell.querySelector('.planning-empty-cell-marker')).not.toBeInTheDocument();
  });

  it('defaults sedentary collaborators to shore when adding a crew day', async () => {
    const user = userEvent.setup();
    const sedentaryPerson = { ...crewRow, function_label: 'Directeur QHSE / Chef de Projet' };
    const sedentaryPeriod = { ...planningPeriodRow, function_label: 'Directeur QHSE / Chef de Projet' };
    const { client, rpc } = createClient({ people: [captainRow, sedentaryPerson], assignments: [], periods: [sedentaryPeriod] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.dblClick(screen.getByRole('button', { name: /Case vide de Paul DURAND le 20\/07\/2026/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({ status: 'A Terre' })],
    }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders cross-vessel conflicts in red and exposes watch groups as a select', async () => {
    const user = userEvent.setup();
    const conflictPeriod = { ...planningPeriodRow, id: 301, vessel_id: 2, vessel_name: 'SUROIT', starts_on: '2026-07-10', ends_on: '2026-07-12' };
    const { client } = createClient({ vessels: [vesselRow, secondVesselRow], assignments: [], periods: [planningPeriodRow, conflictPeriod] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(container.querySelectorAll('.planning-crew-bar.has-conflict')).toHaveLength(2);
    await user.dblClick(screen.getAllByRole('button', { name: /Paul DURAND, En Mer/ })[0]);
    expect(screen.getByLabelText('Bordée / groupe').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Bordée / groupe')).toHaveValue('Bordée 1');
  });

  it.each(['capitaine', 'marin'] as const)('defaults to the assigned vessel but lets a real %s select the whole fleet', async (role) => {
    const user = userEvent.setup();
    const visit = { id: 501, certificate_id: 13, updated_at: '2026-06-20T08:30:00Z', status: 'planned', scheduled_start: '2026-06-30T06:00:00Z',
      certificate: { vessel_id: 1, vessel_name: 'COTENTIN', document_title: 'Extincteurs', is_active_fleet: true } };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow],
      auxiliaryResponses: { certificateVisits: [{ data: [visit, { ...visit, id: 502, certificate: null }], error: null }] },
      publishedSnapshot: {
        assignments: [
          { ...assignmentOverviewRow, starts_on: '2026-06-29' },
          { ...assignmentOverviewRow, id: 101, vessel_id: 2, vessel_name: 'SUROIT', crew_person_id: 12, captain_person_id: null, crew_name: 'Luc MOREL', starts_on: '2026-06-29' },
        ], days: [], periods: [], projects: [], handovers: [], derogations: [],
      },
    });
    render(<MemoryRouter><Routes><Route element={<Outlet context={{ currentPerson: { id: role === 'capitaine' ? 10 : 11 }, roles: [role], client, previewMode: false, visibleModules: [{ key: 'certificates' }] }} />}>
      <Route path="/" element={<PlanningPage />} />
    </Route></Routes></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: /Filtres/ }));
    const vesselFilter = screen.getByLabelText('Filtre navire');
    expect(vesselFilter).toHaveValue('COTENTIN');
    const visitName = 'Visite · Extincteurs, COTENTIN, 30/06/2026';
    expect(await screen.findByRole('button', { name: visitName })).not.toHaveAttribute('draggable', 'true');
    await user.click(screen.getByRole('button', { name: visitName }));
    const visitDetail = within(screen.getByRole('dialog', { name: 'Visite de certificat' }));
    expect(visitDetail.getByRole('link', { name: 'Ouvrir le document' })).toBeInTheDocument();
    expect(visitDetail.queryByRole('button', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(visitDetail.queryByRole('button', { name: 'Annuler la visite' })).not.toBeInTheDocument();
    await user.click(visitDetail.getAllByRole('button', { name: 'Fermer' }).at(-1)!);
    expect(screen.queryByText('Luc MOREL')).not.toBeInTheDocument();
    await user.selectOptions(vesselFilter, 'SUROIT');
    expect(screen.queryByRole('button', { name: visitName })).not.toBeInTheDocument();
    expect(screen.getAllByText('Luc MOREL').length).toBeGreaterThan(0);
    expect(screen.queryByText('Paul DURAND')).not.toBeInTheDocument();
    await user.selectOptions(vesselFilter, '');
    expect(screen.getAllByRole('button', { name: /^Visite · / })).toHaveLength(1);
    expect(screen.getAllByText('Paul DURAND').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Luc MOREL').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /Actualiser/ }));
    await waitFor(() => expect(vesselFilter).toHaveValue(''));
    expect(client.rpc).toHaveBeenCalledWith('latest_planning_release');
    expect(client.rpc).not.toHaveBeenCalledWith('planning_assignment_overview_with_revisions');
    expect(screen.queryByRole('button', { name: 'Créer une affectation' })).not.toBeInTheDocument();
  });

  it('keeps marins in read-only mode with leave requests, crew lists and project details', async () => {
    const user = userEvent.setup();
    const release = {
      id: 1,
      publication_id: 1,
      version_number: 1,
      comment: '',
      created_at: '2026-07-13T10:00:00Z',
      created_by: 'user-publish',
      created_by_name: 'Direction BBTM',
    };
    const { client } = createClient({
      versions: [release],
      publishedSnapshot: {
        assignments: [],
        days: [],
        periods: [planningPeriodRow],
        projects: [{
          ...planningProjectRow,
          charter_hire: 9999,
          hire_currency: 'EUR',
          hire_unit: 'jour',
          charter_hire_override: true,
          mobilisation_fee: 1500,
          demobilisation_fee: 1750,
        }],
        handovers: [],
        derogations: [],
      },
    });
    render(<PlanningPage client={client as never} roles={['marin']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.queryByRole('button', { name: 'Statut collectif' })).not.toBeInTheDocument();
    expect(client.from).toHaveBeenCalledWith('planning_collective_bands');
    expect(screen.queryByRole('button', { name: 'Export SILAE' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Équipages' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Flotte' })).toHaveAttribute('aria-selected', 'true');
    expect(client.from).not.toHaveBeenCalledWith('planning_crew_balance_checkpoints');
    expect(screen.queryByRole('button', { name: /Saisir le solde/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Paul DURAND').length).toBeGreaterThan(0);
    expect(screen.queryByText('Dernière version diffusée')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Demander des congés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Générer une crew list' })).toBeInTheDocument();
    expect(screen.queryByText('Affectation rapide')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Absences et conflits' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Facturation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Créer une affectation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Diffuser le Planning' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Flotte' }));
    const projectButton = screen.getByRole('button', { name: /Transit Transit Cherbourg/ });
    fireEvent.contextMenu(projectButton);
    await user.click(screen.getByRole('menuitem', { name: 'Voir les détails' }));
    const detailDialog = await screen.findByRole('dialog');
    expect(detailDialog).toHaveTextContent('Transit Cherbourg');
    expect(detailDialog).toHaveTextContent('Mise en place');
    expect(within(detailDialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(detailDialog).queryByRole('button', { name: /Enregistrer|Modifier|Supprimer|Dupliquer|Annuler/ })).not.toBeInTheDocument();
    expect(detailDialog).not.toHaveTextContent('9 999');
    expect(detailDialog).not.toHaveTextContent('1 500');
    expect(detailDialog).not.toHaveTextContent('1 750');
    expect(detailDialog).not.toHaveTextContent('EUR');
  });

  it('limits captains to leave requests and crew-list generation', async () => {
    const release = {
      id: 1,
      publication_id: 1,
      version_number: 1,
      comment: '',
      created_at: '2026-07-13T10:00:00Z',
      created_by: 'user-publish',
      created_by_name: 'Direction BBTM',
    };
    const { client } = createClient({
      versions: [release],
      publishedSnapshot: {
        assignments: [assignmentOverviewRow],
        days: [],
        periods: [planningPeriodRow],
        projects: [{
          ...planningProjectRow,
          charter_hire: 9999,
          hire_currency: 'EUR',
          mobilisation_fee: 1500,
          demobilisation_fee: 1750,
        }],
        handovers: [],
        derogations: [],
      },
    });
    render(<PlanningPage client={client as never} roles={['capitaine']} />);

    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.queryByRole('button', { name: 'Statut collectif' })).not.toBeInTheDocument();
    expect(client.from).toHaveBeenCalledWith('planning_collective_bands');
    expect(screen.queryByRole('tab', { name: 'Équipages' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Flotte' })).toHaveAttribute('aria-selected', 'true');
    expect(client.from).not.toHaveBeenCalledWith('planning_crew_balance_checkpoints');
    expect(screen.queryByRole('button', { name: /Saisir le solde/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Demander des congés' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Générer une crew list' })).toBeInTheDocument();
    expect(screen.queryByText('Affectation rapide')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Facturation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Absences et conflits' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Exports' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export SILAE' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Créer une affectation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Diffuser le Planning' })).not.toBeInTheDocument();
    const projectButton = screen.getByRole('button', { name: /Transit Transit Cherbourg/ });
    fireEvent.contextMenu(projectButton);
    expect(await screen.findByRole('menuitem', { name: 'Voir les détails' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Modifier|Supprimer|Dupliquer|Annuler/ })).not.toBeInTheDocument();
  });

  it.each(['capitaine', 'marin'] as const)('closes an already open crew view and balance dialog when the actual roles change to %s', async (role) => {
    const user = userEvent.setup();
    const { client } = createClient({ periods: [planningPeriodRow] });
    const { container, rerender } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(await screen.findByRole('button', { name: 'Saisir le solde de Paul DURAND' }));
    expect(screen.getByRole('dialog', { name: 'Solde de Paul DURAND' })).toBeInTheDocument();
    client.from.mockClear();

    rerender(<PlanningPage client={client as never} roles={[role]} />);
    expect(screen.queryByRole('tab', { name: 'Équipages' })).not.toBeInTheDocument();
    expect(container.querySelector('.has-crew-balances')).not.toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Flotte' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('dialog', { name: 'Solde de Paul DURAND' })).not.toBeInTheDocument();
    expect(container.querySelector('.has-crew-balances')).not.toBeInTheDocument();
    expect(client.from).not.toHaveBeenCalledWith('planning_crew_balance_checkpoints');
  });

  it('allows office direction to edit while keeping vessel administration restricted', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ periods: [planningPeriodRow] });
    render(<PlanningPage client={client as never} roles={['direction']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    expect(screen.queryByText('Brouillon modifiable')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    expect(screen.getByRole('button', { name: 'Créer une affectation' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gérer les navires' })).not.toBeInTheDocument();
  });

  it('assigns an unassigned sailor by dropping the card on a board without reloading', async () => {
    const existingCaptainPeriod = { ...planningPeriodRow, id: 302, crew_name: 'Jean MARTIN', function_label: 'Capitaine' };
    const { client, insertAssignment, vesselOrder } = createClient({ assignments: [], people: [captainRow, crewRow], periods: [existingCaptainPeriod] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le suivi opérationnel' }));

    const sailor = screen.getByRole('article', { name: /Paul DURAND.*Glisser pour affecter/ });
    const target = container.querySelector<HTMLElement>('[data-planning-person-drop-vessel-id="1"][data-planning-person-drop-watch-group="Bordée 1"]')!;
    const payloads = new Map<string, string>();
    const dataTransfer = {
      dropEffect: 'none',
      effectAllowed: 'none',
      types: [] as string[],
      setData(type: string, value: string) { payloads.set(type, value); this.types = [...payloads.keys()]; },
      getData(type: string) { return payloads.get(type) || ''; },
    };

    fireEvent.dragStart(sailor, { dataTransfer });
    fireEvent.dragEnter(target, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    await waitFor(() => expect(insertAssignment).toHaveBeenCalledWith(expect.objectContaining({
      vessel_id: 1,
      crew_person_id: 11,
      starts_on: '2026-06-29',
      ends_on: '2026-08-16',
      confirmation_status: 'provisional',
      watch_group: 'Bordée 1',
    })));
    expect(await screen.findByText(/Paul DURAND est affecté provisoirement à COTENTIN/)).toBeInTheDocument();
    expect(vesselOrder).toHaveBeenCalledTimes(1);
  });

  it('shows sailor functions in the fleet hierarchy without the former Armement location editor', async () => {
    const armementVessel = { ...vesselRow, name: 'ARMEMENT - CHERBOURG', acronym: 'ARM' };
    const armementAssignment = { ...assignmentOverviewRow, vessel_name: 'ARMEMENT - CHERBOURG' };
    const armementLocation = { ...planningLocationRow, vessel_name: 'ARMEMENT - CHERBOURG' };
    const { client } = createClient({ vessels: [armementVessel], assignments: [armementAssignment], days: [armementLocation] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const calendarBody = container.querySelector('.planning-calendar-body') as HTMLElement;
    expect(within(calendarBody).getByText('Paul DURAND')).toBeInTheDocument();
    expect(within(calendarBody).getByText('Matelot')).toBeInTheDocument();
    expect(within(calendarBody).queryByText('Pont')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /lieu du personnel/i })).not.toBeInTheDocument();
    expect(within(calendarBody).queryByText('Cherbourg')).not.toBeInTheDocument();
  });

  it.each(['Congés Paternité', 'Arrêt Maladie', 'Accident du Travail'])('saves %s and a short text on a colored assignment day', async (status) => {
    const user = userEvent.setup();
    const assignmentNoteRow = {
      ...planningDayRow,
      id: 202,
      person_id: 11,
      vessel_id: 1,
      work_date: '2026-07-14',
      day_number: 14,
      slot365: 'assignment:100',
      comments: 'Cherbourg',
      source_label: 'seapilot-assignment-note',
    };
    const { client, rpc, dayScope } = createClient({ assignments: [assignmentOverviewRow], periods: [], days: [assignmentNoteRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    expect(screen.getByRole('button', { name: 'Ouvrir la fiche de COTENTIN' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter une bordée à COTENTIN' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' })).toBeInTheDocument();
    const dayCell = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });
    const previousDayCell = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 13/07/2026 pour Paul DURAND' });
    const firstDayCell = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 01/07/2026 pour Paul DURAND' });
    expect(previousDayCell).toHaveClass('is-segment-end');
    expect(dayCell).toHaveClass('is-segment-start');
    expect(firstDayCell).toHaveClass('is-first', 'is-segment-start', 'is-sea');
    expect(dayCell).toHaveClass('is-last', 'is-segment-start', 'is-sea');
    expect(container.querySelector('.planning-fleet-assignment-label')).not.toBeInTheDocument();
    expect(dayCell).not.toHaveTextContent(/En mer|À terre|Embarqué/i);
    await user.click(dayCell);
    expect(screen.queryByRole('dialog', { name: 'Statut et commentaire' })).not.toBeInTheDocument();
    fireEvent.contextMenu(dayCell);
    const dialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    expect(within(dialog).getByText('Tout le groupe de cases')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Congés' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Congés Paternité' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Arrêt Maladie' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Accident du Travail' })).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Vacance$/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: status }));
    const noteInput = within(dialog).getByLabelText('Commentaire');
    await user.clear(noteInput);
    await user.type(noteInput, 'Le Havre');
    await user.click(within(dialog).getByRole('button', { name: 'Appliquer à ce jour' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_planning_assignment_day_state', {
      p_assignment_id: 100,
      p_work_date: '2026-07-14',
      p_status: status,
      p_note: 'Le Havre',
    }));
    expect(await screen.findByText(`${status} ${status === 'Congés Paternité' ? 'enregistrés' : 'enregistré'} pour Paul DURAND le 14/07/2026.`)).toBeInTheDocument();
    expect(dayScope).toHaveBeenCalledWith('person_id', [11]);
  });

  it.each(['Repos', 'Congés Paternité'])('applies %s to a group through one RPC while keeping the original assignment dates', async (status) => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [], days: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    const cell = await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });
    fireEvent.contextMenu(cell);
    const dialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    await user.click(within(dialog).getByRole('button', { name: 'Tout le groupe de cases' }));
    await user.click(within(dialog).getByRole('radio', { name: status }));
    await user.type(within(dialog).getByLabelText('Commentaire'), 'Escale');
    await user.click(within(dialog).getByRole('button', { name: 'Appliquer à la période' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_planning_assignment_day_states', {
      p_assignment_id: 100,
      p_starts_on: assignmentOverviewRow.starts_on,
      p_ends_on: assignmentOverviewRow.ends_on,
      p_status: status,
      p_note: 'Escale',
    }));
    expect(rpc.mock.calls.filter(([name]) => name === 'save_planning_assignment_day_states')).toHaveLength(1);
    expect(rpc.mock.calls.some(([name]) => name === 'save_planning_assignment_day_state')).toBe(false);
    expect(await screen.findByText(`${status} ${status === 'Congés Paternité' ? 'enregistrés' : 'enregistré'} pour Paul DURAND sur toute la période.`)).toBeInTheDocument();
  });

  it.each(['day', 'group'])('saves a temporary function for the selected %s without editing the parent assignment or RH', async (scope) => {
    const user = userEvent.setup();
    const { client, rpc, updateAssignment } = createClient({ assignments: [{ ...assignmentOverviewRow, assignment_role: 'Capitaine' }], periods: [], days: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    fireEvent.contextMenu(await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' }));
    const dialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    expect(within(dialog).getByLabelText('Fonction temporaire')).toHaveValue('Capitaine');
    await user.selectOptions(within(dialog).getByLabelText('Fonction temporaire'), '2nd Capitaine');
    if (scope === 'group') await user.click(within(dialog).getByRole('button', { name: 'Tout le groupe de cases' }));
    expect(within(dialog).getByLabelText('Fonction temporaire')).toHaveValue('2nd Capitaine');
    await user.click(within(dialog).getByRole('button', { name: scope === 'day' ? 'Appliquer à ce jour' : 'Appliquer à la période' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith(scope === 'day' ? 'save_planning_assignment_day_details' : 'save_planning_assignment_day_details_range', {
      p_assignment_id: 100, p_status: 'En Mer', p_note: '', p_function_label: '2nd Capitaine',
      ...(scope === 'day' ? { p_work_date: '2026-07-14' } : { p_starts_on: '2026-07-01', p_ends_on: '2026-07-14' }),
    }));
    expect(updateAssignment).not.toHaveBeenCalled();
  });

  it('shows dated temporary function labels while retaining the RH function and the daily comment', async () => {
    const { client } = createClient({ assignments: [{ ...assignmentOverviewRow, assignment_role: 'Matelot' }], periods: [], days: [{
      ...planningDayRow, person_id: 11, vessel_id: 1, work_date: '2026-07-14', function_label: '2nd Capitaine',
      sailor_status: 'En Mer', slot365: 'assignment:100', source_label: 'seapilot-assignment-note', comments: 'Escale',
    }] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    const cell = await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });
    const row = cell.closest('.planning-timeline-row')! as HTMLElement;
    expect(row).toHaveClass('has-temporary-functions');
    expect(within(row).getByText('Matelot', { exact: true })).toBeInTheDocument();
    expect(within(row).getByText('Temp. : 2nd Capitaine')).toBeInTheDocument();
    expect(within(row).getByLabelText('Fonction temporaire : 2nd Capitaine, du 14/07/2026 au 14/07/2026')).toHaveTextContent('2nd C.');
    expect(cell).toHaveTextContent('Escale');
    expect(within(row).getAllByLabelText(/^Fonction temporaire/)).toHaveLength(1);
  });

  it('creates a board independently from the vessel staffing decision', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({
      assignments: [assignmentOverviewRow],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Ajouter une bordée à COTENTIN' }));

    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Bordée 1' });
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Jean MARTIN' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: 1,
      p_watch_group: 'Bordée 1',
      p_person_id: 10,
      p_reference_month: '2026-06-01',
    }));
  });

  it('adds and schedules a sailor on the active vessel when an archived namesake has past assignments', async () => {
    const user = userEvent.setup();
    const vessel = { ...vesselRow, name: 'HIRONDELLE DE LA MANCHE', acronym: 'HIR' };
    const archivedVessel = { ...vessel, id: 2, active: false };
    const activeAssignment = {
      ...assignmentOverviewRow,
      vessel_name: vessel.name,
      watch_group: 'Bordée 1',
      starts_on: '2026-06-29',
      ends_on: '2026-06-29',
      status_label: 'En Mer',
      confirmation_status: 'confirmed',
    };
    const archivedAssignment = {
      ...activeAssignment,
      id: 101,
      vessel_id: archivedVessel.id,
      crew_person_id: secondCrewRow.id,
      crew_name: 'Luc MOREL',
      starts_on: '2026-06-28',
      ends_on: '2026-06-28',
    };
    const assignments = [activeAssignment, archivedAssignment];
    const { client, rpc } = createClient({
      vessels: [vessel, archivedVessel],
      people: [captainRow, crewRow, secondCrewRow],
      assignments,
      boardRows: [],
      createdBoardRow: { ...emptyBoardRow, id: 901, person_id: secondCrewRow.id, watch_group: 'Bordée 1' },
      days: [],
      periods: [],
      projects: [],
    });
    render(<PlanningPage client={client as never} roles={['armement']} />);

    await user.click(await screen.findByRole('button', { name: `Ajouter un marin à Bordée 1 de ${vessel.name}` }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter un marin à Bordée 1' });
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Luc MOREL' }));
    await screen.findByText('Luc MOREL a été ajouté comme ligne vide à Bordée 1.');
    expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: vessel.id,
      p_watch_group: 'Bordée 1',
      p_person_id: secondCrewRow.id,
      p_reference_month: '2026-06-01',
    });
    expect(screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 28/06/2026 pour Luc MOREL' })).toBeInTheDocument();

    assignments.push({
      ...archivedAssignment,
      id: 102,
      vessel_id: vessel.id,
      starts_on: '2026-06-30',
      ends_on: '2026-06-30',
    });
    await user.dblClick(screen.getByRole('button', { name: /^Case vide de Luc MOREL le 30\/06\/2026\./ }));
    expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({
        personId: secondCrewRow.id, vesselId: vessel.id, watchGroup: 'Bordée 1', workDate: '2026-06-30', status: 'En Mer',
      })],
    });
    expect(await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 30/06/2026 pour Luc MOREL' })).toBeInTheDocument();
  });

  it('lists only sailors whose employment overlaps the reference month and adds an eligible row', async () => {
    const user = userEvent.setup();
    const boardRows: unknown[] = [];
    const { client, rpc } = createClient({
      assignments: [assignmentOverviewRow],
      boardRows,
      createdBoardRow: {
        ...emptyBoardRow,
        id: 901,
        person_id: futureDepartureCrewRow.id,
      },
      people: [captainRow, crewRow, departedCrewRow, futureDepartureCrewRow, pastDepartureCrewRow, todayDepartureCrewRow],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    expect(within(dialog).getByText('Alain ANCIEN')).toBeInTheDocument();
    expect(within(dialog).getByText('Camille FUTURE')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ajouter Paul DURAND' })).toBeEnabled();
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['Bordée Générique', 'Capitaine', 'Matelot']);
    const captainGroup = within(dialog).getByRole('region', { name: 'Capitaine' });
    const sailorGroup = within(dialog).getByRole('region', { name: 'Matelot' });
    expect(within(captainGroup).getByText('Jean MARTIN')).toBeInTheDocument();
    expect(within(sailorGroup).getByText('Paul DURAND')).toBeInTheDocument();
    expect(within(captainGroup).queryByText('Paul DURAND')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Étienne PASSÉ')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Aline AUJOURD’HUI')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Camille FUTURE' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: 1,
      p_watch_group: 'Affectation',
      p_person_id: 14,
      p_reference_month: '2026-06-01',
    }));
    expect(await screen.findByText('Camille FUTURE a été ajouté comme ligne vide à Affectation.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer la ligne vide de Camille FUTURE' })).toBeInTheDocument();
  });

  it('adds a rehired sailor in the earlier month and checks each grid date against the separate contracts', async () => {
    const user = userEvent.setup();
    const returning = {
      ...secondCrewRow, function_label: 'Chef Mécanicien', contract_type: 'CDD',
      hired_on: '2027-01-12', departed_on: '2027-01-26',
      employment_periods: [
        { hiredOn: '2026-11-15', departedOn: '2026-12-01', contractType: 'CDI' },
        { hiredOn: '2027-01-12', departedOn: '2027-01-26', contractType: 'CDD' },
      ],
    };
    const assignments = [{ ...assignmentOverviewRow, starts_on: '2026-12-01', ends_on: '2026-12-31' }];
    const { client, rpc } = createClient({
      assignments, people: [captainRow, crewRow, returning], boardRows: [], days: [], periods: [],
      createdBoardRow: { ...emptyBoardRow, id: 901, person_id: returning.id, function_label: returning.function_label },
    });
    render(<PlanningPage client={client as never} roles={['armement']} />);
    fireEvent.change(await screen.findByLabelText('Mois de référence'), { target: { value: '2026-12' } });
    const open = async () => {
      await user.click(await screen.findByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
      return within(screen.getByRole('region', { name: 'Chef Mécanicien' }));
    };
    const december = await open();
    expect(december.getByText('CDI · Départ 01/12/2026')).toBeInTheDocument();
    expect(december.queryByText(/26\/01\/2027/)).not.toBeInTheDocument();
    await user.click(december.getByRole('button', { name: 'Ajouter Luc MOREL' }));
    await screen.findByText('Luc MOREL a été ajouté comme ligne vide à Affectation.');
    expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: 1, p_person_id: returning.id, p_watch_group: 'Affectation', p_reference_month: '2026-12-01',
    });
    await user.dblClick(screen.getByRole('button', { name: /Case vide de Luc MOREL le 02\/12\/2026/ }));
    expect(screen.getByText(/02\/12\/2026 est hors des périodes d’emploi de Luc MOREL/)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything());
    assignments.push({ ...assignmentOverviewRow, id: 102, crew_person_id: returning.id, crew_name: 'Luc MOREL',
      starts_on: '2026-12-01', ends_on: '2026-12-01' });
    await user.dblClick(screen.getByRole('button', { name: /Case vide de Luc MOREL le 01\/12\/2026/ }));
    expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({ personId: returning.id, workDate: '2026-12-01' })],
    });
    await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 01/12/2026 pour Luc MOREL' });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2027-01' } });
    const january = await open();
    expect(january.getByText('CDD · Départ 26/01/2027')).toBeInTheDocument();
    expect(january.queryByText(/01\/12\/2026/)).not.toBeInTheDocument();
  });

  it('orders function groups, hides missing functions and only shows dated contract details', async () => {
    const user = userEvent.setup();
    const orderedPeople = [
      { ...crewRow, id: 1001, first_name: 'Benjamin', last_name: 'BON', function_label: 'Président' },
      { ...crewRow, id: 1002, first_name: 'Adrien', last_name: 'BOIS', function_label: 'Capitaine' },
      { ...crewRow, id: 1003, first_name: 'Arnaud', last_name: 'HAUTEMANIERE', function_label: 'Chef Mécanicien' },
      { ...crewRow, id: 1004, first_name: 'Boris', last_name: 'BROT', function_label: '2nd Capitaine', contract_type: 'CDD', departed_on: '2026-12-31' },
      { ...crewRow, id: 1012, first_name: 'Marine', last_name: 'MACHINE', function_label: 'Second Mécanicien' },
      { ...crewRow, id: 1005, first_name: 'Matthieu', last_name: 'DURAND', function_label: "Maître d'Equipage" },
      { ...crewRow, id: 1006, first_name: 'Alexandre', last_name: 'ROUPSARD', function_label: 'Matelot polyvalent' },
      { ...crewRow, id: 1007, first_name: 'Clément', last_name: 'DEROBERT', function_label: 'Matelot Qualifié' },
      { ...crewRow, id: 1008, first_name: 'Christophe', last_name: 'MINASSIAN', function_label: 'Directeur QHSE / Chef de Projet' },
      { ...crewRow, id: 1009, first_name: 'Sophie', last_name: 'HAMEL', function_label: 'Directrice Administrative et Financière' },
      { ...crewRow, id: 1010, first_name: 'Adam', last_name: 'DEBORDEAUX', function_label: 'Stagiaire' },
      { ...crewRow, id: 1011, first_name: 'Profil', last_name: 'SANS-FONCTION', function_label: '' },
    ];
    const { client } = createClient({ assignments: [assignmentOverviewRow], people: orderedPeople });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Bordée Générique',
      'Président',
      'Capitaine',
      'Chef Mécanicien',
      '2nd Capitaine',
      'Second Mécanicien',
      "Maître d'Equipage",
      'Matelot polyvalent',
      'Matelot Qualifié',
      'Directeur QHSE / Chef de Projet',
      'Directrice Administrative et Financière',
      'Stagiaire',
    ]);
    expect(within(dialog).queryByText('Profil SANS-FONCTION')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Fonction non renseignée')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('CDI · Départ non renseigné')).not.toBeInTheDocument();
    const presidentCard = within(dialog).getByText('Benjamin BON').closest('article')!;
    expect(within(presidentCard).queryByText(/CDI|Départ/)).not.toBeInTheDocument();
    const cddCard = within(dialog).getByText('Boris BROT').closest('article')!;
    expect(within(cddCard).getByText('CDD · Départ 31/12/2026')).toBeInTheDocument();
  });

  it('offers a sailor employed during January 2025 when that month is selected', async () => {
    const user = userEvent.setup();
    const loicAlix = {
      ...crewRow,
      id: 1012,
      first_name: 'Loïc',
      last_name: 'ALIX',
      hired_on: '2021-04-01',
      departed_on: '2025-01-20',
      active: false,
    };
    const hiredLater = {
      ...crewRow,
      id: 1013,
      first_name: 'Après',
      last_name: 'JANVIER',
      hired_on: '2025-02-01',
    };
    const januaryAssignment = {
      ...assignmentOverviewRow,
      starts_on: '2025-01-01',
      ends_on: '2025-01-31',
    };
    const { client, rpc } = createClient({ assignments: [januaryAssignment], people: [loicAlix, hiredLater] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2025-01' } });
    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));

    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    expect(within(dialog).getByText(/mois de référence/)).toHaveTextContent('janvier 2025');
    expect(within(dialog).getByRole('button', { name: 'Ajouter Loïc ALIX' })).toBeEnabled();
    expect(within(dialog).queryByText('Après JANVIER')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Loïc ALIX' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: 1,
      p_watch_group: 'Affectation',
      p_person_id: 1012,
      p_reference_month: '2025-01-01',
    }));
  });

  it('keeps a historical sailor selectable when creating an assignment inside employment dates', async () => {
    const user = userEvent.setup();
    const loicAlix = {
      ...crewRow,
      id: 1012,
      first_name: 'Loic',
      last_name: 'ALIX',
      hired_on: '2024-07-01',
      departed_on: '2025-12-02',
      active: false,
    };
    const hiredLater = {
      ...crewRow,
      id: 1013,
      first_name: 'Après',
      last_name: 'JANVIER',
      hired_on: '2025-02-01',
      active: false,
    };
    const createdAssignment = {
      ...assignmentRow,
      id: 102,
      crew_person_id: loicAlix.id,
      starts_on: '2025-01-10',
      ends_on: '2025-01-10',
      watch_group: 'Affectation',
      status_label: 'En Mer',
    };
    const { client, insertAssignment } = createClient({
      assignments: [],
      people: [loicAlix, hiredLater],
      createdAssignment,
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2025-01' } });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    await user.click(screen.getByRole('button', { name: 'Créer une affectation' }));
    fireEvent.change(screen.getByLabelText('Debut'), { target: { value: '2025-01-10T08:00' } });
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2025-01-10T20:00' } });

    const sailorSelect = screen.getByLabelText<HTMLSelectElement>('Marin');
    expect(Array.from(sailorSelect.options).map((option) => option.textContent)).toContain('Loic ALIX · Matelot');
    expect(Array.from(sailorSelect.options).map((option) => option.textContent)).not.toContain('Après JANVIER · Matelot');
    await user.selectOptions(screen.getByLabelText('Navire'), '1');
    await user.selectOptions(sailorSelect, String(loicAlix.id));
    await user.selectOptions(screen.getByLabelText('Fonction'), 'Matelot polyvalent');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ajouter' }));

    await waitFor(() => expect(insertAssignment).toHaveBeenCalledWith(expect.objectContaining({
      crew_person_id: loicAlix.id,
      starts_on: '2025-01-10',
      ends_on: '2025-01-10',
    })));
  });

  it('allows adding an eligible sailor even when an existing planning record is present', async () => {
    const user = userEvent.setup();
    const departedAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      crew_person_id: 13,
      crew_name: 'Alain ANCIEN',
    };
    const { client, rpc } = createClient({
      assignments: [assignmentOverviewRow, departedAssignment],
      people: [captainRow, crewRow, departedCrewRow],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' });
    await user.click(within(dialog).getByRole('button', { name: 'Ajouter Alain ANCIEN' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_planning_board_row_for_month', {
      p_vessel_id: 1,
      p_watch_group: 'Affectation',
      p_person_id: 13,
      p_reference_month: '2026-06-01',
    }));
  });

  it('hides saved empty rows but shows a sailor added again until an assignment is entered', async () => {
    const user = userEvent.setup();
    const assignments = [assignmentOverviewRow, {
      ...assignmentOverviewRow, id: 101, crew_person_id: 13, crew_name: 'Alain ANCIEN',
      starts_on: '2025-01-01', ends_on: '2025-01-10',
    }];
    const { client, rpc } = createClient({
      assignments,
      boardRows: [{ ...emptyBoardRow, id: 901 }],
      people: [captainRow, crewRow, departedCrewRow],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const emptyCellName = /Case vide de Alain ANCIEN le 15\/07\/2026/;
    expect(screen.queryByRole('button', { name: emptyCellName })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Affectation de COTENTIN' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Ajouter un marin à Affectation' }))
      .getByRole('button', { name: 'Ajouter Alain ANCIEN' }));
    expect(await screen.findByRole('button', { name: emptyCellName })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    expect(await screen.findByRole('button', { name: emptyCellName })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-10' } });
    expect(screen.queryByRole('button', { name: /Case vide de Alain ANCIEN/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aujourd’hui' }));
    expect(screen.getByRole('button', { name: emptyCellName })).toBeInTheDocument();

    assignments.push({
      ...assignmentOverviewRow, id: 102, crew_person_id: 13, crew_name: 'Alain ANCIEN',
      starts_on: '2026-07-15', ends_on: '2026-07-15',
    });
    await user.dblClick(screen.getByRole('button', { name: emptyCellName }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything()));
    await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 15/07/2026 pour Alain ANCIEN' });

    assignments.pop();
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: emptyCellName })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Modifier le statut et le commentaire du 15/07/2026 pour Alain ANCIEN' })).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('delete_planning_board_row', expect.anything());
  });

  it.each(['assignment', 'period'])('keeps Gary editable after adding him with past %s records', async (historyKind) => {
    const user = userEvent.setup();
    const gary = { ...crewRow, id: 17, first_name: 'Gary', last_name: 'LEFEVRE' };
    const currentAssignment = { ...assignmentOverviewRow, vessel_name: 'LE ROZEL', watch_group: 'Bordée 1' };
    const oldAssignment = { ...currentAssignment, id: 101, crew_person_id: gary.id, crew_name: 'Gary LEFEVRE',
      starts_on: '2026-06-01', ends_on: '2026-06-10' };
    const assignments = historyKind === 'assignment' ? [currentAssignment, oldAssignment] : [currentAssignment];
    // Imported historical periods can identify their vessel/person only by name.
    const periods = historyKind === 'assignment' ? [] : [{ ...planningPeriodRow, id: 101, vessel_id: null, person_id: null,
      vessel_name: 'LE ROZEL', crew_name: 'Gary LEFEVRE', starts_on: '2026-06-01', ends_on: '2026-06-10' }];
    const { client, rpc } = createClient({ assignments, projects: [],
      vessels: [{ ...vesselRow, name: 'LE ROZEL' }], people: [captainRow, crewRow, gary],
      boardRows: [{ ...emptyBoardRow, id: 901, person_id: gary.id, watch_group: 'Bordée 1' }],
      periods,
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-07' } });
    fireEvent.change(screen.getByLabelText('Mois de référence'), { target: { value: '2026-06' } });
    await user.click(screen.getByRole('button', { name: 'Filtres' }));
    await user.selectOptions(screen.getByLabelText('Filtre navire'), 'LE ROZEL');
    const emptyCellName = /Case vide de Gary LEFEVRE le 30\/06\/2026/;
    expect(screen.getByRole('button', { name: emptyCellName })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajouter un marin à Bordée 1 de LE ROZEL' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Ajouter un marin à Bordée 1' }))
      .getByRole('button', { name: 'Ajouter Gary LEFEVRE' }));
    expect(await screen.findByText('Gary LEFEVRE a été ajouté comme ligne vide à Bordée 1.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: emptyCellName })).toBeInTheDocument();
    expect(screen.getByLabelText('Filtre navire')).toHaveValue('LE ROZEL');
    expect(screen.queryByRole('button', { name: 'Filtre actif' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser' })).not.toBeDisabled());
    expect(screen.getByRole('button', { name: emptyCellName })).toBeInTheDocument();
    assignments.splice(1);
    periods.splice(0);
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser' })).not.toBeDisabled());
    expect(screen.getByRole('button', { name: emptyCellName })).toBeInTheDocument();
    assignments.push({ ...oldAssignment, id: 102, starts_on: '2026-06-30', ends_on: '2026-06-30' });
    await user.dblClick(screen.getByRole('button', { name: emptyCellName }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({ personId: gary.id, vesselId: 1, watchGroup: 'Bordée 1', workDate: '2026-06-30', status: 'En Mer' })],
    }));
    await screen.findByRole('button', { name: 'Modifier le statut et le commentaire du 30/06/2026 pour Gary LEFEVRE' });

    assignments.splice(1);
    periods.splice(0);
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: emptyCellName })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Modifier le statut et le commentaire du 30/06/2026 pour Gary LEFEVRE' })).not.toBeInTheDocument();
  }, 20_000);

  it('colors an empty fleet cell only on double-click without opening the full form', async () => {
    const user = userEvent.setup();
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const emptyCell = screen.getByRole('button', { name: /Case vide de Paul DURAND le 15\/07\/2026.*Double-cliquer pour colorer la case/ });
    await user.click(emptyCell);
    expect(emptyCell.querySelector('.planning-empty-cell-marker')).not.toBeInTheDocument();
    expect(screen.queryByText('Formulaire complet')).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything());

    await user.dblClick(emptyCell);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('apply_planning_grid_cells', {
      p_cells: [expect.objectContaining({
        personId: 11,
        vesselId: 1,
        workDate: '2026-07-15',
        status: 'En Mer',
      })],
    }));
    expect(screen.queryByText('Formulaire complet')).not.toBeInTheDocument();
    expect(container.querySelector('.planning-empty-cell-marker.is-default')).toBeInTheDocument();
  });

  it('renders a continuous fleet assignment label without replacing daily interaction buttons', async () => {
    const { client } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    expect(container.querySelector('.planning-fleet-assignment-label')).toHaveTextContent('COTENTIN');
    expect(container.querySelectorAll('.planning-assignment-note-cell').length).toBeGreaterThan(1);
    expect(screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 10/07/2026 pour Paul DURAND' })).toBeInTheDocument();
  });

  it('keeps a legacy fleet period visible when no daily assignment id exists', async () => {
    const { client } = createClient({ assignments: [], periods: [planningPeriodRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const periodBar = container.querySelector('.planning-crew-bar.is-fleet-tree.is-sea');
    expect(periodBar).toBeInTheDocument();
    expect(periodBar).not.toHaveClass('has-daily-grid');
    expect(container.querySelectorAll('.planning-assignment-note-cell')).toHaveLength(0);
  });

  it('uses an amber empty-cell marker for Armement - Cherbourg personnel', async () => {
    const user = userEvent.setup();
    const armementVessel = { ...vesselRow, name: 'ARMEMENT - CHERBOURG', acronym: 'ARM' };
    const armementAssignment = { ...assignmentOverviewRow, vessel_name: 'ARMEMENT - CHERBOURG' };
    const { client } = createClient({ vessels: [armementVessel], assignments: [armementAssignment], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });

    const emptyCell = screen.getByRole('button', { name: /Case vide de Paul DURAND le 15\/07\/2026/ });
    await user.dblClick(emptyCell);
    expect(emptyCell.querySelector('.planning-empty-cell-marker.is-armement')).toBeInTheDocument();
  });

  it('pans the calendar horizontally and vertically while the pointer is held', async () => {
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const calendar = container.querySelector<HTMLElement>('.planning-calendar-scroll')!;
    const emptyCell = screen.getByRole('button', { name: /Case vide de Paul DURAND le 15\/07\/2026/ });
    calendar.scrollLeft = 120;
    calendar.scrollTop = 40;

    fireEvent.pointerDown(emptyCell, { button: 0, buttons: 1, pointerId: 7, clientX: 300, clientY: 260 });
    expect(calendar).toHaveClass('is-panning');
    fireEvent.pointerMove(window, { buttons: 1, pointerId: 7, clientX: 250, clientY: 200 });
    expect(calendar.scrollLeft).toBe(170);
    expect(calendar.scrollTop).toBe(100);
    fireEvent.pointerUp(window, { button: 0, pointerId: 7, clientX: 250, clientY: 200 });

    expect(calendar).not.toHaveClass('is-panning');
    expect(emptyCell.querySelector('.planning-empty-cell-marker')).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('apply_planning_grid_cells', expect.anything());
  });

  it('supports Ctrl+X and Ctrl+V between grid dates through the atomic move RPC', async () => {
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const source = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });
    const target = screen.getByRole('button', { name: /Case vide de Paul DURAND le 18\/07\/2026/ });

    fireEvent.click(source, { button: 0, ctrlKey: true });
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
    await screen.findByText(/1 case copiée/);
    fireEvent.keyDown(window, { key: 'x', ctrlKey: true });
    await screen.findByText(/1 case coupée/);
    fireEvent.click(target, { button: 0 });
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('move_planning_grid_cells', expect.objectContaining({
      p_source_cells: [expect.objectContaining({ assignmentId: 100, workDate: '2026-07-14' })],
      p_target_cells: [expect.objectContaining({ personId: 11, vesselId: 1, workDate: '2026-07-18' })],
      p_reason: 'Déplacement par couper-coller depuis la grille',
    })));
  });

  it('deletes selected persisted cells with Delete and records an explicit reason', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { client, rpc, dayScope, assignmentScope } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const source = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });
    fireEvent.click(source, { button: 0, ctrlKey: true });
    fireEvent.keyDown(window, { key: 'Delete' });

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('remove_planning_grid_cells', {
      p_cells: [expect.objectContaining({ assignmentId: 100, workDate: '2026-07-14' })],
      p_reason: 'Suppression manuelle depuis la grille',
    }));
    expect(confirm).toHaveBeenCalledOnce();
    await screen.findByText('1 case supprimée ; la modification est historisée.');
    expect(dayScope).toHaveBeenCalledWith('person_id', [11]);
    expect(assignmentScope).toHaveBeenCalledWith('crew_person_id', [11]);
    expect(rpc.mock.calls.filter(([name]) => name === 'planning_assignment_overview_with_revisions')).toHaveLength(1);
    confirm.mockRestore();
  });

  it('deletes one case or its group from the contextual menu without a native confirmation', async () => {
    const user = userEvent.setup();
    const nativeConfirm = vi.spyOn(window, 'confirm');
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const source = screen.getByRole('button', { name: 'Modifier le statut et le commentaire du 14/07/2026 pour Paul DURAND' });

    fireEvent.contextMenu(source);
    const dialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    expect(within(dialog).getByRole('button', { name: 'Supprimer cette case' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tout le groupe de cases' }));
    expect(within(dialog).getByRole('button', { name: 'Supprimer le groupe' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Ce jour' }));
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer cette case' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmer la suppression' }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('remove_planning_grid_cells', {
      p_cells: [expect.objectContaining({ assignmentId: 100, workDate: '2026-07-14' })],
      p_reason: 'Suppression depuis le menu contextuel d’une case',
    }));
    expect(nativeConfirm).not.toHaveBeenCalled();
    nativeConfirm.mockRestore();
  });

  it.each(['native', 'fallback'] as const)('keeps %s fullscreen active when an assignment is cancelled from its form', async (mode) => {
    const user = userEvent.setup();
    const nativeConfirm = vi.spyOn(window, 'confirm');
    const { client, updateAssignment } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const workspace = container.querySelector<HTMLElement>('.planning-workspace')!;
    Object.defineProperty(workspace, 'requestFullscreen', {
      configurable: true,
      value: mode === 'native' ? vi.fn(async () => {
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: workspace });
        fireEvent(document, new Event('fullscreenchange'));
      }) : undefined,
    });
    try {
      await user.click(screen.getByRole('button', { name: 'Afficher le planning en plein écran' }));
      if (mode === 'fallback') expect(workspace).toHaveClass('is-fullscreen-fallback');

      await user.dblClick(container.querySelector<HTMLButtonElement>('.planning-crew-bar')!);
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Annuler l’affectation' }));
      expect(within(dialog).getByText(/Elle restera visible et historisée/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Confirmer' }));

      await waitFor(() => expect(updateAssignment).toHaveBeenCalled());
      expect(workspace).toHaveClass('is-fullscreen');
      expect(nativeConfirm).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
      nativeConfirm.mockRestore();
    }
  });

  it.each([
    ['leave', '2026-07-09T16:00:00Z', '09', '2026-07-19T16:00:00.000Z'],
    ['rtt', '2026-07-09T16:00:00Z', '09', '2026-07-19T16:00:00.000Z'],
    ['leave', '2026-07-09T22:00:00Z', '09', '2026-07-19T22:00:00.000Z'],
    ['rtt', '2026-07-09T22:00:00Z', '09', '2026-07-19T22:00:00.000Z'],
    ['rtt', '2026-07-06T22:00:00Z', '06', '2026-07-16T22:00:00.000Z'],
  ])('lets administrators drag approved %s ending at %s while preserving its exclusive end', async (type, end, lastDay, movedEnd) => {
    const { client, rpc } = createClient({ assignments: [assignmentOverviewRow], absences: [{ ...approvedLeaveRow, absence_type: type, ends_at: end }], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const vacation = await screen.findByRole('button', { name: `${type === 'rtt' ? 'RTT' : 'Congés'} validés du 06/07/2026 au ${lastDay}/07/2026` });
    expect(vacation).toHaveAttribute('draggable', 'true');
    const values = new Map<string, string>();
    const dataTransfer = {
      dropEffect: 'move',
      effectAllowed: 'move',
      types: [] as string[],
      getData: (type: string) => values.get(type) || '',
      setData: (type: string, value: string) => {
        values.set(type, value);
        dataTransfer.types = [...values.keys()];
      },
    };
    fireEvent.dragStart(vacation, { dataTransfer });
    const target = vacation.closest('.planning-timeline-row')!.querySelector<HTMLElement>('[data-planning-drop-date="2026-07-16"]')!;
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('move_planning_approved_absence', {
      p_absence_id: 701,
      p_starts_at: '2026-07-16T06:00:00.000Z',
      p_ends_at: movedEnd,
    }));
  });

  it('keeps rejected requests visible on the planning timeline', async () => {
    const { client } = createClient({ assignments: [assignmentOverviewRow], absences: [rejectedLeaveRow], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    expect(await screen.findByRole('button', { name: /Congés refusés du 06\/07\/2026 au 09\/07\/2026/ })).toBeInTheDocument();
  });

  it('keeps cancelled requests visible until they are permanently deleted', async () => {
    const { client } = createClient({ assignments: [assignmentOverviewRow], absences: [cancelledLeaveRow], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    expect(await screen.findByRole('button', { name: /Congés annulés du 06\/07\/2026 au 09\/07\/2026/ })).toBeInTheDocument();
  });

  it('resolves a visible conflict by removing only the overlap after confirmation', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const conflictAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      vessel_id: 2,
      vessel_name: 'SUROIT',
      starts_on: '2026-07-10',
      ends_on: '2026-07-12',
    };
    const { client, rpc } = createClient({ vessels: [vesselRow, secondVesselRow], assignments: [assignmentOverviewRow, conflictAssignment], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const conflictCells = screen.getAllByRole('button', { name: /Conflit.*11\/07\/2026 pour Paul DURAND/ });

    await userEvent.setup().click(conflictCells[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Résoudre le conflit d’affectation' });
    await userEvent.setup().click(within(dialog).getAllByRole('button', { name: /COTENTIN.*Garder cette ligne/ })[0]);

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('resolve_planning_grid_conflict_cells', expect.objectContaining({
      p_cells: [
        expect.objectContaining({ assignmentId: 101, eventKind: 'assignment', eventId: 101, workDate: '2026-07-10' }),
        expect.objectContaining({ assignmentId: 101, eventKind: 'assignment', eventId: 101, workDate: '2026-07-11' }),
        expect.objectContaining({ assignmentId: 101, eventKind: 'assignment', eventId: 101, workDate: '2026-07-12' }),
      ],
      p_reason: 'Résolution de conflit : priorité à COTENTIN / Affectation',
    })));
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
  });

  it('opens and resolves a conflict against a historical period without an assignment id', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const historicalPeriod = {
      ...planningPeriodRow,
      id: 301,
      person_id: 11,
      vessel_id: 2,
      vessel_name: 'SUROIT',
      starts_on: '2026-07-10',
      ends_on: '2026-07-12',
      slot365_source_id: '301',
      slot365_source_key: 'SLOT-301',
    };
    const { client, rpc } = createClient({
      vessels: [vesselRow, secondVesselRow],
      assignments: [assignmentOverviewRow],
      periods: [historicalPeriod],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const conflictCell = screen.getByRole('button', { name: /Conflit.*11\/07\/2026 pour Paul DURAND/ });

    await userEvent.setup().click(conflictCell);
    const dialog = await screen.findByRole('dialog', { name: 'Résoudre le conflit d’affectation' });
    await userEvent.setup().click(within(dialog).getByRole('button', { name: /COTENTIN.*Garder cette ligne/ }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('resolve_planning_grid_conflict_cells', expect.objectContaining({
      p_cells: [
        expect.objectContaining({ assignmentId: null, eventKind: 'period', eventId: 301, workDate: '2026-07-10' }),
        expect.objectContaining({ assignmentId: null, eventKind: 'period', eventId: 301, workDate: '2026-07-11' }),
        expect.objectContaining({ assignmentId: null, eventKind: 'period', eventId: 301, workDate: '2026-07-12' }),
      ],
      p_reason: 'Résolution de conflit : priorité à COTENTIN / Affectation',
    })));
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockRestore();
  });

  it('waits for one completed left click before opening conflict prioritization', async () => {
    const conflictAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      vessel_id: 2,
      vessel_name: 'SUROIT',
      starts_on: '2026-07-10',
      ends_on: '2026-07-12',
    };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow],
      assignments: [assignmentOverviewRow, conflictAssignment],
      periods: [],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const conflictCell = screen.getAllByRole('button', { name: /Conflit.*11\/07\/2026 pour Paul DURAND/ })[0];

    fireEvent.pointerDown(conflictCell, { button: 0 });
    expect(screen.queryByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).not.toBeInTheDocument();
    fireEvent.pointerUp(conflictCell, { button: 0 });
    fireEvent.click(conflictCell.querySelector('.planning-grid-conflict-icon')!, { button: 0, detail: 1 });

    expect(await screen.findByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).toBeInTheDocument();
    expect(screen.getAllByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).toHaveLength(1);
  });

  it('opens conflict prioritization even when grid cells were copied previously', async () => {
    const conflictAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      vessel_id: 2,
      vessel_name: 'SUROIT',
      starts_on: '2026-07-10',
      ends_on: '2026-07-12',
    };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow],
      assignments: [assignmentOverviewRow, conflictAssignment],
      periods: [],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const conflictCell = screen.getAllByRole('button', { name: /Conflit.*11\/07\/2026 pour Paul DURAND/ })[0];

    fireEvent.click(conflictCell, { button: 0, ctrlKey: true });
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
    fireEvent.click(conflictCell, { button: 0, detail: 1 });

    expect(await screen.findByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).toBeInTheDocument();
    expect(screen.getAllByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).toHaveLength(1);
  });

  it('keeps right-click and double-click workflows on conflict cells', async () => {
    const user = userEvent.setup();
    const conflictAssignment = {
      ...assignmentOverviewRow,
      id: 101,
      vessel_id: 2,
      vessel_name: 'SUROIT',
      starts_on: '2026-07-10',
      ends_on: '2026-07-12',
    };
    const { client } = createClient({
      vessels: [vesselRow, secondVesselRow],
      assignments: [assignmentOverviewRow, conflictAssignment],
      periods: [],
    });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const conflictCell = screen.getAllByRole('button', { name: /Conflit.*11\/07\/2026 pour Paul DURAND/ })[0];

    fireEvent.contextMenu(conflictCell);
    const statusDialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    expect(screen.queryByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).not.toBeInTheDocument();
    await user.click(within(statusDialog).getByRole('button', { name: 'Fermer' }));

    await user.dblClick(conflictCell);
    const fullForm = await screen.findByRole('dialog');
    expect(within(fullForm).getByText('Formulaire complet')).toBeInTheDocument();
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    expect(screen.queryByRole('dialog', { name: 'Résoudre le conflit d’affectation' })).not.toBeInTheDocument();
  });

  it('opens daily status on right-click and the full assignment form only on double-click', async () => {
    const user = userEvent.setup();
    const historicalAssignment = { ...assignmentOverviewRow, assignment_role: 'Second capitaine' };
    const { client } = createClient({ assignments: [historicalAssignment], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const bar = container.querySelector<HTMLButtonElement>('.planning-crew-bar')!;

    await user.click(bar);
    expect(bar).toHaveClass('is-selected');
    expect(screen.queryByRole('dialog', { name: 'Statut et commentaire' })).not.toBeInTheDocument();
    fireEvent.contextMenu(bar);
    const statusDialog = await screen.findByRole('dialog', { name: 'Statut et commentaire' });
    expect(within(statusDialog).getByText('Tout le groupe de cases')).toBeInTheDocument();
    await user.click(within(statusDialog).getByRole('button', { name: 'Fermer' }));

    await user.dblClick(bar);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Formulaire complet')).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: /Modifier · Paul DURAND/ })).toBeInTheDocument();
    const statusSelect = within(dialog).getByLabelText('Statut');
    expect(within(statusSelect).getByRole('option', { name: 'Congés Paternité' })).toBeInTheDocument();
    expect(within(statusSelect).getByRole('option', { name: 'Accident du Travail' })).toBeInTheDocument();
    await user.selectOptions(statusSelect, 'Congés Paternité');
    expect(statusSelect).toHaveValue('Congés Paternité');
    await user.selectOptions(statusSelect, 'Arrêt Maladie');
    expect(statusSelect).toHaveValue('Arrêt Maladie');
    const functionSelect = within(dialog).getByLabelText<HTMLSelectElement>('Fonction');
    expect(functionSelect.tagName).toBe('SELECT');
    expect(functionSelect).toHaveValue('2nd Capitaine');
    expect(Array.from(functionSelect.options).filter((option) => !option.hidden).map((option) => option.value)).toEqual(assignmentFunctionOptions);
    await user.selectOptions(functionSelect, 'Stagiaire');
    expect(functionSelect).toHaveValue('Stagiaire');
  });

  it('offers the three crew list formats and downloads CSV for the selected board', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:crew-list');
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }));
    let download = '';
    const clickLink = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      download = this.download;
    });
    onTestFinished(() => { clickLink.mockRestore(); vi.unstubAllGlobals(); });
    const crewListAssignment = { ...assignmentOverviewRow, starts_on: todayPlanningDate(), ends_on: todayPlanningDate() };
    const { client } = createClient({ assignments: [crewListAssignment], periods: [] });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Générer une crew list' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Date de la crew list')).toHaveValue(todayPlanningDate());
    expect(within(dialog).getByLabelText('Navire de la crew list')).toHaveValue('1');
    expect(within(dialog).getByLabelText('Navire de la crew list')).not.toHaveTextContent('NAVIRES SANS EQUIPAGE');
    expect(within(dialog).getByLabelText('Bordée de la crew list')).toHaveValue('Affectation');
    expect(within(dialog).getByLabelText('Format de la crew list')).toHaveValue('xlsx');
    await user.selectOptions(within(dialog).getByLabelText('Format de la crew list'), 'pdf');
    expect(within(dialog).getByRole('button', { name: 'Générer PDF' })).toBeEnabled();
    await user.selectOptions(within(dialog).getByLabelText('Format de la crew list'), 'csv');
    await user.click(within(dialog).getByRole('button', { name: 'Générer CSV' }));
    await waitFor(() => expect(download).toBe(`crew-list-cotentin-affectation-${todayPlanningDate()}.csv`));
    expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'text/csv;charset=utf-8' }));
  });

  it('pins every weekend background cell to its calendar column', async () => {
    const { client } = createClient({ periods: [planningPeriodRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const cells = [...container.querySelectorAll<HTMLElement>('.planning-timeline-row .planning-day-cell.is-weekend')];
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((cell) => Boolean(cell.style.gridColumn))).toBe(true);
    expect(cells.every((cell) => cell.style.gridRow === '1')).toBe(true);
  });

  it('previews the colored period continuously while an administrator resizes it', async () => {
    const user = userEvent.setup();
    const { client } = createClient({ assignments: [], periods: [planningPeriodRow] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('tab', { name: 'Équipages' }));
    const bar = container.querySelector<HTMLElement>('.planning-crew-bar')!;
    const endHandle = bar.querySelector<HTMLElement>('.planning-resize-handle.is-end')!;
    const initialPlacement = bar.style.gridColumn;

    fireEvent.pointerDown(endHandle, { clientX: 100 });
    fireEvent.pointerMove(window, { clientX: 168 });

    await waitFor(() => expect(bar).toHaveClass('is-resize-preview'));
    expect(bar.style.gridColumn).not.toBe(initialPlacement);
    fireEvent.pointerCancel(window);
  });

  it('highlights the full destination span while a colored assignment is moving', async () => {
    const { client } = createClient({ assignments: [assignmentOverviewRow], periods: [] });
    const { container } = render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    const bar = container.querySelector<HTMLElement>('.planning-crew-bar')!;
    const target = container.querySelector<HTMLElement>('.planning-timeline-row.is-fleet-person [data-planning-drop-date="2026-07-20"]')!;
    const payloads = new Map<string, string>();
    const dataTransfer = {
      dropEffect: 'none',
      effectAllowed: 'none',
      types: [] as string[],
      setData(type: string, value: string) { payloads.set(type, value); this.types = [...payloads.keys()]; },
      getData(type: string) { return payloads.get(type) || ''; },
    };

    fireEvent.dragStart(bar, { dataTransfer });
    fireEvent.dragEnter(target, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });

    await waitFor(() => expect(container.querySelector('.planning-move-preview.is-crew')).toBeInTheDocument());
    expect(bar).toHaveClass('is-dragging');
  });

  it('keeps refreshed absences, visits, providers and audits when the initial requests finish later', async () => {
    const user = userEvent.setup();
    const initialAbsences = deferredAuxiliaryResponse();
    const initialProviders = deferredAuxiliaryResponse();
    const initialVisits = deferredAuxiliaryResponse();
    const initialAudits = deferredAuxiliaryResponse();
    const provider = { id: 91, name: 'Atelier récent', service_type: 'Maintenance' };
    const visit = { id: 801, vessel_id: 1, visit_type: 'technical_stop', provider_id: 91, provider,
      comments: '', created_at: '2026-07-01T08:00:00Z', updated_at: '2026-07-01T08:00:00Z', attachments: [],
      occurrences: [{ id: 1, scheduled_at: '2026-07-10T08:00:00Z' }, { id: 2, scheduled_at: '2026-07-12T08:00:00Z' }] };
    const audit = { id: 'audit-recent', kind: 'ovid', siteId: '1', siteName: 'COTENTIN', vesselId: 1,
      plannedOn: '2026-07-09', performedOn: null, title: 'Dossier récent', status: 'planned', canOpen: false };
    const { client } = createClient({ auxiliaryResponses: {
      absences: [initialAbsences.promise, { data: [approvedLeaveRow], error: null }],
      providers: [initialProviders.promise, { data: [provider], error: null }],
      visits: [initialVisits.promise, { data: [visit], error: null }],
      audits: [initialAudits.promise, { data: [audit], error: null }],
    } });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await screen.findByRole('button', { name: 'OVID · COTENTIN, 09/07/2026' });
    await screen.findByRole('button', { name: /Congés validés du 06\/07\/2026 au 09\/07\/2026/ });
    await screen.findByRole('button', { name: 'Arrêt Technique avec Atelier récent, du 10/07/2026 au 12/07/2026' });

    await act(async () => {
      initialAbsences.resolve({ data: [], error: null });
      initialProviders.resolve({ data: [{ ...provider, name: 'Atelier ancien' }], error: null });
      initialVisits.resolve({ data: [], error: null });
      initialAudits.resolve({ data: [{ ...audit, plannedOn: '2026-06-30' }], error: null });
    });
    expect(screen.getByRole('button', { name: 'OVID · COTENTIN, 09/07/2026' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OVID · COTENTIN, 30/06/2026' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Congés validés du 06\/07\/2026 au 09\/07\/2026/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Arrêt Technique avec Atelier récent/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ajouter une visite ou un audit à COTENTIN' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Prestataire' }));
    expect(screen.getByRole('option', { name: /Atelier récent/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Atelier ancien/ })).not.toBeInTheDocument();
  });

  it.each(['absences', 'visits', 'audits', 'certificateVisits'] as const)('ignores an obsolete %s error but still reports the latest failure', async (resource) => {
    const user = userEvent.setup();
    const initial = deferredAuxiliaryResponse();
    const latest = deferredAuxiliaryResponse();
    const { client } = createClient({ auxiliaryResponses: {
      [resource]: [initial.promise, { data: [], error: null }, latest.promise],
    } });
    render(<PlanningPage client={client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser' })).toBeEnabled());
    await act(async () => { initial.reject(new Error(`Ancienne erreur ${resource}`)); });
    expect(screen.queryByText(`Ancienne erreur ${resource}`)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    await act(async () => { latest.reject(new Error(`Dernière erreur ${resource}`)); });
    expect(await screen.findByText(`Dernière erreur ${resource}`)).toBeInTheDocument();
    expect(screen.queryByText(`Ancienne erreur ${resource}`)).not.toBeInTheDocument();
  });

  it('invalidates pending auxiliary requests when the authenticated client changes', async () => {
    const initial = deferredAuxiliaryResponse();
    const audit = { id: 'old-client-audit', kind: 'ovid', siteId: '1', siteName: 'COTENTIN', vesselId: 1,
      plannedOn: '2026-06-30', performedOn: null, title: 'Ancien compte', status: 'planned', canOpen: false };
    const first = createClient({ auxiliaryResponses: { audits: [initial.promise] } });
    const next = createClient({ planningAudits: [{ ...audit, id: 'new-client-audit', plannedOn: '2026-07-09' }] });
    const view = render(<PlanningPage client={first.client as never} roles={['admin']} />);
    await screen.findByRole('heading', { name: 'Planning' });
    view.rerender(<PlanningPage client={next.client as never} roles={['admin']} />);
    await screen.findByRole('button', { name: 'OVID · COTENTIN, 09/07/2026' });
    await act(async () => { initial.resolve({ data: [audit], error: null }); });
    expect(screen.getByRole('button', { name: 'OVID · COTENTIN, 09/07/2026' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OVID · COTENTIN, 30/06/2026' })).not.toBeInTheDocument();
  });
});
