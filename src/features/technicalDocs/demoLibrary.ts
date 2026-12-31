import type { Change } from './DocumentDialog';
import type { LibraryVessel, Location } from './library';
import { elementId } from '../home/vessels/plans/planElements';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { VesselPlan } from '../home/vessels/plans/vesselPlanQueries';

type Example = VesselPlan & { exampleFile?: File };

export function demoLibrary(manager: boolean): LibraryVessel[] {
  return ['GOURY', "L'ILE DE FRANCE", 'LANDEMER', 'LE ROZEL', 'SUROIT', 'KROKDUR', 'HIRONDELLE DE LA MANCHE', 'HOLENN EUSA']
    .slice(0, manager ? 8 : 1).map((name, i) => {
      const categories = ['Manuels de bord', 'Manuels de bord', 'Plans généraux', 'Sécurité'];
      const titles = ['Manuel d’exploitation', 'Entretien du moteur principal', 'Plan d’ensemble', 'Moyens de sauvetage'];
      const plans = titles.map((title, j) => ({ plan_key: String(j), title, category: categories[j], file_name: title + '.pdf',
        revision: null, technical_reference: null, drive_file_id: null }));
      return { id: i + 1, name, can_manage: manager, plans, schematics: [], assignments: [
        { section: 'machinery' as const, plan_key: '1', element_name: 'Moteur principal', element_key: 'Moteur principal' },
      ] };
    }).sort(compareFleetAssets);
}

export async function exampleFile(plan: Example) {
  if (plan.exampleFile) return plan.exampleFile;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  doc.text('SeaPilot - Document de démonstration', 20, 25);
  doc.text(plan.title, 20, 45, { maxWidth: 160 });
  return doc.output('blob');
}

export function changeExample(fleet: LibraryVessel[], location: Location, change: Change) {
  const { vessel, plan } = location;
  const key = plan?.plan_key ?? crypto.randomUUID();
  const savedKey = 'fields' in change && change.fields.target !== vessel.id ? crypto.randomUUID() : key;
  const next = fleet.map(ship => ({ ...ship, plans: [...ship.plans], assignments: [...ship.assignments] }));
  const origin = next.find(ship => ship.id === vessel.id)!;
  if ('element' in change) {
    origin.assignments = origin.assignments.filter(link => link.plan_key !== key || elementId(link) !== elementId(change.element));
    if (change.assigned) origin.assignments.push({ plan_key: key, ...change.element });
  } else {
    origin.plans = origin.plans.filter(item => item.plan_key !== key);
    if (!('fields' in change) || change.fields.target !== vessel.id) {
      origin.assignments = origin.assignments.filter(link => link.plan_key !== key);
    }
    if ('fields' in change) {
      const { target, title, category, file } = change.fields;
      const item: Example = { plan_key: savedKey, title, category, file_name: file?.name ?? plan!.file_name,
        exampleFile: file ?? (plan as Example | undefined)?.exampleFile, drive_file_id: null, revision: null, technical_reference: null };
      next.find(ship => ship.id === target)!.plans.push(item);
    }
  }
  return { next, key: savedKey };
}
