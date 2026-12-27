import type { EquipmentData, EquipmentOption } from './equipmentModel';

// Code SFI.pdf (Oceantiger, 2019). Keep codes as strings: 803.010 and 803.001
// are different components. Stop at the family when the type is unspecified.
export const families: Record<string, string> = {
  10: 'Spécifications, plans et formation',
  11: 'Assurances et certificats',
  12: 'Assurance qualité et travaux généraux',
  13: 'Installations provisoires',
  14: 'Mise à l’eau et mise à sec',
  15: 'Contrôles, mesures et essais',
  16: 'Garantie et reprises',
  17: 'Réparations et services spéciaux',
  19: 'Consommables',
  20: 'Matériaux et travaux de coque',
  21: 'Partie arrière',
  22: 'Zone machines',
  23: 'Zone de chargement et petites coques',
  24: 'Partie avant',
  25: 'Roufs et superstructures',
  26: 'Armement de coque',
  27: 'Protection extérieure de la coque',
  28: 'Protection intérieure de la coque',
  29: 'Autres travaux de coque',
  30: 'Panneaux et accès',
  31: 'Équipements de cargaison en cale et sur pont',
  32: 'Manutention spéciale',
  33: 'Grues de pont',
  34: 'Mâts, gréements et treuils de charge',
  35: 'Transfert de cargaisons liquides',
  36: 'Réfrigération et chauffage des cargaisons',
  37: 'Gaz et ventilation des cales',
  38: 'Auxiliaires de cargaison',
  40: 'Manœuvre et gouverne',
  41: 'Navigation et détection',
  42: 'Communications',
  43: 'Mouillage, amarrage et remorquage',
  44: 'Maintenance, ateliers et magasins',
  45: 'Levage et manutention des machines',
  46: 'Équipements de pêche',
  47: 'Armement et contre-mesures',
  48: 'Équipements spéciaux',
  49: 'Traitement du poisson',
  50: 'Sauvetage et protection',
  51: 'Isolation, cloisons et portes',
  52: 'Ponts et accès intérieurs',
  53: 'Accès et échelles extérieurs',
  54: 'Mobilier et équipements de vie à bord',
  55: 'Cuisine et provisions',
  56: 'Transport des personnes et provisions',
  57: 'Ventilation, climatisation et chauffage',
  58: 'Sanitaires et évacuations',
  59: 'Cabines et locaux passagers',
  60: 'Moteurs diesel de propulsion',
  61: 'Propulsion à vapeur',
  62: 'Autres machines de propulsion',
  63: 'Hélices et transmissions',
  64: 'Chaudières et générateurs de vapeur et de gaz',
  65: 'Groupes électrogènes',
  66: 'Autres groupes et secours',
  67: 'Réacteurs nucléaires',
  70: 'Combustible',
  71: 'Lubrification',
  72: 'Refroidissement',
  73: 'Air comprimé',
  74: 'Échappement et admission',
  75: 'Vapeur, condensats et eau alimentaire',
  76: 'Eau distillée et eau d’appoint',
  79: 'Automatisation des machines',
  80: 'Ballast et assèchement',
  81: 'Sécurité et lutte contre l’incendie',
  82: 'Évents et sondages des caisses',
  83: 'Hydraulique commune',
  84: 'Transfert thermique centralisé',
  85: 'Systèmes électriques et électroniques communs',
  86: 'Alimentation électrique',
  87: 'Distribution électrique',
  88: 'Câblage électrique',
  89: 'Récepteurs électriques',
};

