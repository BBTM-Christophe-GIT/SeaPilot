const towedNames = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export function compareTowedAssets(left: { name: string }, right: { name: string }) {
  return towedNames.compare(left.name.trim(), right.name.trim());
}
