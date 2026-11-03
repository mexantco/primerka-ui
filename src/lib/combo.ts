export function comboKey(ids: string[]): string {
  return ids.slice().sort().join('+');
}