// Match the function before the generic name (e.g. bow vs propulsion propeller).
const rules: [RegExp, string][] = [
  [/^echappee\b/, '304.020'],
  [/^echelle de l echappee\b/, '534.006'],
  [/^grue et fleche articulee\b/, '331.001'],
  [/^grue .*embase\b/, '331.005'],
  [/^grue .*colonne\b/, '331.009'],
  [/^grue .*poste de commande\b/, '331.010'],
  [/^grue .*fleche\b/, '331.013'],
  [/^grue .*flexibles hydrauliques\b/, '331.045'],
  [/^grue (heila|hydraulique)\b/, '331'],
  [/^grue\b/, '33'],
  [/^(safran|gouvernail)\b/, '401.001'],
  [/^meche de safran\b/, '402.001'],
  [/^servomoteur de gouverne\b/, '403.001'],
  [/^(helice|propulseur) .*(etrave|transversal|poupe)\b/, '404.001'],
  [/^radar\b/, '411.001'],
  [/^guindeau\b/, '432.001'],
  [/^cabestan\b/, '434.003'],
  [/^bossoir .*embarcation\b/, '501.018'],
  [/^moteur hors bord\b/, '628.001'],
  [/^capot moteur\b/, '60'],
  [/^moteur (principal|babord|tribord|diesel)\b/, '601.001'],
  [/^propulseur voith\b/, '635.001'],
  [/^helice .*pas variable\b/, '634.001'],
  [/^helice\b/, '631.001'],
  [/^(arbre d helice|ligne d arbre)\b/, '631.003'],
  [/^tuyere\b/, '631.038'],
  [/^reducteur\b/, '637.001'],
  [/^groupe .*secours\b/, '665.001'],
  [/^groupe (auxiliaire|electrogene)\b/, '651.001'],
  [/^alternateur\b/, '861.001'],
  [/^ligne d echappement .*auxiliaire\b/, '744'],
  [/^ligne d echappement\b/, '743'],
  [/^vanne .*ventilation .*mazout\b/, '821'],
  [/^vanne .*urgence combustible\b/, '812'],
  [/^vanne .*co2\b/, '815'],
  [/^pompe .*incendie .*secours\b/, '813.031'],
  [/^pompe .*incendie\b/, '813.001'],
  [/^pompe .*(cale|assechement)\b/, '803.001'],
  [/^pompe .*transfert .*gasoil\b/, '701.025'],
  [/^(pompe .*hydraulique|prise de force pompes d engrenage)\b/, '831.003'],
  [/^centrale hydraulique\b/, '831.001'],
  [/^(circuit|vanne) .*incendie\b/, '813'],
  [/^(circuit|vanne) .*(cale|assechement)\b/, '803'],
  [/^(pompe|circuit|vanne) .*ballast\b/, '801'],
  [/^(pompe|circuit|vanne) .*(gasoil|gazole|combustible|carburant|mazout)\b/, '70'],
  [/^(pompe|circuit|vanne) .*(lubrification|graissage)\b/, '71'],
  [/^(pompe|circuit|vanne) .*refroidissement .*eau de mer\b/, '721'],
  [/^(pompe|circuit|vanne) .*refroidissement .*eau douce\b/, '722'],
  [/^(pompe|circuit|vanne) .*refroidissement\b/, '72'],
  [/^(circuit|vanne) .*hydraulique\b/, '831'],
  [/^compresseur d air\b/, '73'],
  [/^batterie\b/, '866.001'],
  [/^tableau electrique principal\b/, '871.001'],
  [/^tableau electrique\b/, '87'],
];

export function validSfiCode(code: string) {
  return /^(?:[0-9]{2}|[0-9]{3}(?:\.[0-9]{3}){0,2})$/.test(code);
}

export function enteredSfiCode(value: string) {
  const code = value.trim().replaceAll(',', '.');
  return /^(\d{6}|\d{9})$/.test(code) ? code.match(/.{3}/g)!.join('.') : code;
}

export function sfiFamily(code: string) {
  const family = code.slice(0, 2);
  return family + ' · ' + (families[family] ?? 'Classement local');
}

export function manualSfiCodes(data?: EquipmentData) {
  return new Map(data?.sfi?.map(row => [row.equipment, row.code]));
}

export function equipmentSfi(label: string, manual?: string) {
  if (manual) return { code: manual, family: sfiFamily(manual) };
  const name = label.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const code = rules.find(([pattern]) => pattern.test(name))?.[1];
  if (!code) return;
  return { code, family: sfiFamily(code) };
}

const byName = new Intl.Collator('fr', { numeric: true });

export function equipmentGroups(options: EquipmentOption[], codes: ReadonlyMap<string, string>) {
  const sorted = options.map(option => ({ ...option, sfi: equipmentSfi(option.label, codes.get(option.id)) }));
  sorted.sort((a, b) => {
    const left = a.sfi?.code ?? '~';
    const right = b.sfi?.code ?? '~';
    return left === right ? byName.compare(a.label, b.label) : left < right ? -1 : 1;
  });
  const groups = new Map<string, typeof sorted>();
  for (const option of sorted) {
    const key = option.sfi?.family ?? 'À classer';
    const group = groups.get(key);
    if (group) group.push(option);
    else groups.set(key, [option]);
  }
  return groups;
}
