import { validateEmploymentPeriods, type UpdatePersonDetailsInput } from './peopleQueries';

export interface CreationIssue {
  field?: keyof UpdatePersonDetailsInput;
  message: string;
}

export function personCreationIssues(form: UpdatePersonDetailsInput): CreationIssue[] {
  const issues: CreationIssue[] = [];
  if (!form.firstName.trim()) issues.push({ field: 'firstName', message: 'Prénom manquant.' });
  if (!form.lastName.trim()) issues.push({ field: 'lastName', message: 'Nom manquant.' });
  // Sections unmount when switching tabs, so validate the saved values too.
  if (form.email.trim() && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*$/.test(form.email.trim())) {
    issues.push({ field: 'email', message: 'Adresse email invalide.' });
  }
  if (form.departedOn && !form.hiredOn) {
    issues.push({ field: 'hiredOn', message: 'Indiquez la date d’embauche si vous renseignez une date de départ.' });
  } else if (form.hiredOn) {
    const message = validateEmploymentPeriods([form]);
    if (message) issues.push({ field: 'departedOn', message });
  }
  return issues;
}

export function personCreationError(error: unknown): CreationIssue {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === '23505') {
    if (message?.includes('people_company_employee_identity_idx')) {
      return { field: 'employeeNumber', message: 'Ce matricule est déjà attribué à un collaborateur.' };
    }
    if (message?.includes('people_company_sailor_identity_idx')) {
      return { field: 'sailorNumber', message: 'Ce numéro de marin est déjà attribué à un collaborateur.' };
    }
    return { message: 'Un identifiant est déjà utilisé. Vérifiez les fiches existantes.' };
  }
  if (code === '42501') return { message: 'Vos droits ne permettent pas d’enregistrer cette fiche.' };
  if (code === '22023' && message?.includes('départ')) {
    return { field: 'departedOn', message: 'La date de départ ne peut pas précéder la date d’embauche.' };
  }
  return { message: 'Enregistrement non confirmé. Vérifiez si la fiche existe dans « Tous » avant de réessayer.' };
}
