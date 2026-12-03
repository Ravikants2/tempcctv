export const TC_TYPE_OPTIONS = ['Data', 'iDZ', 'TiDZ', 'LISP', 'LTL'] as const;
export const CCTV_SETUP_TYPE_OPTIONS = ['Venue', 'Vendor'] as const;

export type TCTypeOption = typeof TC_TYPE_OPTIONS[number];
export type CCTVSetupTypeOption = typeof CCTV_SETUP_TYPE_OPTIONS[number];

export function canonicalizeOption<T extends string>(
  value: string | null | undefined,
  options: readonly T[]
): T | undefined {
  const normalized = typeof value === 'string' ? value.trim().toLocaleLowerCase() : '';
  return options.find(option => option.toLocaleLowerCase() === normalized);
}

export function normalizeLegacyTCType(value: string | null | undefined): TCTypeOption {
  return canonicalizeOption(value, TC_TYPE_OPTIONS) || 'Data';
}
