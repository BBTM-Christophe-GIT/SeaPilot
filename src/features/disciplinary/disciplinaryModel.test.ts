import { describe, expect, it } from 'vitest';
import { maritimeCitation, maritimeReferences } from './disciplinaryReasons';
import { afterClearWorkingDays, deadlines, FAULTS, frenchDate, frenchHolidays, generateLetter, initialForm, invalidDisciplinaryDate, isLetterReviewed, isEmployed, letterIssues, monthDeadline, REASONS, SANCTIONS, todayParis, type FaultKey, type ReasonKey, type SanctionKey } from './disciplinaryModel';

const person = { id: 1, companyId: 1, firstName: 'Élodie', lastName: 'durand', functionLabel: 'Matelot', postalAddress: '1 rue du Port\n50100 Cherbourg', hiredOn: '2025-01-01', departedOn: '', contractType: 'CDI' };
describe('disciplinary legal calendar', () => {
  it('uses the date in Paris near midnight', () => expect(todayParis(new Date('2026-09-14T23:30:00Z'))).toBe('2026-09-15'));
  it('refuses invalid dates without crashing the deadline panel while editing', () => {
    const form = initialForm(person);
    for (const invalid of ['20232-11-18', '0000-01-01', '2026-02-29', '2026-04-31']) {
      const bad = { ...form, knownOn: invalid, optionalInterview: true, interviewAt: invalid + 'T09:30' };
      expect(invalidDisciplinaryDate(bad)).toContain('Date invalide');
      expect(invalidDisciplinaryDate({ ...form, extraHolidays: invalid })).toContain('Date invalide');
      expect(deadlines(bad)).toMatchObject({ initiateBy: '', notifyFrom: '', notifyBy: '' });
    }
    expect(invalidDisciplinaryDate({ ...form, factsOn: '2028-02-29', knownOn: '2028-03-01' })).toBe('');
    expect(invalidDisciplinaryDate({ ...form, summonsSentOn: '2028-03-02', summonsReceivedOn: '2028-03-01' })).toContain('précéder');
  });
  it('matches the official Tuesday summons example', () => expect(afterClearWorkingDays('2026-09-08', 5)).toBe('2026-09-15'));
  it('matches Monday and Thursday interview examples with Saturday expiry extension', () => {
    expect(afterClearWorkingDays('2026-09-07', 2)).toBe('2026-09-10');
    expect(afterClearWorkingDays('2026-09-10', 2)).toBe('2026-09-15');
  });
  it('handles a holiday, an additional closed day and month ends', () => {
    expect(afterClearWorkingDays('2026-07-10', 2)).toBe('2026-07-15');
    expect(afterClearWorkingDays('2026-09-07', 2, ['2026-09-08'])).toBe('2026-09-11');
    expect(monthDeadline('2026-01-31', 1)).toBe('2026-03-02');
    expect(monthDeadline('2026-11-30', 2)).toBe('2027-02-01');
    expect(frenchHolidays(2026)).toEqual(expect.arrayContaining(['2026-04-06', '2026-05-14', '2026-05-25']));
  });
  it('requires actual employment dates and keeps the departure day excluded', () => {
    expect(isEmployed(person, '2026-09-15')).toBe(true);
    expect(isEmployed({ ...person, hiredOn: '' }, '2026-09-15')).toBe(false);
    expect(isEmployed({ ...person, departedOn: '2026-09-15' }, '2026-09-15')).toBe(false);
  });
  it('applies interview deadlines to voluntary interviews too', () => {
    const f = { ...initialForm(person), optionalInterview: true, interviewAt: '2026-09-07T10:00' };
    expect(deadlines(f).notifyFrom).toBe('2026-09-10');
    expect(deadlines({ ...f, optionalInterview: false }).notifyFrom).toBe('');
  });
});
describe('disciplinary templates', () => {
  const emitter = { name: 'Marie', function: 'Direction' };
  it('uses the sending date for the selected letter only and otherwise defaults to today in Paris', () => {
    const form = { ...initialForm(person), summonsSentOn: '2025-03-03', notificationOn: '2025-03-14' };
    expect(generateLetter(form, 'convocation', emitter).date).toBe(form.summonsSentOn);
    expect(generateLetter(form, 'notification', emitter).date).toBe(form.notificationOn);
    expect(generateLetter(form, 'conservatoire', emitter).date).toBe(todayParis());
    expect(generateLetter({ ...form, summonsSentOn: '' }, 'convocation', emitter).date).toBe(todayParis());
    expect(generateLetter({ ...form, notificationOn: '' }, 'notification', emitter).date).toBe(todayParis());
  });
  it.each(Object.keys(REASONS) as ReasonKey[])('introduces %s neutrally in a non-maritime summons', (reason) => {
    const form = {
      ...initialForm(person), reason, optionalInterview: true, fault: 'grave' as const, facts: 'Observation factuelle.',
      evidence: 'Pièce interne.', rules: 'Consigne interne.', sanctionDetails: 'Détail de la décision.',
    };
    const letter = generateLetter(form, 'convocation', emitter);
    expect(letter.body).toContain(`L’entretien portera sur ${REASONS[reason].interviewTopic}.`);
    expect(letter.body).toContain('Observation factuelle.');
    expect(letter.body).not.toContain(REASONS[reason].paragraph);
    expect(letter.body).not.toMatch(/5531|faute grave|Pièce interne|Consigne interne|Détail de la décision|Nous vous notifions/);
  });
  it.each([
    ['avertissement', 'd’un avertissement', 'Notification d’un avertissement'],
    ['blame', 'd’un blâme', 'Notification d’un blâme'],
    ['mise_a_pied', 'd’une mise à pied disciplinaire', 'Notification d’une mise à pied disciplinaire'],
    ['mutation', 'd’une mutation disciplinaire', 'Proposition de mutation disciplinaire'],
    ['retrogradation', 'd’une rétrogradation', 'Proposition de rétrogradation'],
    ['licenciement', 'jusqu’au licenciement', 'Notification de licenciement pour faute simple'],
  ] as const)('distinguishes a possible %s from its notification or proposal', (sanction, possibility, subject) => {
    const form = { ...initialForm(person), sanction, reason: 'vol' as const, optionalInterview: true };
    const summons = generateLetter(form, 'convocation', emitter);
    expect(summons.body).toContain('les circonstances de la disparition signalée d’un bien');
    expect(summons.body).toContain(`${possibility}. Aucune décision n’est prise`);
    const notification = generateLetter(form, 'notification', emitter);
    expect(notification.subject).toBe(subject);
    expect(notification.body).toContain(REASONS.vol.paragraph);
  });
  it.each(['convocation', 'conservatoire'] as const)('inserts rich facts as complete blocks in a %s', (kind) => {
    const form = { ...initialForm(person), facts: '<h2>Observations</h2><ul><li>Fait daté</li></ul>', sanctionDetails: '<p><b>Modalités précises</b></p>' };
    const letter = generateLetter(form, kind, { name: 'Marie', function: 'Direction' });
    expect(letter.body).toContain('<h2>Observations</h2><ul><li>Fait daté</li></ul>');
    expect(letter.body).not.toMatch(/[\uE000\uE001]/);
    if (kind === 'conservatoire') expect(letter.body).toContain('<b>Modalités précises</b>');
  });
  it.each(['avertissement', 'mise_a_pied', 'licenciement'] as const)('preserves all four rich fields in a %s letter and escapes plain template inputs', (sanction) => {
    const form = { ...initialForm(person), sanction, facts: '<p><b>Fait précis</b></p><ul><li>Observation</li></ul>', evidence: '<p><i>Témoin</i></p>', rules: '<p><u>Consigne</u></p>', sanctionDetails: '<ol><li>Première modalité</li><li>Deuxième modalité</li></ol>', vessel: '<strong>Lieu littéral</strong>' };
    const letter = generateLetter(form, 'notification', { name: 'Marie', function: 'Direction' });
    const template = document.createElement('template'); template.innerHTML = letter.body;
    expect(template.content.querySelector('b')?.textContent).toBe('Fait précis');
    expect(template.content.querySelector('i')?.textContent).toBe('Témoin');
    expect(template.content.querySelector('u')?.textContent).toBe('Consigne');
    expect(template.content.querySelectorAll('ol li')).toHaveLength(2);
    expect(letter.body).toContain('&lt;strong&gt;Lieu littéral&lt;/strong&gt;');
    expect(letter.body).not.toMatch(/[\uE000\uE001]/);
  });
  it('rejects visually empty rich fields and placeholders split by formatting', () => {
    const form = { ...initialForm(person), facts: '<p><br></p>', evidence: '<p>&nbsp;</p>', rules: '<div><b> </b></div>' };
    const letter = generateLetter(form, 'notification', { name: 'Marie', function: 'Direction' });
    expect(letterIssues(form, letter).join(' ')).toContain('Préciser les faits');
    expect(letterIssues(form, { ...letter, body: '<p><br></p>' }).join(' ')).toContain('corps du courrier');
    expect(letterIssues(form, { ...letter, body: '<p>[<strong>À compléter</strong>]</p>' }).join(' ')).toContain('entre crochets');
  });
  it('sanitizes pasted content before composing the letter', () => {
    const form = { ...initialForm(person), facts: '<p onclick="alert(1)"><b>Fait</b><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(1)">Lien</a></p>' };
    const letter = generateLetter(form, 'notification', { name: 'Marie', function: 'Direction' });
    expect(letter.body).toContain('<b>Fait</b>');
    expect(letter.body).not.toMatch(/onclick|onerror|javascript:|<script|<img/);
  });
  it('requires a fresh review after preparation changes and validates the actual sending date', () => {
    const form = { ...initialForm(person), optionalInterview: true, interviewAt: '2026-09-07T10:00', notificationOn: '2026-10-09' };
    const letter = generateLetter(form, 'notification', { name: 'Marie', function: 'Direction' });
    expect(letterIssues(form, letter).join(' ')).toContain('délai d’un mois');
    expect(letterIssues({ ...form, sanction: 'blame' }, letter).join(' ')).toContain('La préparation a changé');
  });
  for (const fault of Object.keys(FAULTS) as FaultKey[]) for (const sanction of Object.keys(SANCTIONS) as SanctionKey[]) for (const reason of Object.keys(REASONS) as ReasonKey[]) {
    it(`builds editable ${fault}/${sanction}/${reason} without losing recipient or facts`, () => {
      const letter = generateLetter({ ...initialForm(person), fault, sanction, reason, facts: 'Observation factuelle TEST.' }, 'notification', { name: 'Marie MANAGER', function: 'Directrice' });
      expect(letter.employeeName).toBe('Élodie DURAND'); expect(letter.address).toBe(person.postalAddress);
      expect(letter.body).toContain('Observation factuelle TEST.'); expect(letter.body).toContain(REASONS[reason].paragraph);
      expect(letter.emitterFunction).toBe('Directrice'); expect(frenchDate(letter.date)).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
      if (fault === 'lourde' && sanction === 'licenciement') expect(letter.body).toContain('intention de nuire');
    });
  }
  it('does not prejudge a decision in a summons and includes external assistance when required', () => {
    const letter = generateLetter({ ...initialForm(person), sanction: 'licenciement', representatives: false, advisorAddresses: 'Inspection et mairie compétentes' }, 'convocation', { name: 'Marie', function: 'Direction' });
    expect(letter.body).toContain('Aucune décision n’est prise'); expect(letter.body).toContain('conseiller du salarié'); expect(letter.body).toContain('Inspection et mairie compétentes');
  });
  it('distinguishes protective suspension and restricts generic dismissal documents', () => {
    const f = { ...initialForm(person), sanction: 'licenciement' as const, contractType: 'CDD', protectedEmployee: true };
    const letter = generateLetter(f, 'conservatoire', { name: 'Marie', function: 'Direction' });
    expect(letter.body).toContain('ne constitue pas une sanction');
    const issues = letterIssues(f, { ...letter, kind: 'notification' });
    expect(issues.join(' ')).toContain('CDI'); expect(issues.join(' ')).toContain('protégé'); expect(issues.join(' ')).toContain('signature');
  });
});


