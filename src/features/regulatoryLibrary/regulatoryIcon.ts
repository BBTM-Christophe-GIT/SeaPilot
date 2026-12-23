import {
  BedDouble, BookOpen, Compass, FileBadge, HardHat, Landmark, Leaf, LifeBuoy,
  Map, Scale, ScrollText, ShieldCheck, Ship, Stethoscope, WineOff, type LucideIcon,
} from 'lucide-react';
import type { RegulatoryText } from './regulatoryModel';

// Specific documents and subjects take precedence over general terms such as « sécurité ».
const iconsByTitle: [RegExp, LucideIcon][] = [
  [/\bpole reglementation\b/, Landmark],
  [/\b(attestation|certificat)\b/, FileBadge],
  [/\b(resolution|directive)\b/, ScrollText],
  [/\bcode des transports\b/, Scale],
  [/\b(alcool|ethylotest|ethylometre)/, WineOff],
  [/\b(division 213|pollution|environnement)\b/, Leaf],
  [/\b(division 214|levage|travailleurs)\b/, HardHat],
  [/\b(division 215|habitabilite|logement)\b/, BedDouble],
  [/\b(division 217\b|sanitaire|medical|pharmacie|sante)/, Stethoscope],
  [/\b(division 341|cartes? electroniques?|ecdis)\b/, Compass],
  [/\b(zones? maritimes?|fluvial|fluviaux|cartographie)\b/, Map],
  [/\b(division 222|navires? de charge|cargo)\b/, Ship],
  [/\b(division 160|securite|surete)\b/, ShieldCheck],
];

export function regulatoryIcon({ title, category }: Pick<RegulatoryText, 'title' | 'category'>): LucideIcon {
  const name = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
  return iconsByTitle.find(([pattern]) => pattern.test(name))?.[1] ?? (category === 'safety' ? LifeBuoy : BookOpen);
}
