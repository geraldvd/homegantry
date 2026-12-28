/** The ways to write yes and no in options and labels. Capitals and surrounding spaces do not count. */
const YES = ['true', 'yes', 'on', '1'];
const NO = ['false', 'no', 'off', '0'];

export const YES_NO_HINT = `${YES.join(', ')} or ${NO.join(', ')}`;

/** `undefined` when the value is neither yes nor no. */
export function parseYesNo(value: string): boolean | undefined {
  const v = value.trim().toLowerCase();
  if (YES.includes(v)) return true;
  if (NO.includes(v)) return false;
  return undefined;
}