it('keeps review confirmation across JSONB key ordering and rejects changed preparation', () => {
  const form = initialForm(person);
  const letter = generateLetter(form, 'notification', { name: 'Marie', function: 'Direction' });
  const reordered = Object.fromEntries(Object.entries(form).reverse()) as typeof form;
  expect(isLetterReviewed(reordered, letter)).toBe(true);
  expect(isLetterReviewed(reordered, { ...letter, reviewedForm: JSON.stringify(form) })).toBe(true);
  expect(isLetterReviewed({ ...form, facts: 'Changement réel' }, letter)).toBe(false);
  expect(isLetterReviewed(form, { ...letter, reviewedForm: 'invalid' })).toBe(false);
});

describe('French disciplinary procedure for a CDI', () => {
  const emitter = { name: 'Direction', function: 'Directrice', signature: 'data:image/png;base64,AA==' };
  const form = {
    ...initialForm(person), maritime: true, sanction: 'licenciement' as const, reason: 'vol' as const,
    factsOn: '2025-03-01', knownOn: '2025-03-02', facts: 'Observation datée.', rules: 'Obligation de test.', evidence: 'Inventaire fictif.',
    summonsSentOn: '2025-03-03', summonsReceivedOn: '2025-03-04', interviewAt: '2025-03-11T09:30',
    interviewPlace: 'Siège', explanations: 'Observations du salarié.', interviewOutcome: 'held' as const,
    dismissalSummonsConfirmed: true, sanctionDetails: 'Préavis précisé.', notificationOn: '2025-03-14',
  };
  const notification = (data: ReturnType<typeof initialForm>) => generateLetter(data, 'notification', emitter);

  it.each([
    ['desobeissance', 1], ['impregnation_presumee', 2], ['ivresse_manifeste', 2], ['stupefiants_averes', 2],
    ['alcool_avere', 2], ['comportement_evocateur', 2], ['introduction_alcool', 2], ['introduction_stupefiants', 2],
    ['absence_irreguliere', 3], ['voies_de_fait', 4], ['securite', 5], ['harcelement_moral', 6], ['harcelement_sexuel', 6],
    ['vol', 7], ['degradation', 7], ['trafic', 7], ['non_respect_consigne', 8], ['violences', 9], ['ordre_public', 10],
  ] as const)('maps %s to the correct paragraph of R. 5531-5', (reason, point) => {
    const ref = `R. 5531-5, ${point}°`;
    expect(maritimeReferences(reason)[0].label).toBe(ref);
    expect(maritimeReferences(reason).every(({ url }) => url.startsWith('https://www.legifrance.gouv.fr/codes/article_lc/'))).toBe(true);
    for (const kind of ['convocation', 'notification'] as const) {
      expect(generateLetter({ ...form, reason }, kind, emitter).body).toContain(ref);
    }
  });

  it('only adds maritime law within scope and distinguishes signs, testing and established use', () => {
    expect(maritimeReferences('autre')).toEqual([]);
    expect(maritimeCitation('autre')).toBe('');
    expect(notification({ ...form, maritime: false }).body).not.toMatch(/5531|relevé de services/);
    expect(maritimeCitation('impregnation_presumee')).toMatch(/ne suffisent pas.*L\. 5531-22/);
    expect(maritimeCitation('comportement_evocateur')).toContain('ne constitue pas un fondement de dépistage des stupéfiants');
    expect(maritimeCitation('stupefiants_averes')).toContain('L. 5531-50');
    expect(maritimeCitation('harcelement_sexuel')).toContain('L. 5534-2');
  });

  it('keeps the summons neutral, with both addresses and the earliest possible date', () => {
    const data = { ...form, representatives: false, advisorAddresses: 'Inspection', municipalityAddress: 'Mairie', fault: 'lourde' as const };
    const summons = generateLetter(data, 'convocation', emitter);
    expect(summons.body).toContain('11/03/2025 à 09:30');
    expect(summons.body).toMatch(/conseiller du salarié.*Inspection.*Mairie/);
    expect(summons.body).not.toMatch(/Inventaire fictif|faute lourde|Observations du salarié/);
    expect(letterIssues(data, summons)).toEqual([]);
    expect(letterIssues({ ...data, municipalityAddress: '' }, summons).join(' ')).toContain('adresses');
    expect(letterIssues({ ...data, interviewAt: '2025-03-10T09:30' }, summons).join(' ')).toContain('5 jours');
    expect(letterIssues({ ...data, summonsReceivedOn: '', interviewAt: '2025-03-05T09:30' }, summons).join(' ')).toContain('5 jours');
  });

  it.each(['scheduled', undefined] as const)('does not imply an interview already took place when the outcome is %s', (interviewOutcome) => {
    const pending = { ...form, interviewOutcome };
    const letter = notification(pending);
    expect(letter.body).toContain('[Préciser le déroulement de l’entretien');
    expect(letter.body).not.toMatch(/vous avez pu vous expliquer|Observations du salarié|Cette absence/);
    expect(letterIssues(pending, letter).join(' ')).toContain('tenue effective');
    const direct = notification({ ...pending, sanction: 'avertissement', summonsSentOn: '', summonsReceivedOn: '' });
    expect(direct.body).not.toContain('entretien');
  });

  it('requires an actual interview outcome, regulates an absence and guards the notification window', () => {
    expect(letterIssues(form, notification(form))).toEqual([]);
    expect(notification(form).body).toMatch(/Observations du salarié.*relevé de services.*15 jours/);
    expect(letterIssues({ ...form, dismissalSummonsConfirmed: false }, notification(form)).join(' ')).toContain('licenciement possible');
    expect(letterIssues(form, { ...notification(form), date: '2025-03-13' }).join(' ')).toContain('réflexion');
    expect(letterIssues({ ...form, notificationOn: '2025-04-14' }, notification(form)).join(' ')).toContain('un mois');
    const absent = { ...form, interviewOutcome: 'absent' as const };
    expect(notification(absent).body).toContain('Cette absence ne fait pas partie des griefs');
    expect(notification(absent).body).not.toContain('Observations du salarié');
    expect(letterIssues(absent, notification(absent))).toEqual([]);
  });

  it('separates service by a mandated captain from regular registered mail', () => {
    const data = { ...form, captainMandate: true, summonsReceivedOn: form.summonsSentOn };
    expect(notification(data).body).toContain('capitaine spécialement mandaté');
    expect(notification(data).body).toContain('journal de bord');
    expect(letterIssues(data, notification(data))).toEqual([]);
    expect(notification(form).body).toContain('Lettre recommandée avec avis de réception');
    expect(notification({ ...data, maritime: false }).body).not.toContain('capitaine spécialement mandaté');
  });
});
